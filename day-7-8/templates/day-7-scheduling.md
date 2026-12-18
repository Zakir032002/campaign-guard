# Day 7 scheduling evidence

**SIMULATED.** The actual Day 2 capability result was UNKNOWN and Day 6 was LOCAL_READY for the isolated simulator. Neither Salesforce nor Fuse is a connected integration. The quota and header semantics are the supplied contract assumptions. No new external reference requests were made during the offline milestone.

| Operation | Simulated principal and pool | Gate |
| --- | --- | --- |
| Preflight and invalid-campaign validation | Bound Fuse user, campaign REST pool | Current parent scope and matching worker fence. Validation is read-only. |
| Stop, including a refused retry | Same bound user and campaign pool | Current approved plan, live lease, owner pause, preflight and committed uncertainty marker. |
| Recovery and independent scan pages | Bound user, campaign pool | Read-only and scoped to the frozen run. One permit for each actual page, including empty pages. Routine pages leave two slots. |
| Identity restoration probe | Same principal, separate identity pool | Explicit operator test action. A valid actor match clears the access block; current preview and outbox conditions gate any future stop. |
| Contact activity | Configured contacts pool | Optional route classification covered by quota tests. The pilot does not use a contact timeline to infer completion. |

Quota keys omit tenant, workspace and credential identifiers so identical upstream principals share both rolling windows. The attempt key includes tenant scope via the reviewed run, operation and request position. SQLite serializes reservations and clocks are sampled after locking. Provider requests start outside the transaction after a separate fenced permit update. A crash can leave a charged but unused permit. After a committed uncertainty marker, replacement workers read back instead of writing again. One recognized 429 response can retry, subject to the two-attempt limit and earlier approval expiry. Late headers can tighten an existing cap. A changed quota plan is held pending configuration.

In the standalone last-slot comparison, FIFO missed 1 of 2 known deadlines and deadline order missed 0 of 2. In the actual worker, B supplies the two jobs because B has two legitimate batches in the unchanged pilot. Deadline ordering gave the remaining slot to the urgent preflight. The actual stop had to wait for the minute reset. Both policies missed one known stop deadline. Neither latency nor prevented delivery can be inferred from an admission timestamp.

The integrated refusal trace has A preflight and then 429 at +0 ms. B begins preflight at +1 ms and finishes both jobs during A's cooldown. A cannot retry at +5,999 ms. At +6,000 ms it obtains a fresh preflight and a new stop attempt, missing the +5,000 ms deadline. Reopen fences the retry. Disconnected owners require explicit identity restoration and cannot borrow another owner's slots. See the generated report and permit audit for actual calls, unknown deadlines, age, unused permits and per-window headroom.
