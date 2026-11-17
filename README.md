# PF1 v0.1 — clean reference build

A standalone implementation of **PlatFormula.One Architecture Freeze v0.1** (`docs/ARCHITECTURE_FREEZE_v0.1.md`). It shares no code or history with founder-engine, Baseline or LockStitcher.

The freeze status still holds: **design frozen, implementation not accepted.** This repo proves the governance path under simulation. The live demo steps are tracked as OPEN in `docs/ACCEPTANCE.md`.

## Run

```bash
npm run check   # secret scan + 33 tests (Node ≥20, zero dependencies)
npm run demo    # headless investor demo → acceptance receipt + ledger in runs/
npx serve pitch # or any static server — interactive pitch module
```

## Layout

| Path | Freeze section |
|---|---|
| `src/states.js` | State contract + evidence levels (proposed → authorized → executed → observed → independently_verified) |
| `src/roles.js` | Octa role lattice (logical roles, per-role action permissions) |
| `src/policy.js` | Policy decisions; restricted data classes; human approval for consequential actions |
| `src/sentry.js` | Central Sentry: Ed25519 signed, time-limited, single-use, revocable grants. `SoftwareKeyProvider` (dev only, `hardwareBacked:false`) and the `AndroidKeystoreProvider` bridge contract |
| `src/ledger.js` | Append-only hash-chained JSONL audit ledger: redaction, torn-write recovery, replay |
| `src/verifier.js` | Independent verdict. Executor ≠ verifier; unchanged state + success claim ⇒ REJECT |
| `src/worktree.js` | One builder per worktree; bounded suggestions from the others |
| `src/instances.js` | Per-instance identity and budget; per-provider target (default 4); measured costs only; online status confirmed by a third party |
| `src/conductor.js` | Voice floor control, attribution, human barge-in |
| `src/kernel.js` | Drives task contracts through the states; issues receipts |
| `src/executors/claude-code.js` | S25 HAND adapter: git worktree per task, headless `claude -p`, scrubbed env. **Not exercised in CI** |
| `pitch/` | PRESENT workflow: three synthetic presenters, evidence-linked claims, escalation, interrupt, cards/quadrants/floating/fullscreen, record hash shared across investor variants |

## Boundaries this build enforces in code

- Models never self-certify. Verdicts come from a separate VERIFIER instance that re-observes state.
- No grant, no tool call. Push, deploy and execute also need a human approval token.
- Proprietary data, investor records and credentials need explicit per-task authorization. Credential patterns are redacted from the ledger and denied in payloads.
- The software key never claims hardware backing. StrongBox requires a signed Android app bridge; Termux alone can't reach it.
- "4 per provider" is a configurable target, not a quota claim.
- The Co-CFO holds no figures. Financial questions escalate to the founder.

## Deploy (Vercel preview)

`vercel.json` serves `pitch/` as static files, with `npm run check` as the build gate and a strict CSP (no inline script or style). Put a protected `main` behind PRs before connecting the repo.

## License

UNLICENSED / private. Pending patent counsel review per the freeze's IP boundary. No MIT release until filing, scope and confidential material have been reviewed.
