"""
Playwright route-interception harness for AXLY Chaperone frontend verification.

Runs completely outside `frontend/` (never imported or bundled by Vite) and serves
mocked API responses built strictly from the backend Pydantic schemas and
frontend service contracts so all 10 routes can be verified visually and
functionally without touching ports 5173/8000 or modifying auth code.
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import json
import math
import os
import subprocess
import time
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from playwright.async_api import async_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
FRONTEND_DIR = REPO_ROOT / "frontend"
VITE_BIN = FRONTEND_DIR / "node_modules" / ".bin" / "vite.cmd"
FIXTURES_PATH = Path(__file__).resolve().parent / "fixtures.json"
DEFAULT_SCREENSHOT_ROOT = Path(
    r"C:\Users\ADMIN\.gemini\antigravity\brain\f6bdf6d9-3e4b-4e2d-ac39-20ba5daa4ec1\screenshots"
)

FROZEN_API_ENDPOINTS = {
    ("GET", "/health"),
    ("GET", "/ready"),
    ("POST", "/api/v1/auth/login"),
    ("GET", "/api/v1/auth/session"),
    ("POST", "/api/v1/auth/logout"),
    ("GET", "/api/v1/agents"),
    ("POST", "/api/v1/agents"),
    ("GET", "/api/v1/tools"),
    ("POST", "/api/v1/tools"),
    ("GET", "/api/v1/policies"),
    ("POST", "/api/v1/policies"),
    ("GET", "/api/v1/approvals"),
    ("GET", "/api/v1/audit-events"),
}

DYNAMIC_API_PREFIXES = (
    ("GET", "/api/v1/agents/"),
    ("PATCH", "/api/v1/agents/"),
    ("GET", "/api/v1/tools/"),
    ("PATCH", "/api/v1/tools/"),
    ("GET", "/api/v1/policies/"),
    ("PATCH", "/api/v1/policies/"),
    ("GET", "/api/v1/approvals/"),
    ("POST", "/api/v1/approvals/"),
    ("GET", "/api/v1/audit-events/"),
)

SCREENS = [
    ("login", "/login", False),
    ("overview", "/", True),
    ("agents", "/agents", True),
    ("agent-details", "/agents/11111111-1111-1111-1111-111111111111", True),
    ("tools", "/tools", True),
    ("policies", "/policies", True),
    ("approvals", "/approvals", True),
    ("security-events", "/security-events", True),
    ("audit-logs", "/audit-logs", True),
    ("settings", "/settings", True),
]


def is_frozen_endpoint(method: str, path: str) -> bool:
    if (method, path) in FROZEN_API_ENDPOINTS:
        return True
    for m, prefix in DYNAMIC_API_PREFIXES:
        if method == m and path.startswith(prefix):
            return True
    return False


def paginate(items: list[dict], page: int = 1, page_size: int = 20) -> dict:
    total = len(items)
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    start = (page - 1) * page_size
    end = start + page_size
    return {
        "items": items[start:end],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


def load_fixtures() -> dict:
    data = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))
    future_iso = (datetime.now(timezone.utc) + timedelta(minutes=14)).strftime("%Y-%m-%dT%H:%M:%SZ")
    for ap in data.get("approvals", []):
        if ap.get("status") == "pending":
            ap["expires_at"] = future_iso
    return data


def wait_for_server(url: str, proc: subprocess.Popen, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if proc.poll() is not None:
            out, _ = proc.communicate()
            raise RuntimeError(f"Preview server exited early ({proc.returncode}):\n{out}")
        try:
            with urllib.request.urlopen(url, timeout=1.0) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Preview server did not respond at {url} within {timeout}s")


def create_route_handler(
    base_fixtures: dict,
    *,
    authenticated: bool,
    mode: str = "normal",
    delay_ms: int = 0,
    observed_calls: list[tuple[str, str]] | None = None,
):
    state = copy.deepcopy(base_fixtures)
    auth_state = {"authenticated": authenticated}

    async def fulfill_json(route, status: int, payload: dict, allow_delay: bool = True):
        if allow_delay and delay_ms > 0:
            await asyncio.sleep(delay_ms / 1000.0)
        try:
            await route.fulfill(
                status=status,
                content_type="application/json",
                body=json.dumps(payload),
            )
        except Exception:
            pass

    async def handle_route(route):
        req = route.request
        parsed = urllib.parse.urlparse(req.url)
        path = parsed.path
        method = req.method.upper()
        qs = urllib.parse.parse_qs(parsed.query)
        if observed_calls is not None:
            observed_calls.append((method, path))

        if not is_frozen_endpoint(method, path):
            await fulfill_json(
                route,
                500,
                {"error": {"code": "CONTRACT_VIOLATION", "message": f"Unexpected API call: {method} {path}"}},
            )
            return

        if path == "/health":
            if mode == "error":
                await fulfill_json(route, 503, {"error": {"code": "HEALTH_FAIL", "message": "Mocked backend failure"}})
            else:
                await fulfill_json(route, 200, state["health"], allow_delay=(mode == "loading"))
            return

        if path == "/ready":
            if mode == "error":
                await fulfill_json(
                    route,
                    503,
                    {"status": "not_ready", "service": "AXLY Chaperone", "database": "unavailable"},
                )
            else:
                await fulfill_json(route, 200, state["ready"], allow_delay=(mode == "loading"))
            return

        if path == "/api/v1/auth/session" and method == "GET":
            if auth_state["authenticated"]:
                await fulfill_json(route, 200, state["session"], allow_delay=False)
            else:
                await fulfill_json(
                    route,
                    401,
                    {"error": {"code": "ADMIN_AUTH_REQUIRED", "message": "Administrative authentication required."}},
                    allow_delay=False,
                )
            return

        if path == "/api/v1/auth/login" and method == "POST":
            body = json.loads(req.post_data or "{}")
            auth_state["authenticated"] = True
            session = copy.deepcopy(state["session"])
            if body.get("username"):
                session["reviewer_id"] = body["username"]
            await fulfill_json(route, 200, session, allow_delay=False)
            return

        if path == "/api/v1/auth/logout" and method == "POST":
            auth_state["authenticated"] = False
            await fulfill_json(route, 200, {"logged_out": True}, allow_delay=False)
            return

        if mode == "error":
            await fulfill_json(
                route,
                500,
                {
                    "error": {
                        "code": "MOCK_INTERNAL_ERROR",
                        "message": "Simulated backend 500 error for error-state verification.",
                        "correlation_id": "corr-mock-500",
                    }
                },
            )
            return

        page_num = int(qs.get("page", ["1"])[0])
        page_size = int(qs.get("page_size", ["20"])[0])

        if path == "/api/v1/agents" and method == "GET":
            items = [] if mode == "empty" else list(state["agents"])
            if qs.get("status"):
                items = [a for a in items if a["status"] == qs["status"][0]]
            await fulfill_json(route, 200, paginate(items, page_num, page_size))
            return

        if path == "/api/v1/agents" and method == "POST":
            body = json.loads(req.post_data or "{}")
            created = {
                "id": "11111111-1111-1111-1111-111111111199",
                "name": body["name"],
                "description": body.get("description"),
                "key_prefix": "mock-agent-prefix-ui...",
                "status": "active",
                "created_at": "2026-12-01T12:00:00Z",
                "updated_at": "2026-12-01T12:00:00Z",
            }
            state["agents"].insert(0, created)
            await fulfill_json(route, 201, {**created, "api_key": "synthetic-agent-key-for-ui-fixture-only"})
            return

        if path.startswith("/api/v1/agents/") and path.endswith("/status") and method == "PATCH":
            agent_id = path.split("/")[4]
            body = json.loads(req.post_data or "{}")
            for ag in state["agents"]:
                if ag["id"] == agent_id:
                    ag["status"] = body["status"]
                    ag["updated_at"] = "2026-12-01T12:05:00Z"
                    await fulfill_json(route, 200, ag)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Agent not found"}})
            return

        if path.startswith("/api/v1/agents/") and method == "GET":
            agent_id = path.split("/")[4]
            for ag in state["agents"]:
                if ag["id"] == agent_id:
                    await fulfill_json(route, 200, ag)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Agent not found"}})
            return

        if path == "/api/v1/tools" and method == "GET":
            items = [] if mode == "empty" else list(state["tools"])
            if qs.get("category"):
                items = [t for t in items if t["category"] == qs["category"][0]]
            if qs.get("risk_level"):
                items = [t for t in items if t["risk_level"] == qs["risk_level"][0]]
            if qs.get("enabled"):
                flag = qs["enabled"][0].lower() == "true"
                items = [t for t in items if bool(t["enabled"]) is flag]
            await fulfill_json(route, 200, paginate(items, page_num, page_size))
            return

        if path == "/api/v1/tools" and method == "POST":
            body = json.loads(req.post_data or "{}")
            created = {
                "id": "44444444-4444-4444-4444-444444444499",
                "name": body["name"],
                "description": body["description"],
                "category": body["category"],
                "risk_level": body["risk_level"],
                "enabled": bool(body.get("enabled", True)),
                "created_at": "2026-12-01T12:00:00Z",
                "updated_at": "2026-12-01T12:00:00Z",
            }
            state["tools"].insert(0, created)
            await fulfill_json(route, 201, created)
            return

        if path.startswith("/api/v1/tools/") and method == "PATCH":
            tool_name = urllib.parse.unquote(path.split("/")[4])
            body = json.loads(req.post_data or "{}")
            for t in state["tools"]:
                if t["name"] == tool_name:
                    t.update({k: v for k, v in body.items() if v is not None})
                    t["updated_at"] = "2026-12-01T12:05:00Z"
                    await fulfill_json(route, 200, t)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Tool not found"}})
            return

        if path == "/api/v1/policies" and method == "GET":
            items = [] if mode == "empty" else list(state["policies"])
            if qs.get("agent_id"):
                items = [p for p in items if p["agent_id"] == qs["agent_id"][0]]
            if qs.get("tool_name"):
                items = [p for p in items if p["tool_name"] == qs["tool_name"][0]]
            if qs.get("decision"):
                items = [p for p in items if p["decision"] == qs["decision"][0]]
            if qs.get("enabled"):
                flag = qs["enabled"][0].lower() == "true"
                items = [p for p in items if bool(p["enabled"]) is flag]
            await fulfill_json(route, 200, paginate(items, page_num, page_size))
            return

        if path == "/api/v1/policies" and method == "POST":
            body = json.loads(req.post_data or "{}")
            created = {
                "id": "55555555-5555-5555-5555-555555555599",
                "version": 1,
                "created_at": "2026-12-01T12:00:00Z",
                "updated_at": "2026-12-01T12:00:00Z",
                **body,
            }
            state["policies"].insert(0, created)
            await fulfill_json(route, 201, created)
            return

        if path.startswith("/api/v1/policies/") and method == "PATCH":
            policy_id = path.split("/")[4]
            body = json.loads(req.post_data or "{}")
            for p in state["policies"]:
                if p["id"] == policy_id:
                    p.update({k: v for k, v in body.items() if v is not None})
                    p["version"] += 1
                    p["updated_at"] = "2026-12-01T12:05:00Z"
                    await fulfill_json(route, 200, p)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Policy not found"}})
            return

        if path == "/api/v1/approvals" and method == "GET":
            items = [] if mode == "empty" else list(state["approvals"])
            if qs.get("status"):
                items = [a for a in items if a["status"] == qs["status"][0]]
            if qs.get("agent_id"):
                items = [a for a in items if a["agent_id"] == qs["agent_id"][0]]
            if qs.get("tool_name"):
                items = [a for a in items if a["tool_name"] == qs["tool_name"][0]]
            await fulfill_json(route, 200, paginate(items, page_num, page_size))
            return

        if path.startswith("/api/v1/approvals/") and path.endswith("/approve") and method == "POST":
            ap_id = path.split("/")[4]
            body = json.loads(req.post_data or "{}")
            for ap in state["approvals"]:
                if ap["id"] == ap_id:
                    execute_now = bool(body.get("execute_now", True))
                    ap["status"] = "executed" if execute_now else "approved"
                    ap["reviewer_id"] = state["session"]["reviewer_id"]
                    ap["reviewer_comment"] = body.get("comment")
                    ap["reviewed_at"] = "2026-12-01T12:05:00Z"
                    await fulfill_json(
                        route,
                        200,
                        {
                            "approval": ap,
                            "execution_status": "EXECUTED" if execute_now else "APPROVED",
                            "output": {"status": "sent"} if execute_now else None,
                            "verification": (
                                {
                                    "verification_id": "ver-verify-1",
                                    "status": "VERIFIED",
                                    "method": "mock_email_db_query",
                                    "message": "Mocked state transition independently verified.",
                                }
                                if execute_now
                                else None
                            ),
                        },
                    )
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Approval not found"}})
            return

        if path.startswith("/api/v1/approvals/") and path.endswith("/reject") and method == "POST":
            ap_id = path.split("/")[4]
            body = json.loads(req.post_data or "{}")
            for ap in state["approvals"]:
                if ap["id"] == ap_id:
                    ap["status"] = "rejected"
                    ap["reviewer_id"] = state["session"]["reviewer_id"]
                    ap["reviewer_comment"] = body.get("comment")
                    ap["reviewed_at"] = "2026-12-01T12:05:00Z"
                    await fulfill_json(route, 200, {"approval": ap, "execution_status": "REJECTED"})
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Approval not found"}})
            return

        if path.startswith("/api/v1/approvals/") and method == "GET":
            ap_id = path.split("/")[4]
            for ap in state["approvals"]:
                if ap["id"] == ap_id:
                    await fulfill_json(route, 200, ap)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Approval not found"}})
            return

        if path == "/api/v1/audit-events" and method == "GET":
            items = [] if mode == "empty" else list(state["audit_events"])
            if qs.get("agent_id"):
                items = [ev for ev in items if ev["agent_id"] == qs["agent_id"][0]]
            if qs.get("tool_name"):
                items = [ev for ev in items if ev["tool_name"] == qs["tool_name"][0]]
            if qs.get("decision"):
                items = [ev for ev in items if ev["decision"] == qs["decision"][0]]
            if qs.get("event_type"):
                items = [ev for ev in items if ev["event_type"] == qs["event_type"][0]]
            if qs.get("verification_status"):
                items = [ev for ev in items if ev["verification_status"] == qs["verification_status"][0]]
            if qs.get("correlation_id"):
                items = [ev for ev in items if ev["correlation_id"] == qs["correlation_id"][0]]
            if qs.get("order", ["desc"])[0] == "asc":
                items = sorted(items, key=lambda x: x["created_at"])
            else:
                items = sorted(items, key=lambda x: x["created_at"], reverse=True)
            await fulfill_json(route, 200, paginate(items, page_num, page_size))
            return

        if path.startswith("/api/v1/audit-events/") and method == "GET":
            ev_id = path.split("/")[4]
            for ev in state["audit_events"]:
                if ev["id"] == ev_id:
                    await fulfill_json(route, 200, ev)
                    return
            await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Audit event not found"}})
            return

        await fulfill_json(route, 404, {"error": {"code": "NOT_FOUND", "message": "Unmatched route"}})

    return handle_route


async def install_interception(
    context,
    base_fixtures: dict,
    *,
    authenticated: bool,
    mode: str = "normal",
    delay_ms: int = 0,
    observed_calls: list[tuple[str, str]] | None = None,
):
    handler = create_route_handler(
        base_fixtures,
        authenticated=authenticated,
        mode=mode,
        delay_ms=delay_ms,
        observed_calls=observed_calls,
    )
    await context.route("**/api/**", handler)
    await context.route("**/health", handler)
    await context.route("**/ready", handler)


async def capture_screens_async(
    *,
    phase: str,
    screens_filter: set[str] | None,
    port: int,
    skip_captures: bool,
    include_states: bool,
    run_interactions: bool,
) -> dict:
    fixtures = load_fixtures()
    out_dir = DEFAULT_SCREENSHOT_ROOT / phase
    out_dir.mkdir(parents=True, exist_ok=True)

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

    results: dict = {
        "phase": phase,
        "captures": [],
        "state_checks": [],
        "interactions": [],
        "console_errors": [],
        "api_calls": [],
    }
    observed_calls: list[tuple[str, str]] = []

    try:
        base_url = f"http://127.0.0.1:{port}"
        wait_for_server(base_url, proc)
        print(f"[{phase}] Vite preview ready at {base_url}", flush=True)

        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True, channel="msedge")
            viewports = [("1280", 1280, 800), ("768", 768, 1024), ("360", 360, 800)]

            if not skip_captures:
                for slug, route_path, needs_auth in SCREENS:
                    if screens_filter and slug not in screens_filter:
                        continue
                    for theme in ["dark", "light"]:
                        context = await browser.new_context(viewport={"width": 1280, "height": 800})
                        await context.add_init_script(f"localStorage.setItem('axly_chaperone_theme', '{theme}');")
                        await install_interception(
                            context,
                            fixtures,
                            authenticated=needs_auth,
                            mode="normal",
                            observed_calls=observed_calls,
                        )
                        page = await context.new_page()
                        page_errors: list[str] = []
                        page.on("pageerror", lambda err: page_errors.append(str(err)))
                        page.on(
                            "console",
                            lambda msg: page_errors.append(msg.text)
                            if msg.type == "error" and "Failed to load resource" not in msg.text
                            else None,
                        )

                        for idx_vp, (vp_name, w, h) in enumerate(viewports):
                            await page.set_viewport_size({"width": w, "height": h})
                            if idx_vp == 0:
                                await page.goto(f"{base_url}{route_path}", wait_until="domcontentloaded")
                                await page.wait_for_selector("h1", timeout=10000)
                                await page.wait_for_timeout(650)
                            else:
                                await page.wait_for_timeout(200)
                            metrics = await page.evaluate(
                                """() => ({
                                    overflow: document.documentElement.scrollWidth > window.innerWidth,
                                    scrollWidth: document.documentElement.scrollWidth,
                                    innerWidth: window.innerWidth,
                                    h1: document.querySelector('h1')?.textContent?.trim() || null,
                                    dark: document.documentElement.classList.contains('dark'),
                                })"""
                            )
                            shot_path = out_dir / f"{slug}-{theme}-{vp_name}.png"
                            await page.screenshot(path=str(shot_path), full_page=True)
                            entry = {
                                "screen": slug,
                                "route": route_path,
                                "theme": theme,
                                "viewport": vp_name,
                                "overflow": metrics["overflow"],
                                "h1": metrics["h1"],
                                "errors": list(page_errors),
                                "file": str(shot_path),
                            }
                            results["captures"].append(entry)
                            print(
                                f"  {shot_path.name} | h1={metrics['h1']!r} | overflow={metrics['overflow']} | errs={len(page_errors)}",
                                flush=True,
                            )
                        if page_errors:
                            results["console_errors"].append(
                                {"screen": slug, "theme": theme, "errors": page_errors}
                            )
                        await context.close()

            if include_states:
                for state_mode, delay in [("loading", 1200), ("empty", 0), ("error", 0)]:
                    for slug, route_path, needs_auth in SCREENS:
                        if not needs_auth:
                            continue
                        if screens_filter and slug not in screens_filter:
                            continue
                        context = await browser.new_context(viewport={"width": 1280, "height": 800})
                        await context.add_init_script("localStorage.setItem('axly_chaperone_theme', 'dark');")
                        await install_interception(
                            context,
                            fixtures,
                            authenticated=True,
                            mode=state_mode,
                            delay_ms=delay,
                            observed_calls=observed_calls,
                        )
                        page = await context.new_page()
                        await page.goto(f"{base_url}{route_path}", wait_until="domcontentloaded")
                        if state_mode == "loading":
                            await page.wait_for_timeout(350)
                            has_skeleton = await page.locator("[aria-busy='true'], .animate-pulse").count() > 0
                            results["state_checks"].append({"screen": slug, "state": "loading", "ok": has_skeleton})
                            print(f"  [state:loading] {slug} -> {has_skeleton}", flush=True)
                        elif state_mode == "empty":
                            await page.wait_for_timeout(600)
                            text = await page.locator("main").inner_text()
                            ok = len(text.strip()) > 0
                            results["state_checks"].append({"screen": slug, "state": "empty", "ok": ok})
                            print(f"  [state:empty] {slug} -> {ok}", flush=True)
                        elif state_mode == "error":
                            try:
                                await page.wait_for_selector("[role='alert']", timeout=5000)
                            except Exception:
                                pass
                            main_text = await page.locator("main").inner_text()
                            has_alert = (
                                await page.locator("[role='alert']").count() > 0
                                or "Simulated backend 500" in main_text
                                or "UNREACHABLE" in main_text
                            )
                            results["state_checks"].append({"screen": slug, "state": "error", "ok": has_alert})
                            print(f"  [state:error] {slug} -> {has_alert}", flush=True)
                        await context.close()

            if run_interactions:
                ctx = await browser.new_context(viewport={"width": 1280, "height": 800})
                await ctx.add_init_script("localStorage.setItem('axly_chaperone_theme', 'dark');")
                await install_interception(
                    ctx, fixtures, authenticated=True, mode="normal", observed_calls=observed_calls
                )
                page = await ctx.new_page()
                await page.goto(f"{base_url}/", wait_until="domcontentloaded")
                await page.wait_for_selector("h1", timeout=10000)
                await page.wait_for_timeout(500)

                await page.keyboard.press("Tab")
                active_tag = await page.evaluate("() => document.activeElement?.tagName || null")
                results["interactions"].append({"check": "keyboard_tab", "active_tag": active_tag, "ok": active_tag is not None})

                for nav_label in ["Agents", "Tools", "Policies", "Approvals", "Security Events", "Audit Logs", "Settings", "Overview"]:
                    link = page.get_by_role("navigation", name="Main navigation").get_by_role("link", name=nav_label)
                    await link.click()
                    await page.wait_for_timeout(200)
                results["interactions"].append({"check": "sidebar_navigation_all", "ok": True})
                await ctx.close()

            await browser.close()
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    unique_calls = sorted({f"{m} {p}" for m, p in observed_calls})
    results["api_calls"] = unique_calls
    return results


def main():
    parser = argparse.ArgumentParser(description="Verify AXLY Chaperone frontend via mocked Playwright routes")
    parser.add_argument("--phase", choices=["before", "pilot", "after"], required=True)
    parser.add_argument("--screens", default="", help="Comma-separated screen slugs (default: all)")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--skip-captures", action="store_true", help="Skip screenshot captures")
    parser.add_argument("--states", action="store_true", help="Also verify loading/empty/error states")
    parser.add_argument("--interactions", action="store_true", help="Run keyboard and navigation checks")
    parser.add_argument("--report-out", default="", help="Optional JSON report path")
    args = parser.parse_args()

    screens_filter = {s.strip() for s in args.screens.split(",") if s.strip()} or None
    summary = asyncio.run(
        capture_screens_async(
            phase=args.phase,
            screens_filter=screens_filter,
            port=args.port,
            skip_captures=args.skip_captures,
            include_states=args.states,
            run_interactions=args.interactions,
        )
    )
    if args.report_out:
        Path(args.report_out).write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(
        f"[{args.phase}] Captures={len(summary['captures'])}, states={len(summary['state_checks'])}, "
        f"console_error_groups={len(summary['console_errors'])}, unique_api_calls={len(summary['api_calls'])}",
        flush=True,
    )


if __name__ == "__main__":
    main()
