# Pi extension: prefix the registered tool names with `betterwright_`

Status: implemented on `feat/pi-guidance-skill` on 2026-11-27, unpushed. Plan
opened then, reviewed twice with Norman, implemented in one commit. Nothing here
changes behaviour other than the names the model and the operator type: the four
Pi tools are `betterwright_browser`, `betterwright_browser_login`,
`betterwright_browser_evidence`, `betterwright_browser_visibility`, and the
command is `/betterwright-visibility`.

## Problem

The Pi extension registers four tools under generic names — `browser`,
`browser_login`, `browser_evidence`, `browser_visibility`
(`src/pi-extension.ts:887`, `:901`, `:937`, `:631`). Nothing in a tool name says
which product supplies it, so a host that also loads another browser-ish
extension or an MCP server surfaces ambiguous entries in `searchTools()`,
`ALL_TOOLS`, `tool_search`, and `--tools` lists.

The rename the operator asked for: every registered Pi tool name gains a
`betterwright_` prefix.

Concrete example of the ambiguity: a codemode script that has both a generic
`browser` and this extension loaded cannot tell from the name which one is the
policy-guarded persistent session; `searchTools("browser")` returns both.

This is a naming change with a hard compatibility edge: pi silently ignores an
unknown `--tools` name (`getToolListError` validates only `+`/`-` mixing,
`dist/core/settings-manager.js:45`-`:55`), so a host configured with the old
names loses the tools with no error. That edge is the main thing this plan has
to decide, not the rename itself.

## Scope

Default: **the four Pi tool names, plus the `/browser-visibility` command.**
Settled at review on 2026-11-27; see the decisions table at the end.

| Surface | Names today | In scope | Why |
|---|---|---|---|
| Pi extension (`src/pi-extension.ts`) | `browser`, `browser_login`, `browser_evidence`, `browser_visibility` | **yes** | the request |
| MCP server (`src/mcp-server.ts:398`-`:428`) | `browser`, `browser_batch`, `browser_download`, `browser_record`, `browser_login`, `browser_handoff`, `browser_doctor` | no | MCP clients already namespace by server (`mcp__betterwright__browser` in pi); the seven names are a published protocol surface and a separate breaking change |
| SDK harness (`src/agent.ts:349`, `:411`) | `browser`, `login`, `done`, … | no | internal agent loop, never model- or host-named |
| `/browser-visibility` command (`src/pi-extension.ts:643`) | `browser-visibility` | **yes** | Norman's call, for consistency with the tool names: leaving it would be the one surviving old word |
| `BETTERWRIGHT_PI_*` env vars | — | no | out of scope |

## Pi facts this plan depends on

| Fact | Evidence |
|---|---|
| `namespace` does not prefix or rewrite a tool name; it is a grouping label for codemode's `describeNamespace()` and `searchTools({ namespace })` | `dist/core/extensions/types.d.ts:431`-`:446`, `:502` |
| `--tools` / `defaultTools` match exact names; a name that matches no registered tool is ignored without a diagnostic | `dist/core/settings-manager.js:45`-`:55`, `dist/core/agent-session.js:1205`-`:1230` |
| Tool names reach providers verbatim, so they must stay in `[A-Za-z0-9_-]` and short; `betterwright_browser_visibility` is 32 chars | `dist/core/extensions/types.d.ts:474`-`:475` |
| `isMcpToolName` is a `mcp__` prefix test, so the renamed tools stay non-MCP: an allowlist still has to name each one | `dist/core/mcp-servers.js:37`-`:39`, `dist/core/agent-session.js:1205` |
| `registerTool` stores into a per-extension map keyed by name and does not reject a duplicate across extensions | `dist/core/extensions/loader.js:239`-`:249` (inferred for the cross-extension case: the merge happens in `refreshTools`, which is not readable in the published bundle) |
| Deferred tools are excluded from codemode's description catalog, so a rename costs no prompt characters | `dist/extensions/codemode/tool.js:126` |

## Decisions

| Question | Decision | Why |
|---|---|---|
| Rename map | see Target state | mechanical, as requested |
| `namespace` field | keep `name: "betterwright"`, `description` unchanged | the namespace is already the product name; changing it too would churn `searchTools({ namespace })` callers for no gain |
| Legacy aliases | do **not** register the old names | a second `browser` tool would be found by every `searchTools("browser")` and can collide with any other extension's `browser`; the collision outcome is unverified, so not worth it for a compatibility shim |
| Migration aid | docs + CHANGELOG breaking entry only, no runtime warning | the extension cannot read `--tools` or `defaultTools`; sniffing `process.argv` covers one of the four ways a host can name a tool and would be a guess at the others |
| `/browser-visibility` | renamed `/betterwright-visibility` | Norman's decision 2026-11-27: consistency beats avoiding a second small break |
| Internal name plumbing | one **module-private** `PI_TOOL_NAMES` constant, referenced everywhere in the extension | the four names currently appear as 18 separate literals in `src/pi-extension.ts`; the gate messages and trace labels must not drift from the registrations. Private, because `types/` is hand-written and exporting it would add a permanent package symbol for no consumer |
| MCP + SDK | untouched | Norman's decision 2026-11-27: Pi only; MCP keeps its published names |

## Target state

| Now | After |
|---|---|
| `browser` | `betterwright_browser` |
| `browser_login` | `betterwright_browser_login` |
| `browser_evidence` | `betterwright_browser_evidence` |
| `browser_visibility` | `betterwright_browser_visibility` |
| `/browser-visibility` | `/betterwright-visibility` |
| MCP `browser`, `browser_batch`, … | unchanged |

## Work items

### 1. `src/pi-extension.ts`

Add, next to the description constants (`:87`-`:111`):

```ts
const PI_TOOL_NAMES = {
  browser: "betterwright_browser",
  login: "betterwright_browser_login",
  evidence: "betterwright_browser_evidence",
  visibility: "betterwright_browser_visibility",
} as const;
```

Then replace every literal that names a Pi tool:

| Line | Today | Change |
|---|---|---|
| `:584` | `"browser_visibility accepts only mode."` | name from the constant |
| `:631`, `:887`, `:901`, `:937` | `name: "browser_visibility" \| "browser" \| "browser_login" \| "browser_evidence"` | `PI_TOOL_NAMES.*` |
| `:638`, `:895`, `:931`, `:943` | `makeRenderCall("browser_…")` | `PI_TOOL_NAMES.*` (label text only) |
| `:656` | `"Initialize browser_evidence with every atomic task requirement before browsing."` | new name — the model reads this and must call the right tool |
| `:674` | `toolName !== "browser_evidence"` | constant |
| `:761`, `:766`, `:815`, `:820`, `:832` | evidence-gate errors naming `browser_evidence` | new name |
| `:853` | `executeBrowser("browser_evidence", …)` | constant |

The slash command at `:643` is renamed too: `pi.registerCommand("betterwright-visibility", …)`.
Its description string ("Set browser visibility: …") is unchanged — it describes
the browser, not the tool name.

Not changed: `DEFERRED_TOOL_METADATA` (`:103`-`:111`, including `namespace`),
the four description strings (`:91`-`:100` — `BROWSER_DESCRIPTION` and
`LOGIN_DESCRIPTION` already say "betterwright-browser skill", no tool name),
`envBoolean`/`resolvedBrowserOptions`
(`:112` onward), `traceStep` (`:186`-`:210`, which will now write the new names
into the trace `action` field as a side effect).

### 2. `types/pi-extension.d.ts`

Doc comments that name tools: `:43` (`requireEvidence`), `:165`
(`browser_evidence get`), `:186`-`:189` (the createPiExtension summary).

No declaration change: `PI_TOOL_NAMES` stays module-private, so the only public
surface that moves is the four tool names themselves, which are not in the
`.d.ts` — they are strings handed to `pi.registerTool` at runtime.

### 3. Tests

| File | Lines | Note |
|---|---|---|
| `tests/node/pi-extension.test.ts` | `:25` (fake `activeTools`), `:57`, `:60` (command name), `:68`, `:174`-`:181` (registration-order key list), `:196`-`:202` (annotations), `:280`-`:336` (evidence gate), `:400`-`:436`, `:489` (`activeTools` assertion), `:504`-`:505`, `:560`-`:569` (vault-off omission) | 36 occurrences |
| `tests/node/pi-evidence-history.test.ts` | `:29` | `tools.get("browser_evidence")` |
| `tests/node/browser.test.ts` | Pi harness only: `:4533`, `:4536`, `:4537`, `:4539`, `:4563`, `:4564`, `:4569`, `:4571`, `:4578`, `:4587`, `:5628`, `:5633`, `:5645` | the `:1041`, `:2409`, `:2452` cases are MCP and must keep the old names |
| `research/pi-evidence-history-probe.ts` | `:20` | dev probe |

The name-pinning assertion is now the **only** guard against drift, since the
constant is private: assert the exact four keys of the fake's tool map
(`["betterwright_browser_visibility", "betterwright_browser",
"betterwright_browser_login", "betterwright_browser_evidence"]`), replacing the
old-name list at `:174`-`:181`. A future literal regression then fails loudly
instead of silently renaming a tool back.

### 4. `pi-skills/betterwright-browser/`

| File | Lines | Change |
|---|---|---|
| `SKILL.md` | `:3` (frontmatter `description` names all four tools — this is what routes the skill), `:14`, `:22`-`:23` (`--tools` example), `:27`, `:78`, `:91`, `:125`, `:128` (`/browser-visibility`) | new names |
| `references/evidence.md` | `:3`, `:59` | new names |

The frontmatter description is the only always-on prose in the Pi path, and it
is the routing key: it must name exactly the registered names or the skill stops
matching the tools it documents.

### 5. Docs

| File | Lines | Change |
|---|---|---|
| `SETUP.md` | `:164`-`:166` (tool list), `:177` (`--tools` example), `:187`, `:189`-`:190` (`/browser-visibility` invocations), `:200`, `:289` (`BETTERWRIGHT_PI_REQUIRE_EVIDENCE`), `:348` (timeout list) | new names and the new command, plus a one-paragraph note that the Pi names changed and MCP names did not |
| `docs/environment.md` | `:168` | new name |
| `CHANGELOG.md` | Unreleased → **Changed** (breaking) | state the four old→new names and the command rename, that `--tools browser` is now silently ignored, and that MCP is unaffected |
| `README.md`, `skills/*`, `docs/browser-api.md`, `docs/credentials.md`, `docs/agent.md`, `docs/cli.md` | — | unchanged: their `browser_login` hits are MCP references |

### 6. Benchmarks — deliberately untouched

Norman's decision: leave `benchmarks/online-mind2web/` alone again. That has a
consequence sharper than the last session's, and it must be recorded rather than
discovered by whoever next runs the harness:

`benchmarks/online-mind2web/runner.ts:490` passes
`--tools browser,browser_download,browser_evidence`. After this rename **all
three names match nothing** — `browser_download` was already removed from the Pi
path, and the other two are renamed. pi ignores unknown names silently, so a
future `full-300` run would have no BetterWright tool at all and score
approximately zero for reasons unrelated to the model. `agent-prompt.md:9`/`:13`
would then instruct the model to call a tool that does not exist.

The one-line fix, if and when the harness is revived:
`--tools betterwright_browser,betterwright_browser_evidence`, plus the two
prompt lines. Recorded here so it is a known task, not a mystery.

## Compatibility

| Host configuration | After the rename |
|---|---|
| `--tools betterwright_browser,…` / `defaultTools` naming the new names | works |
| `--tools browser,browser_evidence` (today's docs) | **silently nothing** — pi ignores unknown names; only the `+codemode`/`+tool_search` routes still work, because they search by name |
| codemode script calling `tools.browser(...)` | throws unknown tool; `searchTools("betterwright")` finds the new names |
| `tool_search` query "browser" | still matches, because every new name contains `browser` |
| Session resumed from a transcript that called `browser` | those calls stay in the transcript; the old names are no longer registered, so nothing re-executes them |
| Typing `/browser-visibility visible` | unknown command; `/betterwright-visibility visible` works |
| MCP client | unaffected |

## Gates

`bun run lint`, `bun run typecheck`, `bun run test:types`, `bun run test:unit`,
`bun run check:build`, under the pinned Bun 1.4.0
(`tests/node/runtime.test.ts:28`; this host's mise default is 1.4.3 and fails
that one test for environmental reasons — not from the rename).

**Live Pi session (required by Norman's decision — static gates cannot see the
failure mode here).** After `bun run build`:

```bash
pi --tools betterwright_browser,betterwright_browser_evidence \
   --extension ./dist/src/pi-extension.js
```

Confirm three things and record the output in the implementation record:

1. the `betterwright-browser` skill is listed with its description;
2. `betterwright_browser` and `betterwright_browser_evidence` are declared and
   one call runs;
3. `pi --tools browser --extension ./dist/src/pi-extension.js` shows **no**
   BetterWright tool — the silent-miss compatibility edge, observed rather than
   inferred.

`--skill ./pi-skills` is the skill-only variant if the extension misbehaves.

Rename-specific check, run after the edits and expected to print nothing:

```bash
git grep -n -E '"(browser|browser_login|browser_evidence|browser_visibility)"' \
  -- src/pi-extension.ts tests/node/pi-extension.test.ts \
     tests/node/pi-evidence-history.test.ts pi-skills types/pi-extension.d.ts
git grep -n -E '\bbrowser_(evidence|visibility|login)\b' -- SETUP.md \
  docs/environment.md pi-skills
```

The second command may still match prose that names an MCP tool (its
descriptions quote `browser_login`) and the `SETUP.md` MCP contrast table;
every remaining hit must be read before it is left in place. `benchmarks/` is
excluded from the check on purpose: it keeps the old names by decision, and work
item 6 records that as a known breakage.

## Risks

- **Silent misconfiguration.** The biggest one: a host on the old names loses
  the tools with no error and no warning. Only documentation and the CHANGELOG
  mitigate it, by decision above.
- **Two naming schemes in one product.** After this change MCP answers to
  `browser*` and Pi answers to `betterwright_browser*`. Docs must be explicit
  per surface, or a reader will apply the wrong list. `SETUP.md` §2 vs §3 is
  where that split already lives.
- **Drift between registration and messages.** The evidence-gate errors tell the
  model which tool to call next; a missed literal makes the model call a name
  that no longer exists. The `PI_TOOL_NAMES` constant plus the pinning assertion
  are the guard.
- **Trace and test fixtures.** `traceStep` writes the tool name as `action`, and
  `tests/node/pi-extension.test.ts:316` asserts it. Any external consumer of a
  trace JSONL that filters on `action === "browser_evidence"` breaks — no such
  consumer was found in this repo.
- **Command muscle memory.** `/browser-visibility` becomes `/betterwright-visibility`;
  pi has no alias mechanism for commands, so the old spelling simply fails.
- **The benchmark is broken until someone updates it.** Accepted by decision.
  `benchmarks/online-mind2web/runner.ts:490` will name three tools that no
  longer exist, so any `full-300` run produces a near-zero score from a missing
  tool rather than from model behaviour. Not in CI, so nothing fails — which is
  exactly why it is written down here.

## Decisions taken at review (2026-11-27)

Asked and answered by Norman; these are settled, not defaults.

| Question | Answer |
|---|---|
| MCP names in the same change? | **No** — Pi only. MCP keeps its seven published names; `betterwright_browser_batch`-style renames would break every client config and gain little, since MCP clients already show the server |
| Migration aid for old `--tools` lists? | **Docs + a CHANGELOG breaking entry only.** Rejected: a `session_start` `process.argv` sniff (covers only the CLI path, guesses at `defaultTools`) and deprecated alias tools (a second `browser` risks colliding with another extension's tool) |
| Rename `/browser-visibility`? | **Yes** — `/betterwright-visibility`, folded into this change |
| `PI_TOOL_NAMES` public or private? | **Private** — `types/` is hand-written and there is no consumer outside the extension; tests pin the literals instead |
| Branch? | **Stack on `feat/pi-guidance-skill`** — one review, one release, both breaking changes together |
| Update the benchmark harness? | **No** — left untouched again; the resulting breakage is recorded in work item 6 and Risks |
| Live Pi session as a gate? | **Yes** — required, because a silently ignored tool name is invisible to lint, typecheck, and unit tests |

## Remaining open questions

1. **Is `betterwright_browser` the right shape, or should it be
   `betterwright__browser`?** Default: single underscore, matching the requested
   `betterwright_browser*` pattern. Alternative: the `mcp__server__tool`
   double-underscore convention, which pi treats specially (`isMcpToolName`) and
   would change allowlist behaviour — do not do this without re-reading that
   code.
2. **Does the SDK harness (`src/agent.ts`) also need prefixed names for
   consistency?** Default: no; its names never leave the process.

## Implementation record (2026-11-27)

One commit on `feat/pi-guidance-skill`, stacked on the guidance-skill work as
decided.

- **Changed:** `src/pi-extension.ts` (private `PI_TOOL_NAMES` at `:112`-`:120`,
  seven message/call sites in the evidence and visibility paths, four
  registrations, four render labels, the command name), `types/pi-extension.d.ts`
  doc comments, `tests/node/pi-extension.test.ts` (36 references),
  `tests/node/pi-evidence-history.test.ts`, `tests/node/browser.test.ts` (13 Pi
  harness references; the MCP cases keep their names), `research/pi-evidence-history-probe.ts`,
  `pi-skills/betterwright-browser/SKILL.md` (frontmatter description 502 → 554
  chars) and `references/evidence.md`, `SETUP.md` §2 (tool list, `--tools`
  example, downloads, visibility, evidence history, env table, plus a migration
  paragraph), `docs/environment.md`, `CHANGELOG.md` Unreleased.
- **Not changed:** `benchmarks/online-mind2web/**`, per decision — still names
  the three dead tools. MCP and `src/agent.ts` names, `BETTERWRIGHT_PI_*` env
  vars, `DEFERRED_TOOL_METADATA.namespace`.

### Gates

All green under the pinned Bun 1.4.0 (`/tmp/bun140/bun-linux-x64/bun`):
`build`, `lint` (exit 0, pre-existing warnings only), `typecheck`, `test:types`,
`test:unit` (1340 → 1341 pass, 24 skip, 0 fail), `check:build`.

One failure was real and worth recording: the first `test:unit` run failed with
`[1, "browser", ...]` in the trace assertion. The cause was a literal the plan's
own work item missed — `executeBrowser("browser", params, signal)` at the
`browser` registration (`src/pi-extension.ts:904`), which wrote the old name into
the trace `action` field. Fixed by using `PI_TOOL_NAMES.browser`.

### Live Pi session (the gate static checks cannot replace)

Driven headless in RPC mode with a throwaway probe extension that records
`pi.getActiveTools()` and `ctx.getSystemPrompt()` at `session_start`, so no model
call and no browser launch:

| Run | Result |
|---|---|
| `--tools betterwright_browser,betterwright_browser_evidence` + the extension | `activeTools` = `["betterwright_browser", "betterwright_browser_evidence"]` |
| `--tools browser` + the extension | `activeTools` = `[]` — the silent-miss edge, observed |
| `--skill ./pi-skills/betterwright-browser --tools read,betterwright_browser,…` | the skill is listed with the four new names in its description |

Two pi behaviours learned while doing this, both relevant to anyone repeating
the check:

- A declared tool with no `promptSnippet` does not appear in the system prompt's
  tool section at all, so the system prompt is not a way to observe a deferred
  tool's declaration — `pi.getActiveTools()` is.
- pi lists skills only when a file-reading tool is declared
  (`dist/core/system-prompt.js:102`-`:106`). A run with `--no-builtin-tools` —
  which the benchmark harness passes — advertises no skill even with
  `--skill`.
