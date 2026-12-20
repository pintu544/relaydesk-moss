# RelayDesk

**Live demo:** https://relaydesk-moss.vercel.app

RelayDesk is a long-horizon support and operations task ledger. Shift changes, customer silence, and process crashes often force the next person to repeat questions, redo decisions, and reconstruct work from scattered notes. RelayDesk keeps task steps, remembered facts, decisions, and runbook citations together so an interrupted task can be restored with its next action visible.

**Track:** Long-Horizon Agents (Moss Inference Hackathon, Pune). This repository is a disclosed prep foundation dated 19 Dec 2026, before the 24 Dec PRD kickoff. It is not a hackathon submission.

## Architecture

- `src/engine.js` is a dependency-free ESM task state machine, memory ledger, BM25 retrieval, decision chain, recovery, evaluation, and timing utilities. The decision chain uses a synchronous FNV hash for this non-cryptographic demo. SHA-256 requires an asynchronous engine change and is a future in-window task.
- `src/data.js` contains synthetic runbook clauses, three synthetic interruption scenarios, and labelled retrieval queries.
- `src/moss.js` is a browser fetch adapter for streaming Moss Responses and measuring time to the first output text delta.
- `src/app.js` connects the dashboard, per-scenario local storage recovery, local BM25 retrieval, benchmark, evaluation, and optional live Moss measurement.
- `index.html` contains the responsive dark operations console and inline CSS.

The local retrieval benchmark measures 200 browser-local retrieval, restore, and resume operations. It is not an inference measurement and does not represent Moss performance. The decision hash chain is useful for demonstrating tamper detection but its FNV hashes are not cryptographic evidence. The UI labels it “FNV hash chain (non-crypto demo) verified” when intact. SHA-256 needs an asynchronous engine change in-window.

## Moss wiring

Create the `relaydesk-runbook` index before requesting a live measurement. The panel discloses that the search text is sent to Moss. With credits claimed and a project ID/key available, enter them and request a live measurement. The adapter sends a streaming request to `https://inference.moss.dev/v1/responses` with `Authorization: Bearer <project-id>:<project-key>` and `{ model: "moss/fastlane-1", input: prompt, indexes: ["relaydesk-runbook"], stream: true }`. The key exists only in the page's input and request memory, is not persisted or logged, and is sent only to the Moss inference endpoint. The browser BYO-key flow is for a demo; do not ship a project key in a public client. Moss credits are claimed via the Moss Discord; no credits or tested key are included here. The UI shows no Moss TTFT number unless a real stream emits a non-empty `response.output_text.delta`; the request times out after 30 seconds.

## Honesty labels

All people, records, runbook clauses, scenario facts, and timings are synthetic or locally measured. The app is a prep foundation; it does not claim completed in-window architecture, claimed Moss credits, a tested Moss project, production cryptography, real customer data, or a deployed service.

## Run and test

Requires Node.js with built-in `node:test` and a browser that supports native ES modules. There are no package dependencies.

```sh
npm test
npm start
```

Open `http://localhost:4173`. No server API is used for task data; interruption snapshots are stored in that browser's local storage.

## Demo walkthrough

1. Select a synthetic scenario and review its goal, steps, remembered facts, and decision history.
2. Advance a step, then interrupt. The app persists each mutation to that scenario's local storage snapshot and clears the active in-memory task.
3. Resume is enabled only after interruption. Reloading restores the saved scenario; resume clears the interrupted marker and rewrites the restored state to the same snapshot, and further changes continue to be saved.
4. Search synthetic runbook clauses and run local latency and retrieval evaluations.
5. Leave Moss credentials blank to see the gate. Enter BYO credentials only when ready for a real request; the panel reports only measured TTFT from the first streamed text delta.
