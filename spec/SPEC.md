# SPEC — RelayDesk × Moss Inference Hackathon (Long-Horizon Agents, Pune)
Prep foundation built 19 Dec 2026, before 24 Dec PRD kickoff. Disclosed prep; PRD/architecture phase and Moss-credit wiring happen in-window. NOT a submission.
Problem: long-running support/ops tasks die at every interruption — shift change, crash, customer silence. The next human/agent re-asks everything, re-decides settled points, loses the audit trail.
Product: RelayDesk keeps a durable task ledger: steps, decisions with reasons, remembered facts, runbook citations. Interrupt at any point; resume reconstructs exact state and next action in milliseconds, no re-asking.
Requirements:
R1 Task state machine: queued→active→waiting→done/escalated; steps with status; illegal transitions rejected.
R2 Decision log: append-only, hash-chained using the synchronous FNV-1a demo hash; verify chain entries against both stored decisions and stored chain length/head so edits and truncation are detected. UI and docs identify this as non-cryptographic. SHA-256 requires an asynchronous engine change in-window.
R3 Memory: facts with source+timestamp, recall by keyword, conflict = newest wins with history kept.
R4 Runbook retrieval: local BM25 over synthetic runbook (labelled local stand-in for Moss index), cited clause ids, measured latency.
R5 Recovery: persist task state to localStorage after every task mutation; restore it on page load and scenario selection. Keep independent scenario snapshots. Resume is available only after interruption, clears the interrupted marker, and immediately rewrites the restored task to its existing snapshot so later changes remain recoverable across reloads.
R6 Latency bench: run N retrieval+restore+resume ops, p50/p95/max, honest local numbers; Moss TTFT panel: BYO project id/key (browser-only, never stored/sent anywhere except inference.moss.dev), disclose that the search text is sent, require the relaydesk-runbook index, stream POST /v1/responses model moss/fastlane-1, abort after the first non-empty text delta or 30 seconds; without key shows gate, never fakes a number.
R7 Synthetic scenarios: 3 seeded tasks (refund escalation, vendor outage, onboarding) with planted interruption.
R8 Eval: falsifiable scripted checks — exact expected next step ID after resume, exact expected remembered fact value, save/restore roundtrip, chain tamper detection, and retrieval top-1 accuracy on labelled queries. Local only, labelled.
Non-goals: no server, no real customer data, no claim Moss is wired until credits claimed + key tested.
