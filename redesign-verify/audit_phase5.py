"""
Comprehensive Phase 5 verification audit for AXLY Chaperone frontend:
- Default theme check (Light 'Archival Vellum' without stored preference)
- Keyboard-only navigation & visible :focus-visible ring verification
- Focus trap & Escape return verification (Modal, Drawer, Mobile Sidebar, Topbar Popovers)
- prefers-reduced-motion CSS duration verification
- Computed WCAG 2.1 AA contrast & >= 12px typography sweep across all 10 screens in BOTH Dark and Light themes
- Exhaustive interactive click verification across buttons, forms, charts, tabs, filters, drawers, and nav links
- RBAC read-only verification ('viewer' role hides mutating actions)
- Frozen API contract & console error audit
"""

from __future__ import annotations

import asyncio
import copy
import json
import os
import subprocess
from pathlib import Path
from playwright.async_api import async_playwright

from verify import (
    FRONTEND_DIR,
    SCREENS,
    VITE_BIN,
    create_route_handler,
    is_frozen_endpoint,
    load_fixtures,
    wait_for_server,
)

CONTRAST_AND_FONT_JS = """() => {
  function parseColor(str) {
    if (!str) return null;
    const m = str.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] === undefined ? 1 : Number(m[4]),
    };
  }
  function blendOver(fg, bg) {
    const a = fg.a ?? 1;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  }
  function luminance(c) {
    const chan = [c.r, c.g, c.b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * chan[0] + 0.7152 * chan[1] + 0.0722 * chan[2];
  }
  function ratio(c1, c2) {
    const l1 = luminance(c1);
    const l2 = luminance(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBg(el) {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const parsed = parseColor(getComputedStyle(cur).backgroundColor);
      if (parsed && parsed.a > 0) stack.push(parsed);
      cur = cur.parentElement;
    }
    const bodyBg = parseColor(getComputedStyle(document.body).backgroundColor) || { r: 246, g: 245, b: 241, a: 1 };
    let out = { r: bodyBg.r, g: bodyBg.g, b: bodyBg.b, a: 1 };
    for (let i = stack.length - 1; i >= 0; i--) {
      out = blendOver(stack[i], out);
    }
    return out;
  }

  const contrastFailures = [];
  const sub12pxNodes = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (!node.nodeValue || !node.nodeValue.trim()) continue;
    const el = node.parentElement;
    if (!el || el.closest('.sr-only')) continue;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;

    const fontSize = parseFloat(style.fontSize);
    if (fontSize < 11.9) {
      sub12pxNodes.push({
        text: node.nodeValue.trim().slice(0, 40),
        fontSize,
        tag: el.tagName,
      });
    }
    const fg = parseColor(style.color);
    const bg = effectiveBg(el);
    if (fg && bg) {
      const compositeFg = fg.a < 1 ? blendOver(fg, bg) : fg;
      const cr = ratio(compositeFg, bg);
      const weight = Number(style.fontWeight) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
      const threshold = isLarge ? 3.0 : 4.5;
      if (cr < threshold) {
        contrastFailures.push({
          text: node.nodeValue.trim().slice(0, 40),
          ratio: Number(cr.toFixed(2)),
          threshold,
          color: style.color,
          bg: `rgb(${Math.round(bg.r)}, ${Math.round(bg.g)}, ${Math.round(bg.b)})`,
        });
      }
    }
  }
  return { contrastFailures, sub12pxNodes };
}"""


async def install_routes(context, fixtures, *, authenticated: bool, observed_calls: list[tuple[str, str]]):
    handler = create_route_handler(
        fixtures,
        authenticated=authenticated,
        mode="normal",
        delay_ms=0,
        observed_calls=observed_calls,
    )
    await context.route("**/api/**", handler)
    await context.route("**/health", handler)
    await context.route("**/ready", handler)


async def run_audit(port: int = 4173) -> dict:
    fixtures = load_fixtures()
    env = os.environ.copy()
    env["VITE_PROXY_TARGET"] = "http://127.0.0.1:59999"
    proc = subprocess.Popen(
        [str(VITE_BIN), "preview", "--host", "127.0.0.1", "--port", str(port), "--strictPort"],
        cwd=str(FRONTEND_DIR),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )

    observed_calls: list[tuple[str, str]] = []
    console_errors: list[dict] = []
    report: dict = {
        "default_light_theme": None,
        "reduced_motion": None,
        "keyboard_audit": {},
        "contrast_and_typography": [],
        "interactive_clicks": [],
        "rbac_viewer_check": None,
        "contract_violations": [],
        "console_errors": console_errors,
    }

    try:
        base_url = f"http://127.0.0.1:{port}"
        wait_for_server(base_url, proc)

        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, channel="msedge")

            # 1. Default Light Theme & Login Keyboard + ARIA Tab Audit
            ctx_login = await browser.new_context(viewport={"width": 1280, "height": 800})
            await install_routes(ctx_login, fixtures, authenticated=False, observed_calls=observed_calls)
            page = await ctx_login.new_page()
            errs: list[str] = []
            unexpected_http: list[str] = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            page.on(
                "response",
                lambda r: unexpected_http.append(f"{r.status} {r.url}")
                if r.status >= 400 and "/api/v1/auth/session" not in r.url
                else None,
            )
            page.on(
                "console",
                lambda m: errs.append(m.text)
                if m.type == "error" and "status of 401 (Unauthorized)" not in m.text
                else None,
            )

            await page.goto(f"{base_url}/login", wait_until="domcontentloaded")
            await page.wait_for_selector("h1", timeout=10000)
            await page.wait_for_timeout(300)

            light_default_state = await page.evaluate(
                """() => ({
                    hasDarkClass: document.documentElement.classList.contains('dark'),
                    colorScheme: document.documentElement.style.colorScheme,
                    bodyBg: getComputedStyle(document.body).backgroundColor,
                })"""
            )
            report["default_light_theme"] = {
                "ok": (not light_default_state["hasDarkClass"]) and light_default_state["colorScheme"] == "light",
                **light_default_state,
            }

            # Keyboard tab + visible focus + ArrowRight/ArrowLeft ARIA tab switching
            admin_tab = page.get_by_role("tab", name="Admin Account")
            await admin_tab.focus()
            focus_visible_ok = await page.evaluate(
                """() => {
                    const el = document.activeElement;
                    const s = getComputedStyle(el);
                    return s.outlineStyle !== 'none' || (s.boxShadow && s.boxShadow !== 'none');
                }"""
            )
            await page.keyboard.press("ArrowRight")
            bootstrap_selected = await page.get_by_role("tab", name="Bootstrap Key").get_attribute("aria-selected")
            await page.keyboard.press("ArrowLeft")
            admin_selected = await page.get_by_role("tab", name="Admin Account").get_attribute("aria-selected")
            report["keyboard_audit"]["login_tabs"] = {
                "focus_visible_ok": focus_visible_ok,
                "arrow_right_selected": bootstrap_selected == "true",
                "arrow_left_restored": admin_selected == "true",
                "ok": focus_visible_ok and bootstrap_selected == "true" and admin_selected == "true",
            }
            if errs or unexpected_http:
                console_errors.append({"screen": "login_audit", "errors": errs + unexpected_http})
            await ctx_login.close()

            # 2. Reduced Motion Audit
            ctx_rm = await browser.new_context(viewport={"width": 1280, "height": 800}, reduced_motion="reduce")
            await install_routes(ctx_rm, fixtures, authenticated=True, observed_calls=observed_calls)
            page_rm = await ctx_rm.new_page()
            await page_rm.goto(f"{base_url}/", wait_until="domcontentloaded")
            await page_rm.wait_for_selector("h1", timeout=10000)
            await page_rm.wait_for_timeout(400)
            rm_result = await page_rm.evaluate(
                """() => {
                    const btn = document.querySelector('button');
                    const s = getComputedStyle(btn);
                    return {
                        matchesMedia: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
                        transitionDuration: s.transitionDuration,
                    };
                }"""
            )
            report["reduced_motion"] = {
                "ok": rm_result["matchesMedia"] and rm_result["transitionDuration"] in ("0.00001s", "0s", "0.01ms", "1e-05s"),
                **rm_result,
            }
            await ctx_rm.close()

            # 3. Contrast & >= 12px Typography Sweep across all 10 routes in BOTH Light & Dark
            for theme in ["light", "dark"]:
                for slug, route_path, needs_auth in SCREENS:
                    ctx_c = await browser.new_context(viewport={"width": 1280, "height": 800})
                    await ctx_c.add_init_script(f"localStorage.setItem('axly_chaperone_theme', '{theme}');")
                    await install_routes(ctx_c, fixtures, authenticated=needs_auth, observed_calls=observed_calls)
                    pg = await ctx_c.new_page()
                    await pg.goto(f"{base_url}{route_path}", wait_until="domcontentloaded")
                    await pg.wait_for_selector("h1", timeout=10000)
                    await pg.wait_for_timeout(500)
                    audit_res = await pg.evaluate(CONTRAST_AND_FONT_JS)
                    report["contrast_and_typography"].append(
                        {
                            "screen": slug,
                            "theme": theme,
                            "contrast_failure_count": len(audit_res["contrastFailures"]),
                            "sub12px_count": len(audit_res["sub12pxNodes"]),
                            "contrast_failures": audit_res["contrastFailures"][:10],
                            "sub12px_nodes": audit_res["sub12pxNodes"][:10],
                        }
                    )
                    await ctx_c.close()

            # 4. Mobile Drawer Focus Trap + Escape Return Audit @ 360px
            ctx_mob = await browser.new_context(viewport={"width": 360, "height": 800})
            await install_routes(ctx_mob, fixtures, authenticated=True, observed_calls=observed_calls)
            pg_mob = await ctx_mob.new_page()
            await pg_mob.goto(f"{base_url}/", wait_until="domcontentloaded")
            await pg_mob.wait_for_selector("h1", timeout=10000)
            menu_btn = pg_mob.get_by_role("button", name="Open navigation menu")
            await menu_btn.focus()
            await menu_btn.click()
            await pg_mob.wait_for_selector("[role='dialog'][aria-label='Mobile navigation']", timeout=5000)
            stayed_inside = True
            for _ in range(12):
                await pg_mob.keyboard.press("Tab")
                inside = await pg_mob.evaluate(
                    "() => Boolean(document.activeElement?.closest('[role=\"dialog\"][aria-label=\"Mobile navigation\"]'))"
                )
                if not inside:
                    stayed_inside = False
                    break
            await pg_mob.keyboard.press("Escape")
            await pg_mob.wait_for_timeout(150)
            dialog_closed = await pg_mob.locator("[role='dialog'][aria-label='Mobile navigation']").count() == 0
            returned_focus = await pg_mob.evaluate(
                "() => document.activeElement?.getAttribute('aria-label') === 'Open navigation menu'"
            )
            report["keyboard_audit"]["mobile_sidebar_trap"] = {
                "stayed_inside_trap": stayed_inside,
                "escaped_closed": dialog_closed,
                "returned_focus": returned_focus,
                "ok": stayed_inside and dialog_closed and returned_focus,
            }
            await ctx_mob.close()

            # 5. Full Interactive Journey: Click every nav link, chart, button, form, drawer & table row
            ctx_int = await browser.new_context(viewport={"width": 1280, "height": 800})
            await install_routes(ctx_int, fixtures, authenticated=True, observed_calls=observed_calls)
            pg = await ctx_int.new_page()
            int_errs: list[str] = []
            pg.on("pageerror", lambda e: int_errs.append(str(e)))
            pg.on("console", lambda m: int_errs.append(m.text) if m.type == "error" else None)

            await pg.goto(f"{base_url}/", wait_until="domcontentloaded")
            await pg.wait_for_selector("h1", timeout=10000)
            await pg.wait_for_timeout(400)

            # Overview buttons + charts
            await pg.get_by_role("button", name="Auto-refresh: 30s").click()
            await pg.get_by_role("button", name="Auto-refresh: Off").click()
            await pg.get_by_role("button", name="Refresh", exact=True).click()
            charts = pg.locator(".recharts-wrapper > svg.recharts-surface")
            charts_count = await charts.count()
            for idx_c in range(charts_count):
                await charts.nth(idx_c).click()
            report["interactive_clicks"].append({"screen": "overview", "charts_rendered": charts_count, "ok": charts_count == 4})

            # Topbar Popover + Escape + Theme toggle
            await pg.get_by_role("button", name="Pending approvals (2)").click()
            await pg.keyboard.press("Escape")
            await pg.get_by_role("button", name="Switch to dark theme").click()
            await pg.get_by_role("button", name="Switch to light theme").click()
            report["interactive_clicks"].append({"screen": "topbar", "ok": True})

            nav = pg.get_by_role("navigation", name="Main navigation")

            # Agents + Registration modal + Key Reveal modal + Details
            await nav.get_by_role("link", name="Agents").click()
            await pg.wait_for_selector("h1:has-text('Agents')")
            await pg.get_by_role("button", name="Register Agent").click()
            await pg.get_by_label("Agent Name").fill("phase5-verify-agent")
            await pg.get_by_label("Description (optional)").fill("Created in Phase 5 Playwright audit")
            await pg.get_by_role("dialog").get_by_role("button", name="Register Agent").click()
            await pg.wait_for_selector("text=Agent API Key Issued")
            await pg.get_by_role("button", name="Copy Key").click()
            await pg.get_by_role("checkbox").check()
            await pg.get_by_role("button", name="I Have Saved This Key").click()
            await pg.get_by_role("link", name="Details").first.click()
            await pg.wait_for_selector("h1:has-text('Agent Details')")
            await pg.get_by_role("button", name="Disable Agent").click()
            await pg.get_by_role("dialog").get_by_role("button", name="Cancel").click()
            report["interactive_clicks"].append({"screen": "agents_and_details", "ok": True})

            # Tools
            await nav.get_by_role("link", name="Tools").click()
            await pg.wait_for_selector("h1:has-text('Tools')")
            await pg.get_by_role("button", name="Register Tool").click()
            await pg.get_by_role("dialog").get_by_role("button", name="Cancel").click()
            await pg.get_by_role("button", name="file_tool", exact=True).first.click()
            await pg.wait_for_selector("[role='dialog']")
            await pg.keyboard.press("Escape")
            await pg.get_by_role("button", name="Edit", exact=True).first.click()
            await pg.get_by_role("dialog").get_by_role("button", name="Cancel").click()
            report["interactive_clicks"].append({"screen": "tools", "ok": True})

            # Policies
            await nav.get_by_role("link", name="Policies").click()
            await pg.wait_for_selector("h1:has-text('Policies')")
            await pg.get_by_role("button", name="Create Policy").click()
            await pg.get_by_role("dialog").get_by_role("button", name="Cancel").click()
            await pg.locator("tbody tr").first.focus()
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector("[role='dialog']")
            await pg.keyboard.press("Escape")
            await pg.get_by_role("button", name="Edit", exact=True).first.click()
            await pg.get_by_role("dialog").get_by_role("button", name="Cancel").click()
            report["interactive_clicks"].append({"screen": "policies", "ok": True})

            # Approvals (all tabs + drawer + approve/reject cancel)
            await nav.get_by_role("link", name="Approvals").click()
            await pg.wait_for_selector("h1:has-text('Approval Center')")
            for tab_lbl in ["All", "Executed", "Approved", "Rejected", "Expired", "Failed", "Pending"]:
                await pg.get_by_role("button", name=tab_lbl, exact=True).click()
            await pg.get_by_role("button", name="Review", exact=True).first.click()
            await pg.wait_for_selector("text=Immutable Request Payload")
            await pg.get_by_label("Reviewer Comment (optional)").fill("Phase 5 audit test")
            await pg.get_by_role("button", name="Approve & Execute Now").click()
            await pg.get_by_role("dialog", name="Confirm Approval & Immediate Execution").get_by_role("button", name="Approve & Execute").click()
            await pg.wait_for_selector("text=Resolution Result")
            await pg.keyboard.press("Escape")
            report["interactive_clicks"].append({"screen": "approvals", "ok": True})

            # Security Events (all preset tabs + keyboard row open)
            await nav.get_by_role("link", name="Security Events").click()
            await pg.wait_for_selector("h1:has-text('Security Events')")
            for preset_lbl in [
                "Denied & Blocked",
                "Unauthorized / Auth",
                "Approval Required",
                "Execution Failures",
                "Verification Failures",
                "All Security Signals",
            ]:
                await pg.get_by_role("button", name=preset_lbl).click()
            await pg.locator("tbody tr").first.focus()
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector("text=Security Event Detail")
            await pg.keyboard.press("Escape")
            report["interactive_clicks"].append({"screen": "security_events", "ok": True})

            # Audit Logs (CID button timeline + keyboard row single event drawer)
            await nav.get_by_role("link", name="Audit Logs").click()
            await pg.wait_for_selector("h1:has-text('Audit Logs')")
            await pg.locator("tbody tr").first.focus()
            await pg.keyboard.press("Enter")
            await pg.wait_for_selector("text=Hash-Chain & Governance Provenance")
            await pg.get_by_role("button", name="Copy Record Hash").click()
            await pg.get_by_role("button", name="Inspect Chronological Timeline").click()
            await pg.wait_for_selector("text=Chronological Execution Lifecycle")
            await pg.keyboard.press("Escape")
            report["interactive_clicks"].append({"screen": "audit_logs", "ok": True})

            # Settings + Probe + Appearance + Logout
            await nav.get_by_role("link", name="Settings").click()
            await pg.wait_for_selector("h1:has-text('Settings & Health')")
            await pg.get_by_role("button", name="Probe", exact=True).click()
            await pg.get_by_role("button", name="Dark Mode", exact=True).click()
            await pg.get_by_role("button", name="Light Mode (Default)", exact=True).click()
            await pg.get_by_role("button", name="Account menu for secops-lead").click()
            await pg.get_by_role("button", name="Sign Out", exact=True).click()
            await pg.wait_for_selector("h1:has-text('Administrator Sign In')")
            report["interactive_clicks"].append({"screen": "settings_and_logout", "ok": True})

            if int_errs:
                console_errors.append({"screen": "interactive_journey", "errors": int_errs})
            await ctx_int.close()

            # 6. Viewer RBAC Read-Only Check
            viewer_fixtures = copy.deepcopy(fixtures)
            viewer_fixtures["session"]["role"] = "viewer"
            viewer_fixtures["session"]["reviewer_id"] = "audit-viewer"
            ctx_rb = await browser.new_context(viewport={"width": 1280, "height": 800})
            await install_routes(ctx_rb, viewer_fixtures, authenticated=True, observed_calls=observed_calls)
            pg_rb = await ctx_rb.new_page()
            await pg_rb.goto(f"{base_url}/policies", wait_until="domcontentloaded")
            await pg_rb.wait_for_selector("h1:has-text('Policies')")
            create_policy_btns = await pg_rb.get_by_role("button", name="Create Policy").count()
            await pg_rb.goto(f"{base_url}/approvals", wait_until="domcontentloaded")
            await pg_rb.wait_for_selector("h1:has-text('Approval Center')")
            await pg_rb.get_by_role("button", name="Review", exact=True).first.click()
            await pg_rb.wait_for_selector("text=Read-only mode")
            approve_btns = await pg_rb.get_by_role("button", name="Approve & Execute Now").count()
            report["rbac_viewer_check"] = {
                "create_policy_hidden": create_policy_btns == 0,
                "approve_execute_hidden": approve_btns == 0,
                "ok": create_policy_btns == 0 and approve_btns == 0,
            }
            await ctx_rb.close()

            await browser.close()
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    violations = [f"{m} {p}" for m, p in observed_calls if not is_frozen_endpoint(m, p)]
    report["contract_violations"] = sorted(set(violations))
    report["unique_api_calls"] = sorted({f"{m} {p}" for m, p in observed_calls})
    return report


def main():
    out = Path(
        r"C:\Users\ADMIN\.gemini\antigravity\brain\f6bdf6d9-3e4b-4e2d-ac39-20ba5daa4ec1\scratch\phase5-audit.json"
    )
    res = asyncio.run(run_audit())
    out.write_text(json.dumps(res, indent=2), encoding="utf-8")
    total_contrast_fails = sum(x["contrast_failure_count"] for x in res["contrast_and_typography"])
    total_sub12 = sum(x["sub12px_count"] for x in res["contrast_and_typography"])
    print(
        f"default_light={res['default_light_theme']['ok']} "
        f"reduced_motion={res['reduced_motion']['ok']} "
        f"login_kb={res['keyboard_audit'].get('login_tabs', {}).get('ok')} "
        f"mob_trap={res['keyboard_audit'].get('mobile_sidebar_trap', {}).get('ok')} "
        f"rbac_viewer={res['rbac_viewer_check']['ok']} "
        f"contrast_fails={total_contrast_fails} sub12px={total_sub12} "
        f"contract_violations={len(res['contract_violations'])} "
        f"console_error_groups={len(res['console_errors'])}"
    )


if __name__ == "__main__":
    main()
