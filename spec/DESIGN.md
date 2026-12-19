# DESIGN
Dependency-free HTML/CSS/ES modules, static. src/engine.js pure (state machine, memory, BM25, synchronous FNV hash chain, bench stats, resume brief), src/data.js synthetic runbook+scenarios+eval queries, src/html.js HTML escaping, src/moss.js adapter (abortable fetch streaming, TTFT), src/app.js UI wiring and per-scenario localStorage persistence, tests/engine.test.js node:test.
UI: header w/ synthetic+prep labels; task board (3 scenarios, step checklist, interrupt/resume, Wait/Escalate, decision and fact forms); resume brief + decision timeline; runbook retrieval with decision citations; local bench and evaluation panels; Moss TTFT panel with password key input and busy state. Dark ops-console theme, responsive, accessible labels.

The chain uses FNV-1a synchronously for the in-window demo. SHA-256 via Web Crypto requires changing engine hashing to an asynchronous contract; it is not claimed in this version.
