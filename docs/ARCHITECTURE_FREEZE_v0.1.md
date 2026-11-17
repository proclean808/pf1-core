# PlatFormula.One — Architecture Freeze v0.1
Date: 2026-11-16 | Status: DESIGN FROZEN, IMPLEMENTATION NOT ACCEPTED

## Product thesis
A mobile-first, multi-model collaborative operating environment. Two Samsung phones provide authenticated local control, policy enforcement, encrypted vault access and agent session routing; cloud-hosted flagship models provide inference and specialized execution. A voice-first conductor coordinates human and agent contributions without obscuring who did what. A dynamic presentation/builder surface can show agents as cards, quadrants, floating guides or full-screen workspaces.

## Non-negotiable boundaries
- Public casual app and hardened proprietary vault environment are distinct security domains. An Android app cannot simply absorb another app's private state or voice stream; use supported APIs, deep links, accessibility where authorized, or explicitly approved screen capture.
- Hardware-backed Android Keystore/StrongBox, when available, protects keys and signs grants. The chip does not execute arbitrary LLMs or guarantee stolen-device security by itself. Require device lock, user authentication, revocation and encrypted storage.
- Four instances per provider is a configurable target, not a confirmed entitlement or fourfold increase in quotas. Each instance has its own identity, budget, task and evidence trail.
- One builder owns each worktree/task. Other models provide bounded suggestions, tests and independent review, not conflicting concurrent writes.
- Every consequential action requires a policy decision and evidence; no model self-certifies successful completion.
- No proprietary documents, investor records or credentials go to models without explicit per-task authorization and data minimization.

## Three workflows
1. BUILD: voice intent -> task contract -> Claude Code lead builder -> optional OpenManus orchestration/sandbox -> tests -> protected GitHub PR -> Vercel preview -> acceptance receipt.
2. OPERATE: voice intent -> Central Sentry signed grant -> phone/browser/API executor -> observed result -> independent verification -> audit ledger.
3. PRESENT: knowledge-grounded storyboard -> media assets -> voice/visual agent cues -> interactive pitch experience -> human interruption and handoff -> conversion analytics, with consent and provenance.

## Octa role lattice
WATCH (attention), VECTOR (intent/planning), SCOUT (retrieval), LEDGER (evidence), HAND (execution), ECHO (voice), SENTRY (authorization), VERIFIER (independent verdict). Eight roles are logical functions, not necessarily eight simultaneously running models. Agents may be pooled across two phones and remote services.

## State contract
REQUESTED -> PLANNED -> PREFLIGHT -> AWAITING_AUTHORIZATION -> AUTHORIZED -> EXECUTING -> VERIFYING -> VERIFIED. Terminal failures: FAILED, BLOCKED, PARTIAL, ROLLED_BACK. Distinguish proposed, authorized, executed, observed and independently verified.

## OpenManus decision
Evaluate FoundationAgents/OpenManus as optional execution framework, not as an identity/security boundary. Its Anthropic configuration uses an API key, not the Claude Code CLI subscription session. First compare: (A) Claude Code directly as builder, (B) Claude Code with OpenManus as an isolated worker. Check sandbox path handling, archive extraction, prompt injection, tool permission boundaries, cost and recovery. No vault mounts or production credentials during evaluation.

## Demo MVP: one of each, then scale
- S25: controller + Claude Code builder (verified installed; authentication not freshly tested).
- S26: second executor only after independently confirmed online.
- One additional model as reviewer, one voice interface, one independent verifier.
- Task: build a small custom interactive pitch module, create tests, push protected PR, deploy Vercel preview, independently verify one real UI action and one intentionally false success report.
- Acceptance: human can interrupt voice; agent attribution visible; unauthorized tool action blocked; claimed success with unchanged state rejected; crash/restart recovers from ledger; no production secrets exposed.

## Investor demonstration
Show an on-device voice request becoming a task; Claude Code builds in a branch; a second model gives one concise suggestion; the independent verifier rejects a deliberately false success; the corrected build passes tests and appears in a Vercel preview; the concierge yields screen space to a cinematic, interactive pitch. Show receipts, latency and costs measured, not estimated.

## IP / release boundary
Keep specific implementation details and unpublished invention disclosures private pending patent counsel review and prior-art search. Distinguish potential inventions (cross-model policy, phone vault grants, multi-instance routing, verified collaborative workflow) from existing StrongBox/Keystore, MCP and agent orchestration. MIT-licensed public SDK is permissible only after reviewing patent filing, licensing scope and confidential material. MIT does not prohibit commercial reuse.

## Immediate verified facts (2026-11-16)
Connected Remote Desktop Commander device: SM-S938U1 (Galaxy S25 Ultra), Termux; Claude Code 2.1.112, Git and Python available. No S26 connectivity, OpenManus installation, multi-provider voice integration or end-to-end acceptance test verified in this work session.

## Freeze control
This document is a baseline design. Change by versioned amendment with rationale and evidence. Never silently replace architecture with a vendor template.
