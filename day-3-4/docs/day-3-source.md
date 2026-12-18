# Day 3 source and ledger

**Local result LOCAL_READY.** The consulted Day 2 decision record and default evidence both show UNKNOWN and UNTESTED. The reviewed native trials remain missing. The Day 3 path is fixture replay with an independently scoped reader boundary, without provider or CRM mutations.

## Evidence and provenance

The supplied archive matched the earlier kit byte for byte. It contained no Day 3 and Day 4 directory or 32-test starter. The brief's Markdown-only fallback supplied the data and behavior specifications. The 58 earlier tests passed before changes. The bridge reuses the parent input type and compares event, owners, identities, policy and memberships using the supplied two-owner fixture. It does not invoke the earlier executor.

Requests to the eight public references in section 10 all received proxy tunnel 403, curl exit 56 and HTTP 000. These results establish a connectivity limit. Salesforce field behavior, API contracts and Fuse ownership were not independently corroborated. The first missing dependency is approved read-only access to a sanctioned Salesforce test org and confirmation that a verified actor can read the designated test opportunity and its signal. Salesforce and Fuse observations are both UNTESTED.

## Proposed operator procedure

1. Identify one isolated org and one disposable opportunity. Verify the approved observer's organization, user, instance and test identifiers outside the record. Confirm containment of campaign, email, task and integration side effects.
2. With separate authorization, have the operator verify the standard fields Id, AccountId, IsWon and SystemModstamp. Proposed custom schema includes a controlled integer CG_Revision__c and a CG_Signal__c record. These names are design proposals and must be checked against the org.
3. Proposed before-save Fast Field Updates apply only to pilot updates on an actual stage or account change and increment the controlled revision. Proposed after-save automation creates a signal with prior and current account and IsWon when the revision advances. Verify the order and prior-value behavior against other automation. Confirm behavior when the opportunity reopens and the account moves.
4. Read the committed known signal and independently retrieve the designated opportunity with the approved connection. Choose the supported API version in the org and select only the mapped fields. The adapter would alias the selected projection using an independent binding and reject unknown identifiers.
5. Verify that revision changes track every relevant update, stay monotone and do not silently reset. Check contradictory observations, delayed reads and a duplicate delivery before relying on the design. Keep any approved captured evidence in the ignored private directory.

| Input projection | Normalized fields |
| --- | --- |
| Signal Id and proposed OpportunityRef__c | Configured delivery alias and bound opportunity alias |
| Proposed PriorAccountRef__c and AccountRef__c | Previous and current account aliases |
| Proposed PriorWon__c, Won__c and Revision__c | Literal previous/current booleans and positive safe source revision |
| Opportunity Id, AccountId, IsWon, proposed CG_Revision__c and SystemModstamp | Bound opportunity/account, current win, source revision and canonical UTC timestamp |
| Independently configured organization, workspace and actor | Pilot identity checked before reads. An input org alias alone confers no authority. |

## SQLite design

The stream primary key is workspace, organization and opportunity. The event and intent keys append source revision. A semantic SHA-256 digest includes the consecutive state and both account aliases, excluding delivery identity. The first receipt stores the original delivery alias. Distinct conflicting semantic digests are audited in a separate table.

Each new receipt, head update, supersession and pending intent insertion use a short BEGIN IMMEDIATE transaction. A partial unique index permits one pending intent per stream. Foreign keys tie each intent to its event and published reviews to their intent. Reads from the source happen before or between these short database operations. A consecutive state mismatch or a gap in the configured complete stream is held. Held source receipts remain held on redelivery. A new trusted transition may create a separate intent.

Preview computation reserves a generation on the pending intent. Publish replaces its current pointer and appends an immutable review row in one transaction only if the generation still matches. Reopen and conflict invalidate that pointer while retaining event, intent and published review history. Fresh reads and the generation gate allow multiple readers to finish without stale publication. SQLite uses synchronous FULL, foreign keys and a bounded busy wait. These checks demonstrate a local file surviving close/reopen, serialized writers and rollback. Production worker recovery, distributed locking and a delivery outbox remain later work.

The replay demonstrates an opening read, E7, a semantic duplicate, a duplicate after close and reopen, revision 8 reopen, stale and duplicate old deliveries, and a fresh revision 9 win. A separate conflicting E7 quarantines its intent. An injected intent failure rolls back receipt, stream and intent before a clean-connection retry. See the generated report for actual counts.
