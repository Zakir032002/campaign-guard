# Reviewed replay input

For an operator-approved, sanitized replay, place one ordinary JSON object in the ignored `private/session.json` inside this package. Use exactly `deliveryId`, `asOf` and `capture` at the top level. The capture has exactly `signal`, `current` and `scope`. Use the three synthetic fixtures in this package as the structural reference. Use only configured opaque aliases. `asOf` is the UTC time at which to evaluate the captured evidence. It is part of a historical replay and never establishes present workspace state.

Keep raw IDs, names, access tokens, messages, URLs and connector errors outside the replay. Use null for an unavailable current record, a missing account or a page boundary where the schema permits it. Preserve incomplete owner inventories or page chains. An empty finished page needs an explicit first page with a null next token and an empty member list. Supply both policy and mapping versions, the manual link evidence, and exceptions. Source labels are assigned by the application.

Record authorization, organization and actor verification, the designated opportunity and scope, and the independent observation provenance in the authorized evidence system. The local format cannot authenticate those facts.
