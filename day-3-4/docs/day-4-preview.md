# Day 4 preview and decision

**Completion LOCAL_READY.** The previous native decision is **UNKNOWN**. Salesforce and Fuse access remain **UNTESTED**, and Day 5 execution is **HELD** pending authorized evidence and an independent decision to proceed. Every preview has writeAllowed false. No campaign cancellation, message, approval or CRM mutation was attempted.

| Case | Candidates | Preserve | Review | Observed |
| --- | --- | --- | --- | --- |
| Baseline | M1, M2, M3 | M4, M5, M6 | M7, M8 | 8 memberships for 4 observed people |
| Second P1 enrollment with exception | M2, M3 | M4, M5, M6, M9 | M1, M7, M8 | 9 memberships |
| Missing B final page with known rows present | M1 | M4, M5, M6 | M2, M3, M7, M8 | 8 memberships with B coverage incomplete |
| Reopen at revision 8 | None | None | None | Revision 7 preview superseded |

The three baseline candidates concern two people. An expected owner is tracked independently of its returned pages. Missing owners and known missing aliases stay visible even if the observed denominator shrinks. A complete zero-row page can coexist with known missing aliases and requires review.

Bidirectional manual links establish identity within the authorized account. Missing, expired, merged, domain-only and ambiguous links are withheld. Terminal work and explicit exceptions take precedence over campaign and identity rules. Onboarding and expansion remain protected when mistakenly marked approved. A candidate sharing an owner, campaign and contact with a held active enrollment becomes PAIR_CONFLICT. This compares the intended membership decision with the reported contact-stop effect scope. Duplicate enrollments are a synthetic stress case. Their reachability in Fuse remains unverified.

The coordinator compares current Salesforce data twice and reads reviewed scope twice. It rechecks current state and the canonical content of mapping, policy, memberships, exceptions, page chain and coverage. It checks the oldest material snapshot against the injected five-minute TTL. SystemModstamp participates in the comparison and digest. A record's last modification can be older than the age of the independent read. A changed timestamp invalidates the draft without creating a new rising edge. The generation check prevents an old draft from overwriting newer state. Generated JSON and Markdown are replaced individually, with held markers written before regeneration. They describe the run and cannot serve as a live current pointer. The ledger pointer checks generation, standing and expiry.

## Open risks and smallest next experiment

A change immediately after the final provider read can still supersede a preview. Separate owner snapshots lack a common transactional read in this design. The synthetic page chain checks structure and consistency rather than proving an adapter fetched every relevant object. SQLite checks are local and use a bounded lock wait. A live source would need revision completeness, latency and authorization verified independently. SHA-256 detects drift and supplies neither approval nor provenance. Approved stop eligibility would require a new comparison at the actual action boundary, including any newly enrolled contact and newly recorded exception.

After separate authorization, validate one Salesforce opportunity's IsWon transition and reopen in an isolated sandbox through a scoped reader. Independently validate the Fuse owner inventory, member identity, covered pages and action scope through read-only access. Resolve the native capability question before using this local readiness result to justify an execution milestone.
