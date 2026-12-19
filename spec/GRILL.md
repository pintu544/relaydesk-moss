# GRILL — Review finding fixes

1. **What is the accepted state source after a reload?** The selected scenario's localStorage snapshot is authoritative; load restores it without clearing it.
2. **When may Resume be used?** Only while the selected task is marked interrupted. Resume clears that marker and immediately persists the restored task.
3. **How are scenarios isolated?** Each scenario uses its own `relaydesk:<scenario-id>` snapshot; the selected scenario id is persisted separately.
4. **Which hash is claimed in this demo?** Synchronous FNV-1a only, labelled non-cryptographic. SHA-256 waits for an asynchronous engine change in-window.
5. **What chain integrity metadata is authoritative?** Each task stores chain length and head; verification also compares every chain decision with the task decision list.
6. **What makes resume and recall evaluations falsifiable?** Resume compares the exact next step id; recall compares an exact fact value. Save/restore and tamper checks run as named evaluations.
7. **How are decision and fact mutations entered?** Inline forms save decisions with reason and an optional runbook clause id, and facts with key, value, and source.
8. **What happens at a planted interruption point?** Reaching the configured completed-step count displays a suggestion; the operator chooses whether to interrupt.
9. **What are Moss measurement limits?** Ignore empty text deltas, abort on the first non-empty delta, enforce a 30-second timeout, and disclose the search text is sent to Moss.
10. **What evidence closes this fix?** `node --test` passes, modules parse, the static page and modules are served locally, and the visual detector is clean. A rendered browser check requires an available browser runtime.
