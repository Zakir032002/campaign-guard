# Day 1 capability checkpoint

The repository was empty at checkout. The attached kit supplied the starter code, fixture, six simulation cases and 29 passing tests. The two-owner control is the original [fixture](../fixtures/two-owners.json). Its eight memberships consist of three intended stops, three protected records and two review records. C2 in P1 is the negative membership lookup.

## Source and access record

Read-only requests to F1–F9, S1 and the Fuse API index all returned curl exit 56 and HTTP 000. The cloud proxy returned 403 while establishing the tunnel. The source list and excerpted claims came from section 11 and the operation table in the assignment. Current text, field names, documentation drift and product behavior could not be independently verified. The proxy result says nothing about the capabilities or availability of the destination service.

No authorized Fuse or Salesforce connector, bound credentials, designated workspace, permission scope or isolated test records were available. No workspace permission settings or tool schemas were observed. The local program's contracts are synthetic.

| Key | Claim or research lead in the brief | Source aliases | Workspace |
| --- | --- | --- | --- |
| won_trigger | Salesforce can model a record transition. A Fuse native trigger remains unproved. | S1 | UNKNOWN |
| account_contacts | Trace actual output to confirmed account and contact identifiers. | F3 | UNKNOWN |
| campaign_filter | Check whether a rule can select prospecting and protect onboarding, expansion and mixed campaigns. | F3 | UNKNOWN |
| existing_stop | Enrollment exclusions apply at enrollment. A separate stop operation addresses existing members and takes one contact and 1 to 50 unique owned campaign IDs. | F1, F2, F3 | UNKNOWN |
| automation_identity | The brief describes automation running under its creator. Confirm the actual runtime actor independently. | F4, F9 | UNKNOWN |
| cross_owner_action | Visibility, a discrete MCP stop action and native rule authority have different semantics. Whether the same rule can act for both owners is the key unproved assumption. | F2, F3, F4 | UNKNOWN |
| rest_ownership | The supplied contract says inventory and stop are token-owner scoped. Campaign quota is shared by user across keys and reads and writes. | F2, F5, F8, F9 | UNKNOWN |
| partial_failure_reporting | Verify per-contact results and recovery from native access loss under the ordinary operator's view. | F3, F4 | UNKNOWN |
| independent_readback | Join underlying contact IDs to membership IDs and read queue status with pagination. A historical step alone does not confirm delivery. | F6, F7 | UNKNOWN |

These are research leads from the assignment. The generated inventory leaves public state UNKNOWN for all nine questions because the pages could not be checked. No customer need has been independently established.

## Authorized discovery still required

Request read-only connector access and an operator-designated test rule. Inspect the schema for `list_automation_nodes` to identify the trigger, account/contact selection, filter and stop action. Map each input to an observed prior output. Read `get_campaign_visibility` and identify the actor without changing visibility. Inspect only the designated rule with `list_automations` and `get_automation`, and only its approved runs with `list_automation_executions` and `get_automation_execution`. Independently inspect the test targets with `list_campaign_target_contacts_tool` and `get_campaign_lead_activity_tool`. Treat these names as documentation leads pending schema checks. The MCP exclusion action is a write and is outside discovery.

When a Salesforce opportunity closes, can one native rule stop existing prospecting across two owners, preserve onboarding, and identify the contacts still exposed if one owner loses access?
