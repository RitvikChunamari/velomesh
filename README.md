<div align="center">

<img src="./web/brand/velomesh-wordmark.svg" alt="VeloMesh — Super-Tool v5.0" width="380" height="99" />

<br />

<img src="./web/brand/velomesh-action-badge.svg" alt="VELOMESH/AUTO — Dynamic Multi-Model & Skill Engine" width="380" height="44" />

### **Build Polished Websites, Full-Stack Products, Backends, Frontends & Databases in One Prompt — With Dynamic Multi-Model Switching (`velomesh/auto`).**
**Autonomous Internet Capability Engine · Prompt Optimizer · Platform Skill Mesh · RTK & Security Hooks**

### 🌐 **[Live Interactive Product Experience → velomesh.pages.dev](https://velomesh.pages.dev/)**

[![Website](https://img.shields.io/badge/Website-velomesh.pages.dev-5B67F1?style=flat&logo=cloudflarepages&logoColor=white)](https://velomesh.pages.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Python 3.9+](https://img.shields.io/badge/Python-3.9%2B-3776AB.svg?logo=python&logoColor=white)](https://www.python.org/)
[![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933.svg?logo=node.js&logoColor=white)](https://nodejs.org/)
[![MCP Compatible](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-8A2BE2)](https://modelcontextprotocol.io)
[![Capabilities: MCPs · APIs · Agents · Skills](https://img.shields.io/badge/Internet%20Mesh-MCPs%20%C2%B7%20APIs%20%C2%B7%20Agents%20%C2%B7%20398%2B%20Skills-success)](#how-velomesh-orchestrates-the-entire-stack-from-one-prompt)

**Supported AI Agents (Auto-Wired Globally in 1 Command):**  
`Claude Code` · `OpenAI Codex` · `Cursor` · `GitHub Copilot` · `Google Antigravity` · `OpenCode` · `VS Code`

</div>

---

## v5.0 — Zero-Cache-Bust, Empirical Cross-Harness Engine

Node.js 18+ and Python 3.9+ standard libraries only; no new runtime packages.

- **Prefix-locked sessions:** send `X-VeloMesh-Session-Id` (or reuse the returned ID). SHA-256 covers static system/developer instructions and tool schemas. Dynamic `dynamic_context`, `hook_context`, and `optimizer_context` go only to the latest user-message tail. A provider-observed warm session retains its orchestrator when switching is uneconomic or would alter the prefix; caller prefix drift returns HTTP 409. This uses retention, not a hidden sub-agent dispatch.
- **Strict routing:** architecture/security cannot silently fall back to small or unknown-capability models. Real upstream failure returns HTTP 503, never fabricated model output. Simulation requires the operator's `--simulate` flag. Responses, including errors, carry `X-VeloMesh-{Intended-Tier,Selected-Model,Fallback-Reason,Escalation-Event,Cache-Preserved,Estimated-Usd-Saved}` and append metadata-only JSONL receipts.
- **Adaptive harness:** small/local models retain core file/edit/search/test tools. Explicit optional catalog blocks (`available_skills`, `skills_catalog`, `mcp_catalog`, `optional_context`) are removed before establishing a session prefix. Essential instructions are never truncated: an oversized core harness is rejected. The 4,000-token upper bound uses conservative UTF-8 byte accounting, excludes conversation history, and includes dynamic instruction tails. Frontier models retain full context.
- **Empirical routing:** `.velomesh/routing-ledger.jsonl` records real usage and verification. Five verified, priced observations per model/repository/phase are required before choosing the cheapest passing model. Unknown costs/cache results remain `null`; simulation is excluded. MCP `verify_project` accepts `model` and `phase` to join actual qualifying test receipts to unverified executions; zero-test/skipped-only runs and unrecognized test summaries do not qualify. `routing_ledger_stats` reads measured totals. Existing test-execution consent (`AGENT_FUSION_ENABLE_CHECKS=1`) still applies.
- **Rule lock:** `.velomesh/rules.spec.md` and `rules.lock.json` synchronize managed blocks across Claude, Cursor, Codex, Copilot, and `.agent/rules/velomesh.md`. Editing one managed block can update the canonical spec. Conflicting edits fail with exact section diffs; user text outside markers is preserved.
- **Adversarial verification:** `verify-diff` / MCP `verify_diff_adversarial` snapshot staged, unstaged and nonignored untracked content into a disposable detached worktree, run explicit argv test commands, and request a real cross-family review. Missing tests/reviewer, malformed verdicts, failures and timeouts return `BLOCK`; cleanup runs in `finally`. Worktrees are **not an OS sandbox**; run only trusted repository tests.

```sh
python3 scripts/velomesh.py sync-rules --apply
python3 scripts/velomesh.py sync-rules --check
node scripts/gateway.mjs --hud              # one-line snapshot
node scripts/gateway.mjs --hud --watch      # refresh every second; Ctrl-C exits
python3 scripts/velomesh.py verify-diff --author-model gpt-5.4 \
  --test-command '["node","--test","tests/gateway.test.mjs"]'
```

`--repo PATH` scopes both Python commands; otherwise they use the current directory. Bootstrap uses existing managed rules or the bundled Python `rule_body()`; `--check` never writes. Review requires an authenticated, discoverable model from a different family. Large review prompts (over 23,000 characters), symlinks, credential-like paths, and snapshots over 64 MiB/10,000 files fail closed instead of silently omitting evidence.

**Pricing is explicit:** configure gateway `prices` or `VELOMESH_MODEL_PRICES` as a JSON object keyed by actual upstream model, with nonnegative `input`, `cachedInput`, and `output` rates in USD per million tokens. Anthropic cache writes additionally require `cacheWrite` for complete cost accounting. No live prices are bundled. HUD cache-dollar savings use observed cached tokens and configured rates, not routing projections; unavailable measurements display `n/a`. CLI bridges without provider usage stay unknown and do not qualify as priced empirical evidence. Sessions are in-memory (one-hour idle TTL); restarting the gateway cold-starts locks.

Native hook adapters receive `injectionTarget: latest_user_tail`; payloads containing `messages` are rewritten directly. Hosts that only consume `additionalContext` must honor the tail-placement contract rather than copying it into system instructions. Provider cache hits are measured separately from prefix invariance; an unchanged hash is not a cache-hit claim.

## ⚡ What Is VeloMesh?

VeloMesh is **not** a passive skill pack. It is an **always-on, autonomous Full-Stack & Internet Capability Engine** that sits underneath all of your AI coding agents (`Claude Code`, `Cursor`, `Codex`, `GitHub Copilot`, `Antigravity`, and `OpenCode`).

When you submit a single prompt to build a product, VeloMesh intercepts the task before your agent writes a single line of code and autonomously coordinates **every layer of software creation**:

1. **🎨 Awwwards-Grade Frontend & Interactive Motion:** Automatically routes `frontend-design`, `impeccable`, `emil-design-eng`, `gsap-core`, `gsap-scrolltrigger`, interactive WebGL/Canvas physics, and 86+ reference design systems (`Linear`, `Raycast`, `Stripe`, `Vercel`, `Framer`)—banning flat, generic "AI slop" layouts.
2. **⚙️ Production Backend & API Architecture:** Enforces `backend-patterns`, `api-connector-builder`, auth/RBAC boundaries, rate limiting, and `security-review`.
3. **🗄️ Database Schemas & State Integrity:** Orchestrates `postgres-patterns`, `prisma-patterns`, row-level security (RLS), indexing, and zero-downtime migrations.
4. **🌐 Live Internet Provisioning (MCPs · APIs · Agents · Skills):** If your prompt needs an external payment processor, cloud SDK, database connector, or MCP server you don't have installed, VeloMesh searches the internet on the fly, downloads or synthesizes a validated capability wrapper, and hot-links it into your active session in milliseconds.
5. **🧪 Autonomous TDD & Browser Verification:** Pairs `test-driven-development` with live Playwright / `browser-qa` visual inspection at desktop and mobile viewports before declaring completion.

---

## 🧠 One Prompt Builds Everything — But You Still Must Elaborate Your Vision

> **VeloMesh automates 100% of the engineering stack, skills, MCP servers, APIs, and subagents—but it cannot get inside your brain to see what you want or think like you.**

With VeloMesh, you **never** have to tell your AI agent *which tools, skills, slash commands, or MCP servers to use*. VeloMesh wires all of that invisibly.

However, **you still must elaborate what you want to build**. Your product vision, target users, core workflows, aesthetic taste, and domain rules live inside your head.
- If you give a vague 4-word prompt (*"build a fitness app"*), VeloMesh's **Vision Clarity Gate** (`NEEDS_ELABORATION`) detects the missing product dimensions and instructs your agent to ask 2–3 sharp, high-leverage product questions (`brainstorming` / `grilling`) instead of guessing and spitting out generic AI slop.
- When you **elaborate your product vision in one prompt**, VeloMesh (`READY_FOR_FULLSTACK_EXECUTION`) unleashes the entire full-stack pipeline in a single shot.

### ❌ Vague Prompt vs. ✅ Vision-Elaborated One-Shot Prompt

| Dimension | ❌ Underspecified Prompt (`NEEDS_ELABORATION`) | ✅ Elaborated One-Shot Prompt (`READY_FOR_FULLSTACK_EXECUTION`) |
| :--- | :--- | :--- |
| **What You Type** | *"Make a SaaS website and backend for me."* | *"Build **PulseLedger**, a real-time multi-tenant treasury platform for seed-to-Series-B CFOs. Give the marketing site and app an editorial dark aesthetic inspired by Linear and Stripe with interactive Canvas cashflow projections and GSAP scroll choreography. Build the backend API in FastAPI + PostgreSQL with row-level security, Stripe webhook ingestion for live burn-rate alerts, and full Playwright E2E tests."* |
| **Slash Commands / Skill Flags Needed?** | `0` | `0` (Never mention skills, MCPs, or `/commands`) |
| **What VeloMesh Does** | Pauses via `brainstorming` to ask who your users are, what workflows matter, and what visual mood you want—preventing generic AI slop. | Autonomously provisions Stripe MCP + Postgres patterns + GSAP ScrollTrigger + Linear design tokens + TDD & Browser QA, building the complete frontend, backend, and database in one shot. |

---

## 🚀 1-Command Global Installation

Run this single command once in your terminal. It installs VeloMesh, provisions **398+ curated skills & 86+ brand design systems**, and automatically wires the MCP server, `PreInvocation` hooks, and global rules across **Claude Code, Cursor, Codex, GitHub Copilot, Antigravity, and OpenCode**:

### macOS & Linux
```bash
curl -fsSL https://raw.githubusercontent.com/RitvikChunamari/velomesh/main/install.sh | bash
```

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/RitvikChunamari/velomesh/main/install.ps1 | iex
```

*No JSON files to edit. No API keys required. Works automatically in every project from your very next prompt.*

---

## 🔄 How VeloMesh Orchestrates the Entire Stack from One Prompt

```mermaid
flowchart LR
    A["Your Elaborated 1-Shot Product Prompt"] --> B["VeloMesh PreInvocation Hook"]
    B --> C{"Vision Clarity Check"}
    C -- "Vague / Underspecified" --> D["Brainstorming Gate (Ask 2-3 Sharp Vision Questions)"]
    C -- "Vision Elaborated" --> E["Full-Stack Layer Synthesizer"]
    E --> F["Frontend + GSAP + Design Tokens"]
    E --> G["Backend API + Auth + Security"]
    E --> H["Database Schema + Migrations"]
    E --> I["Internet MCP / API Auto-Provisioner"]
    F & G & H & I --> J["TDD + Live Browser QA Verification"]
```

---

## 📦 Curated Foundation + Infinite Internet Mesh

Out of the box, VeloMesh indexes and hot-links capabilities from the strongest open-source engineering repositories while discovering new MCPs and APIs from GitHub on demand:

- **[Everything Claude Code (ECC)](https://github.com/affaan-m/everything-claude-code)** — 300+ engineering skills across backend architecture, PostgreSQL, Prisma, security auditing, Python/TypeScript/Go/Rust idioms, and E2E testing.
- **[Superpowers](https://github.com/obra/superpowers)** — Brainstorming, test-driven development, systematic debugging, and parallel subagent execution.
- **[GSAP & Emil Kowalski Design Engineering](https://github.com/greensock/gsap-skills)** — ScrollTrigger choreography, custom cubic-bezier physics, tactile micro-interactions, and 60fps compositor performance.
- **[Awesome Design MD](https://github.com/VoltAgent/awesome-design-md)** — 86+ real-world product design systems (`Linear`, `Stripe`, `Vercel`, `Raycast`, `Framer`, `Apple`).
- **[Model Context Protocol (MCP) & Live GitHub Mesh](https://github.com/modelcontextprotocol/servers)** — On-the-fly discovery and wrapper synthesis for any external API, SDK, or MCP server.

---

## 🧠 Multi-Model Orchestrator (`velomesh/auto`) — Dynamic Mid-Execution Model Switching

Select **`velomesh/auto`** as your model or launch profile once. VeloMesh runs a lightweight local OpenAI + Anthropic gateway (`http://127.0.0.1:4190`) that inspects every turn and automatically switches upstream models mid-execution as your task moves across phases:

| Task Phase | Routed Primary Ladder | Antigravity Tier | Switch Logic |
| :--- | :--- | :--- | :--- |
| **Architecture & RLS** | `claude-opus-4-6` → `gpt-5.4` → `grok-4` → `gemini-3.1-pro` | `pro` | System design, PostgreSQL RLS, migrations & hard tradeoffs |
| **Frontend & Swiss UI** | `claude-sonnet-4-6` → `gemini-3.1-pro` → `gpt-5.4` → `grok-4` | `pro` | Visual hierarchy, self-hosted typography & 60fps canvas motion |
| **Implementation** | `gpt-5.3-codex` → `claude-sonnet-4-6` → `grok-4` → `gemini-3.1-pro` | `pro` | Typed multi-file code synthesis and tool loops |
| **Fast Triage & Search** | `gemini-3-flash` → `grok-code-fast-1` → `claude-haiku-4-5` → `gpt-5-mini` | `flash_lite` | Sub-second lookups, formatting & short turns |
| **Cross-Family Review** | Independent family (`previousFamily` excluded first) | `pro` | Prevents self-grading bias during security & QA verification |

### Additive Harness Setup & Model Pickers (Zero Native Login Disruption)
- **OpenCode:** Appears directly in `/models` as `velomesh/auto` (plus `architect`, `frontend`, `fast`, `review`) using `@opencode/ai/providers/openai-compatible` inside `~/.config/opencode/opencode.json` alongside existing providers.
- **OpenAI Codex CLI & App:** Appears directly in the `/model` dropdown via top-level `model_catalog_json` (`~/.codex/velomesh-models.json`) and `[model_providers.velomesh]` (`wire_api = "responses"`) + `codex -p velomesh` in `~/.codex/config.toml` while preserving built-in OpenAI models.
- **Claude Code:** Appears in `/model` via `env.ANTHROPIC_CUSTOM_MODEL_OPTION` and `modelPicker` (`replaceBuiltInOptions: false`) in `~/.claude/settings.json`, plus `velomesh claude` — starts the local gateway automatically and scopes `ANTHROPIC_BASE_URL=http://127.0.0.1:4190` only to that child process while leaving native Claude OAuth untouched.
- **Cursor & Grok / OpenAI-Compatible CLIs:** Point custom base URL to `http://127.0.0.1:4190/v1` and model to `velomesh/auto`.
- **Google Antigravity IDE:** Installed cleanly as plugin `velomesh` and skill `/velomesh` (`~/.gemini/config/plugins/velomesh`). Because Antigravity's top IDE dropdown is server-managed, VeloMesh orchestrates multi-model delegation under the hood via its MCP server (`select_model_route`, `gateway_status`, `route_task`) and subagent model tiers (`pro`, `flash`, `flash_lite`).
- **Persistent Auto-Start Daemon:** `velomesh gateway install-service` registers a background launchd (`dev.velomesh.gateway`) or systemd user service so `http://127.0.0.1:4190/v1` stays live across reboots, routing through direct API keys, local routers (`nine-router` / `omniroute` / `freellmapi`), or installed CLIs (`claude`, `codex`, `gemini`, `opencode`) with automatic failover.

---

<details>
<summary><b>⚙️ Optional CLI Reference (Gateway, Model Routing & Inspection)</b></summary>

<br>

VeloMesh runs 100% autonomously on every prompt. These CLI utilities start/inspect the multi-model gateway, preview routing decisions, or pre-fetch capabilities:

```bash
# Inspect VeloMesh ASCII emblem HUD, virtual models, and discovered API/CLI upstreams
velomesh gateway hud

# Start / check / stop the local multi-model gateway (127.0.0.1:4190/v1)
velomesh gateway start
velomesh gateway status
velomesh gateway stop

# Launch Claude Code scoped cleanly to velomesh/auto without touching native OAuth
velomesh claude

# Preview turn-by-turn model selection and cross-family switching
velomesh route-model "Review PostgreSQL RLS migration for tenant isolation leaks" --previous-model claude-opus-4-6

# Preview how VeloMesh synthesizes a full-stack bundle & checks vision clarity for any prompt
python3 ~/.velomesh/scripts/velomesh.py bundle "Build a multi-tenant AI billing dashboard with FastAPI, Postgres RLS, Stripe webhooks, and GSAP animations"

# Check installed capability count and auto-wired agent harnesses
velomesh status

# Manually search or pre-install a capability (MCP, API, Agent, or Skill) from the internet
velomesh install-skill "stripe billing mcp"

# Remove VeloMesh managed rules from your agents
velomesh uninstall-rules
```

</details>

---

## 🔒 Security & Engineering Guarantees

- **Zero Runtime Dependencies:** Built purely on the Python 3.9+ and Node.js 18+ standard libraries.
- **Non-Destructive:** Existing custom skills, MCP servers, and user rules are preserved and backed up automatically before any update.
- **Symlink & Resource Hardened:** All internet-provisioned repositories are size-capped, UTF-8 validated, and stripped of unsafe symlinks before hot-linking.

## 📄 License

Released under the [MIT License](LICENSE). Created by [Ritvik Chunamari](https://github.com/RitvikChunamari).
