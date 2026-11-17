# Acceptance matrix — Freeze v0.1 Demo MVP

Status key: **PASS (harness)** = enforced and tested in this repo with simulated executors. **OPEN** = needs on-device or live-service evidence before the freeze's "IMPLEMENTATION NOT ACCEPTED" status can change.

| # | Criterion (frozen) | Enforced in | Test | Status |
|---|---|---|---|---|
| A1 | Human can interrupt voice | `src/conductor.js` (floor control, cancel hook, latency); `pitch/app.js` (`speechSynthesis.cancel`, Space key, mic barge-in) | `acceptance.test.js › A1`, `pitch.test.js` | PASS (harness). OPEN: real STT/TTS on S25 |
| A2 | Agent attribution visible | Ledger rejects actor-less entries; Conductor rejects unattributed speech; pitch log labels every line + "AI" marker | `A2` | PASS (harness) |
| A3 | Unauthorized tool action blocked | `Kernel.execute` gate → `Sentry.check` (signature, scope, expiry, revocation, single-use) + `Policy.decide` (role, contract, worktree owner, budget, human approval for push/deploy/execute) | `A3` (6 cases) | PASS (harness) |
| A4 | Claimed success with unchanged state rejected | `src/verifier.js` (state hash before/after, executor ≠ verifier, role = VERIFIER) | `A4 › false-success`, self-certification | PASS (harness) |
| A5 | Crash/restart recovers from ledger | `src/ledger.js` (hash chain, torn-tail quarantine, replay); Sentry/locks/registry hydrate from ledger | `A5 › crash-recovery`, tamper detection | PASS (harness) |
| A6 | No production secrets exposed | Redaction before hash/write; policy denies credential payloads and unauthorized data classes; executor env scrubbing; `scripts/secret-scan.js` gates CI + Vercel build | `A6` (4 cases) | PASS (harness) |

## Demo task steps still OPEN (need live evidence)

| Step | What closes it |
|---|---|
| Claude Code builds in a branch | Run `src/executors/claude-code.js` on S25; fresh `claude` auth check; ledger receipt with real `total_cost_usd` |
| Push protected PR | GitHub branch protection on `main` (required review + `ci` status); PR URL recorded in ledger |
| Vercel preview | Preview URL from Vercel deployment of this repo; `npm run check` passes as build command |
| Verify one real UI action | Verifier loads preview, clicks evidence link, observes `body[data-open-evidence]` (headless check in `tools/ui_check.py` pattern) |
| S26 second executor | `registry.confirmOnline('hand-s26', { observedBy: <other instance>, evidence })` with real heartbeat |
| Hardware-backed grants | Signed Android app implementing the `AndroidKeystoreProvider` bridge; attestation `STRONGBOX`/`TEE` recorded |
| OpenManus option (B) | Separate evaluation branch, no vault mounts / prod creds; compare against (A) on path handling, archive extraction, prompt injection, tool boundaries, cost, recovery |
