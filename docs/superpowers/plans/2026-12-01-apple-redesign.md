# VeloMesh Apple-inspired Website Implementation Plan

> **For agentic workers:** Use subagent-driven development for disjoint surfaces, then parent integration/browser QA.

**Goal:** Replace the entire Swiss website with an Apple-inspired VeloMesh product experience.
**Architecture:** Static website retained; main site and two demo styles redesigned independently against shared tokens. Existing behavior and truthful copy preserved, mirrored to docs, verified through browser and regression tests.
**Tech Stack:** HTML, CSS, browser JavaScript; existing Node/Python tests.
**Spec:** docs/superpowers/specs/2026-12-01-apple-redesign-design.md

## Global Constraints
- No new runtime dependencies or .github/workflows files.
- Preserve unrelated .gitignore and promo-video changes.
- System font; white #ffffff, silver #f5f5f7, graphite #1d1d1f, secondary #6e6e73, action #0071e3.
- 44px touch targets where practical; keyboard focus, reduced motion, narrow layouts.
- No invented claims or telemetry; no Apple logos or redistributed SF fonts.

## Review Focus
- Mobile nav and text zoom must not clip or trap keyboard focus.
- Embedded demos and controls must work after theme/style replacement.
- Clipboard failures must show a useful fallback.
- All animations remain optional; content visible without JS.
- Preserve v5 caveats and explicit illustrative labels.

### Task 1: Main product experience
- [x] Replace homepage HTML/CSS and adjust app.js, preserving all functional selectors or adapting deliberately.
- [x] Replace old palette/Swiss-only test assertions with new identity, behavior, caveat and accessibility tests; observe failures before implementation.
- [x] Exercise theme, navigation, installer, optimizer, hooks, orchestration and workbench in browser.

### Task 2: Demo interfaces
- [x] Redesign PulseLedger and Kinetix HTML/CSS, adapting canvas colors if necessary without changing simulation logic.
- [x] Verify existing buttons, ledger/revision actions and responsive charts.

### Task 3: Integration and release readiness
- [x] Mirror web assets to docs only where no unrelated changes exist.
- [x] Run Python suites, all Node tests, UI audit and Impeccable detect; resolve actual regressions.
- [x] Capture desktop/mobile screenshots and inspect; run independent visual/accessibility review and fix defects.
- [x] Document actual tokens in DESIGN.md and report precisely what is verified and where it is available.
