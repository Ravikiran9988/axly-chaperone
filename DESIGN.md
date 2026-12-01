---
name: AXLY Chaperone
description: Precision Governance Ledger design system for the AXLY Chaperone AI Agent Security & Governance Gateway.
colors:
  primary: "#15499e"
  primary-hover: "#103b82"
  primary-ink: "#ffffff"
  primary-dark: "#63a4ff"
  primary-dark-ink: "#0c1320"
  canvas-light: "#f6f5f1"
  surface-light: "#ffffff"
  rail-light: "#eceae3"
  inset-light: "#f1efe9"
  ink-light: "#14161a"
  ink-secondary-light: "#4a5260"
  ink-muted-light: "#545c6a"
  canvas-dark: "#111214"
  surface-dark: "#17191c"
  rail-dark: "#1c1f24"
  inset-dark: "#0e1012"
  ink-dark: "#f2f4f7"
  ink-secondary-dark: "#b4bcc8"
  ink-muted-dark: "#8d96a5"
  status-allow-light: "#115e38"
  status-allow-dark: "#5cd693"
  status-warn-light: "#7c4803"
  status-warn-dark: "#f4b854"
  status-danger-light: "#a62222"
  status-danger-dark: "#ff8080"
  status-critical-light: "#7e1028"
  status-critical-dark: "#ffa1b3"
  status-neutral-light: "#444b58"
  status-neutral-dark: "#bcc3ce"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.33
    letterSpacing: "0.05em"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  control: "4px"
  panel: "6px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-ink}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  card-panel:
    backgroundColor: "{colors.surface-light}"
    rounded: "{rounded.panel}"
    padding: "20px"
  input-field:
    backgroundColor: "{colors.inset-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "36px"
---

# Design System: AXLY Chaperone

## Overview

**Creative North Star: "Precision Governance Ledger"**

AXLY Chaperone is designed as an authoritative security governance and cryptographic audit ledger inspired by Swiss typographic technical manuals and archival verification records. Every screen prioritizes deterministic decision legibility (`ALLOW`, `DENY`, `REQUIRE_APPROVAL`, `VERIFIED`, `FAILED`), unclipped desktop operational tables (`1280px`), explicit rule precedence, and accessible cryptographic hash-chain provenance across both the default warm **Archival Vellum** light surface and optional **Graphite Vault** dark workspace.

**Key Characteristics:**
- Warm archival stone-paper default palette paired with deep Graphite Vault dark mode via semantic CSS variables (`--bg-canvas`, `--bg-surface`, `--bg-rail`, `--bg-inset`).
- Single Signal Cobalt primary interactive accent (`#15499E` light, `#63A4FF` / `#78B3FF` dark) strictly reserved for primary actions, active links, and focus rings.
- High-contrast semantic status badges paired with Lucide stroke iconography and uppercase text labels (`>= 12px` floor across every caption, badge, and chart tick).
- Hairline-divided operational tables and ledger strips that avoid generic dashboard card clutter and resting drop shadows.

## Colors

Contrast pairs meet WCAG 2.1 AA (`>= 4.5:1` for text and placeholders, `>= 3:1` for interactive controls and chart ticks) across both themes.

### Primary
- **Signal Cobalt (`#15499e` Light / `#63a4ff` Solid & `#78b3ff` Text Dark):** Primary CTA buttons, active navigation state, clickable correlation links, and 2px `:focus-visible` outlines.

### Semantic Status
- **Forest Green (`#115e38` Light / `#5cd693` Dark):** `ALLOW`, `ACTIVE`, `ENABLED`, `EXECUTED`, `VERIFIED`.
- **Signal Ochre (`#7c4803` Light / `#f4b854` Dark):** `REQUIRE_APPROVAL`, `PENDING`, `PENDING APPROVAL`, `MEDIUM RISK`, notification badge count.
- **Vermilion Red (`#a62222` Light / `#ff8080` Dark):** `DENY`, `BLOCKED`, `REJECTED`, `FAILED`, `HIGH RISK`, `INVALID CREDENTIALS`.
- **Deep Crimson (`#7e1028` Light / `#ffa1b3` Dark):** `CRITICAL RISK` (paired with an inset ring border to distinguish from `HIGH RISK`).
- **Neutral Pewter (`#444b58` Light / `#bcc3ce` Dark):** `DISABLED`, `EXPIRED`, `NOT EXECUTED`, `N/A`.

### Neutral Surfaces & Ink
- **Archival Vellum (Light Default):** Canvas `#f6f5f1`, Elevated Surface `#ffffff`, Sidebar/Table Header Rail `#eceae3`, Inset Fields/Code `#f1efe9`, Hover `#e5e2d9`, Borders `rgba(20, 22, 26, 0.13)` / `0.24`, Ink `#14161a` / `#4a5260` / `#545c6a`.
- **Graphite Vault (Dark):** Canvas `#111214`, Elevated Surface `#17191c`, Rail `#1c1f24`, Inset `#0e1012`, Hover `#242830`, Borders `rgba(255, 255, 255, 0.11)` / `0.22`, Ink `#f2f4f7` / `#b4bcc8` / `#8d96a5`.

**The Signal Discipline Rule.** Never spend accent cobalt or status hues on decorative glows, gradient fills, or left-hand row stripes; reserve semantic color strictly for decision, risk, health, and primary interaction states.

## Typography

**Display & UI Font:** `Public Sans` (fallback: `ui-sans-serif, system-ui, -apple-system, sans-serif`)  
**Code, IDs & Ledger Numbers Font:** `JetBrains Mono` (fallback: `ui-monospace, SFMono-Regular, Menlo, monospace`)

**Character:** Calm civic neo-grotesque legibility paired with tabular monospaced precision strictly for tool identifiers, UUIDs, correlation traces, resource scopes, SHA-256 digests, and timestamps.

### Hierarchy
- **Display / Page `h1`** (`600`, `22px–26px` / `1.375rem–1.625rem`, `leading-tight`): Top of `<main>` route titles (`Overview`, `Approval Center`, `Audit Logs`, etc.) and `Administrator Sign In`.
- **Section `CardTitle` (`h2`)** (`600`, `15px` / `0.9375rem`, `tracking-tight`): Panel headings.
- **Body / Controls** (`400`, `14px` / `0.875rem` prose, `13px` dense navigation/table cells): Standard reading and dense operational rows (`tabular-nums` on counts and timestamps).
- **Labels / Captions / Badges** (`500–600`, strict minimum floor `12px` / `0.75rem`): Badges, table column headers (`uppercase tracking-wider`), form labels, chart axes/legends, and footer notes. Zero `<12px` micro-text anywhere in the interface.

## Layout

- **Application Frame:** Persistent `248px` left rail (`--bg-rail`, mobile focus-trapped slide-over `< 1024px`) + `56px` sticky utility Topbar (`--bg-surface`, zero backdrop blur) + `<main id="main-content">` (`max-w-7xl` centered container, `16px–24px` padding) preceded by an accessible `"Skip to main content"` link.
- **Responsive Grids & Overflow Control:** All CSS Grid and Flex tracks wrap truncated text and charts in `min-w-0` so `360px` mobile viewports render cleanly with zero document horizontal overflow (`scrollWidth <= innerWidth`).
- **Desktop Table Budget (`1280px`):** Data tables use 4–5 consolidated columns (`px-3` padding on dense tables) so action buttons (`Edit`, `Disable`, `Review`) and final status badges remain completely unclipped inside the `1280px` content column.

## Elevation & Depth

**The Flat-Ledger-By-Default Rule.** Rest-state cards, tables, metric strips, and rail navigation sit completely flat on the surface separated only by crisp `1px` hairline borders (`--border-subtle` / `--border-strong`). Elevation shadows (`box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.32), 0 2px 8px -2px rgba(0, 0, 0, 0.16)`) apply strictly to floating layers: Modals (`z-[60]`), Drawers (`z-50`), Topbar Popovers (`z-40`), Login card container, and Toasts (`z-[70]`).

## Shapes

- **Controls (`4px` / `rounded-control`):** Buttons, Inputs, Selects, CopyButtons, filter pills, status badges, code chips, scrollbar thumbs.
- **Panels (`6px` / `rounded-panel`):** Cards, Modal dialogs, Drawers, metric ledger strips, structured alert blocks.

## Components

- **Buttons:** `4px` radius (`h-7` `xs`, `h-8` `sm`, `h-9` `md`, `h-10` `lg`), `150ms cubic-bezier(0.2, 0, 0, 1)` transitions, Signal Cobalt `primary`, solid Forest `success`, solid Vermilion `danger`, surface `outline`, rail `secondary`, transparent `ghost`, `2px` Signal Cobalt `:focus-visible` ring.
- **Badges (`Badge` / `StatusBadge`):** `4px` bordered status indicators at `12px` font size combining Lucide `14px` iconography with uppercase labels across both themes.
- **DataTable:** Keyboard-focusable (`tabIndex={0}` + `Enter`/`Space` activation ignoring inner interactive buttons/links), hairline row dividers, `--bg-rail` uppercase `12px` headers, unified loading skeletons, `EmptyState`, and `ErrorState` with retry.
- **Dialogs (`Modal`, `Drawer`, `ConfirmDialog`):** Backed by shared `useDialogA11y` hook for initial focus, `Tab` focus trapping, `Escape` dismissal, ref-stable callbacks, unique `useId()` ARIA labeling, and focus return on close.
- **Charts (`ChartCard` + `useChartTheme`):** Theme-synchronized Recharts bars and linear trends with contrast-verified axis ticks (`12px`), accessible numeric footer summaries, and synchronous rendering (zero resize animation lag).

## Do's and Don'ts

### Do:
- **Do** place the sole page `<h1>` at the top of `<main id="main-content">` and leave Topbar focused on breadcrumbs, status probes, and account actions.
- **Do** gate configuration and approval mutations using `canManageConfig` (`super_admin`) and `canApprove` (`approver`, `super_admin`) while keeping read-only inspection intact for `viewer` sessions.
- **Do** surface explicit loading, empty, and retryable error states for every primary and secondary drawer query, including hash-chain fields (`chain_seq`, `record_hash`, `previous_hash`) where present.
- **Do** enforce `min-w-0` on every grid/flex cell containing `truncate` or `font-mono` strings and verify `0` horizontal scroll at `360px`, `768px`, and `1280px`.

### Don't:
- **Don't** introduce font sizes below `12px` (`text-xs`), low-contrast muted slate grays, or gradient/glassmorphic backdrops.
- **Don't** add `border-l-4` accent bars to table rows or build 10 identical KPI boxes when consolidated ledger strips express capacity and priority clearly.
- **Don't** render smooth spline interpolation curves over sparse audit buckets or hide Recharts tooltips/legends with hardcoded dark colors.
- **Don't** persist session tokens, CSRF tokens, or raw API keys into `localStorage` or `sessionStorage`.
