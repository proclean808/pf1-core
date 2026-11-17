# Amendments to Architecture Freeze v0.1

Change by versioned amendment with rationale and evidence. Never silently replace architecture with a vendor template.

## A-0.1.1 — Rejected verification returns to AWAITING_AUTHORIZATION (2026-11-16)

**Change.** The freeze lists the happy path and terminal failures but not the edge taken after a REJECT verdict. This build adds `VERIFYING -> AWAITING_AUTHORIZATION`. There is no `VERIFYING -> EXECUTING` edge.

**Rationale.** Grants are single-use. Rework after a rejected claim must pass policy again and get a fresh signed grant, so a builder can't loop on a stale authorization.

**Evidence.** `test/acceptance.test.js › A4 false-success`: the old grant is refused after REJECT, and a new grant leads to PASS → VERIFIED.

## A-0.1.2 — Investor Q&A escalates on ties with unverified claims (2026-11-16)

**Change.** If any equally relevant claim lacks verified evidence, the question goes to the human founder rather than getting a partial AI answer.

**Rationale.** The project rule "unsupported questions are escalated to the human founder rather than answered speculatively" applies even when a verified claim matches the question equally well.

**Evidence.** `test/pitch.test.js › financial questions escalate`.
