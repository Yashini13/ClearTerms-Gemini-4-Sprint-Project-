# Source Root Specification (`src/spec.md`)

## 1. Purpose & Scope
`src/` contains all TypeScript and React application source code for **ClearTerms**, cleanly partitioned into three top-level architectural zones:
- `src/shared/` — Isomorphic, deterministic, zero-AI TypeScript domain types, schemas, financial solver, rules engine, numeric hallucination firewall, and sample datasets.
- `src/server/` — Node.js + Express + WebSocket (`ws`) backend hosting REST APIs, `WS /api/live`, security middlewares, caching, and `@google/genai` SDK integrations.
- `src/client/` — Mobile-first Vite + React + Tailwind PWA implementing the *Calm Daylight Editorial Fintech* 4-tab experience (`Scan · Live · Check · History`).

## 2. Strict Cross-Module Import Boundaries

```text
src/client/*  ──────►  src/shared/*  ◄──────  src/server/*
     │                                             │
     ▼                                             ▼
Browser / DOM / Firebase Web SDK         Node.js / Express / @google/genai
```

| Source Directory | Allowed Internal Imports | Forbidden Imports |
| :--- | :--- | :--- |
| `src/shared/*` | `src/shared/*` only | `src/server/*`, `src/client/*`, `@google/genai`, `firebase/*`, `express`, `ws`, Node built-ins (`fs`, `crypto`), DOM (`window`, `document`) |
| `src/server/*` | `src/server/*`, `src/shared/*` | `src/client/*`, `react`, `react-dom`, browser globals |
| `src/client/*` | `src/client/*`, `src/shared/*` | `src/server/*`, `@google/genai`, `express`, `ws`, `helmet`, server secrets |

## 3. Core Architectural Invariants
1. **AI Reads, Deterministic Code Calculates:** LLMs (`gemini-4-neon`, `gemini-4-live`) only extract structured fields/bounding boxes and narrate pre-computed numbers. All financial arithmetic executes exclusively inside `src/shared/calculator.ts`.
2. **Numeric Hallucination Firewall (`GeminiNumericGuard` — Priority #1):** Every AI-generated prose explanation and live transcript passes through `src/shared/numericGuard.ts` against the calculator allowlist before reaching the user.
3. **Server-Only Secrets:** `GEMINI_API_KEY` and `HMAC_SIGNING_SECRET` are never imported, logged, or bundled into `dist/` client assets.
4. **Informational Safety Guardrails:** All copy, flags, and prompts use *"warning signs"* and *"APR mismatch"* — never *"illegal"*, *"unlawful"*, or *"scam"*.
5. **Zero Cloud Image Storage:** Raw loan photos and SMS/passbook screenshots remain ephemeral in browser session memory during analysis and are never persisted to Cloud Firestore.
