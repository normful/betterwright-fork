# The evidence checklist

`betterwright_browser_evidence` records requirement-linked proof frames for one
journey at a time, so a final answer can only claim what a screenshot actually
showed.

## Operations

| Operation | Arguments | Effect |
|---|---|---|
| `initialize` | `requirements: [{id, description}]`, optional `name` | Start a journey. One atomic item per explicit constraint, filter, ranking, action, and requested datum. |
| `prove` | `proofs: [{id, evidence}]` | Capture one proof frame and mark those requirements proven. Consumes a browser step. |
| `audit` | none | Report readiness; marks a ready checklist audited. |
| `list` | `offset` (default 0), `limit` (default 20, max 100) | Paged index of every journey, current included. Does not browse or change state. |
| `get` | `name` | Full archived or current journey by exact name. Does not change state. |

Every response carries the current checklist: `ready`, `pending` ids, and each
requirement's `status`, `evidence`, `proofStep`, `proofUrl`, and `proofArtifacts`.
`archivedCount` counts finished journeys. History reads and `audit` keep working
after the browser step budget is exhausted.

## Rules the tool enforces

- `initialize` requires at least one requirement, unique non-empty ids, and
  non-empty descriptions. Omitted names are generated (`checklist-N`); given
  names must be unused and non-empty.
- A checklist with pending requirements cannot be replaced or re-initialized,
  and neither can a ready one that has not been audited. Finish the journey, then
  initialize the next one; the finished journey is archived automatically.
- `prove` needs at least one proof, an exact known id, and non-empty evidence
  text. Proofs are captured as one frame, so all ids in a call must be visible in
  that frame.
- Proof text is checked against the requirement's wording:
  - a negative state ("cannot", "unavailable", "no results") is rejected unless
    the requirement itself asks for absence;
  - exact numeric constraints ("under 50", "within 25 km") must appear in the
    proof;
  - an inclusive boundary ("or less", "up to", "≤") is rejected when the
    requirement is strict ("under", "fewer than", "before");
  - a wider numeric value is rejected when the requirement did not allow a range;
  - a required filter or facet needs visible active control state — matching item
    attributes are not enough.
- A checklist becomes ready only when every requirement is proven, and audit
  only marks it audited while ready.
- If the browser restarts (visibility change, worker restart), every proof is
  reset to pending: the old frames describe tabs that no longer exist.

## Writing requirements

Split compound constraints. "Cheapest 4-star hotel in Shibuya under $200 with a
pool" is four items, not one: (1) location is Shibuya, (2) rating filter 4-star
is visibly active, (3) price sort is cheapest, (4) the result's price is under
$200 and its amenities list shows a pool.

## Budget

`prove` consumes a browser step like any other browser call. When
`BETTERWRIGHT_PI_REQUIRE_EVIDENCE` is set, no browser call runs until a
checklist is initialized, and a finished turn with pending requirements is
nudged back into work (up to twice). `betterwright_browser_evidence` itself is
exempt from the initialization gate.
