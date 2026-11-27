# Pi extension: move guidance into an on-demand skill

Status: planned, reviewed, not implemented. Decisions were first taken with
Norman on 2026-11-27; a second pass read the extension, the tests, the release
scripts, and pi 1.6.1's shipped types and docs, and amended the plan. Norman
approved the amended design: silent downloads with rewritten guidance, corrected
annotations, `deferred` exposure with no discovery activation, no benchmark
changes, no release-gate changes.

## Problem

The Pi extension pays a fixed prose cost on every request:

| Piece | Chars | Source |
|---|---|---|
| `agentSystemPrompt()` appended to the system prompt | 4,335 | `src/pi-extension.ts:1004` → `src/prompt.ts:114` |
| `browser_download` description | 1,711 | `src/pi-extension.ts:976` |
| `browser` description (`TOOL_DESCRIPTION`) | 1,659 | `src/pi-extension.ts:95` |
| `browser_login` description | 650 | `:918` |
| `browser_evidence` description + snippet + guidelines | 864 | `:960` |
| `browser` promptSnippet + promptGuidelines | 211 | `:902` |
| `browser_visibility` description | 333 | `:635` |

Total 9,763 chars of prose (~2.7k tokens) plus 2,885 chars of parameter
schemas, on every request, for five tools.

Two further defects:

- `before_agent_start` returns `{ systemPrompt }`, which pi stores as
  `forceSystemPrompt` (`dist/core/extensions/runner.js:1160`). A forced prompt is
  opaque and has no sections, so the transcript cannot diff prompt sections.
- The handler's `Array.isArray(event.systemPrompt)` branch is dead:
  `types.d.ts:743` declares `readonly systemPrompt: string`.

## Pi facts this plan depends on

Checked against pi 1.6.0 as installed and pi 1.6.1 as published. Between the two,
`dist/core/extensions/types.d.ts` differs only in two doc-only hunks
(`blockedKind`, `after_provider_response`); `dist/extensions/codemode/tool.js`
and `dist/extensions/tool-search/index.js` are byte-identical. The facts below
hold for both.

| Fact | Evidence |
|---|---|
| `exposure`, `namespace`, `annotations`, `defaultActive`, `executionMode` are real `ToolDefinition` fields | `types.d.ts:500`-`:532` |
| `deferred` = callable from other tools, not listed by codemode, findable by `tool_search` | `docs/extensions.md:2765`, `:2661` |
| Registering a non-`direct`/non-`model-only` tool does not activate it | `docs/extensions.md:2770` |
| Annotations are unverified MCP-style hints used by permission extensions to decide what to confirm | `types.d.ts:417`-`:419` |
| Stock settings activate only `read`, `bash`, `edit`, `write` | `dist/core/settings-manager.js:35` |
| `deferred` tools stay callable from codemode scripts whether active or not | `dist/core/agent-session.js:1214`-`:1232` |
| codemode's `searchTools`/`describeTool`/`ALL_TOOLS` search every callable tool, deferred included | `dist/extensions/codemode/execute.js:589`-`:660` |
| `codemode` excludes deferred tools from its description catalog only | `dist/extensions/codemode/tool.js:126` |
| `--tools <name>` still declares a `deferred` tool (non-MCP names are activatable; only `hidden` is excluded) | `dist/core/agent-session.js:1215`-`:1222`, `_applyToolLoadout` |
| An unknown `--tools` name is silently ignored, not an error | `getToolListError` validates only `+`/`-` mixing |
| `--no-skills` empties the skill path list | `dist/core/resource-loader.js:441`, `:647` |
| pi puts every skill's name, description, and path in the system prompt at startup | `docs/skills.md:39` |

## Decisions

| Question | Decision |
|---|---|
| Guidance layout | One `SKILL.md` + `references/` for captcha, media, and evidence detail |
| Always-on system-prompt text | None added by the extension; the skill's own description is the only always-on prose |
| Guardrails in the Pi path | Dropped; `agentSystemPrompt()` stays for SDK, MCP, and `src/agent.ts` |
| `guardrails` option | Kept, `@deprecated`, no behavior in the Pi path, and warns once when set |
| Tool descriptions | Ultra-aggressive: 342 chars across four tools |
| `browser_download` | Deleted from Pi only; MCP keeps its own |
| Downloads in Pi | `browser` passes `approvedDownloads: true` on every run; `BETTERWRIGHT_PI_DOWNLOAD_POLICY` defaults to `allow`; `deny` is the off switch |
| Guidance on downloads | `BASE_GUIDANCE` is rewritten for silent downloads instead of copied, so the skill never contradicts the code |
| Exposure | All four tools `deferred` |
| Discovery activation | None. The stock-settings dead case is accepted and documented (see Reachability) |
| Tool metadata | `annotations`, `executionMode: "sequential"`, `namespace: betterwright` |
| Annotations | `browser` `{ openWorldHint: true }`; `browser_visibility` `{ destructiveHint: true }`; `browser_evidence` none; `browser_login` `{ openWorldHint: true, destructiveHint: true }` |
| Skill location | New top-level `pi-skills/`; existing `skills/` untouched |
| Hosts without the skill | Skill-only; no inline fallback |
| Benchmark harness | Left unchanged; benchmarks no longer measure the shipped guidance |
| Release gates | `check-package.ts` and `check-build.ts` left unchanged; verify the skill by hand with a local `pi install` |

## Target state

| Now | After |
|---|---|
| 5 tools declared `direct` | 4 tools (3 when the vault is off), all `deferred`, none declared until reached |
| 9,763 chars prose/request | 342 chars of tool descriptions plus the skill's name/description/path line |
| `before_agent_start` appends 4,335 chars | handler deleted |
| `browser_download` prompts with `ctx.ui.confirm` | tool deleted; `browser` saves silently; `deny` refuses |
| `browser` cannot download | `browser` can download on every run |
| `deactivateBrowserTools` withdraws tools at budget end | deleted; the budget error is the only gate |
| no metadata fields | annotations + sequential + namespace |

## Reachability

Which paths reach a `deferred` BetterWright tool, verified in pi's source:

| Host state | Reached? | How |
|---|---|---|
| `defaultTools` includes `codemode` (this host) | yes | a codemode script calls `searchTools()`/`ALL_TOOLS`, then `tools.browser(...)` |
| `tool_search` activated | yes | `tool_search` finds and activates the tool |
| `--tools browser` or `defaultTools` naming the tool | yes | the tool is declared directly |
| Extension host calling `setActiveTools(["browser"])` | yes | same path |
| Stock settings, no codemode, no `tool_search`, no naming | **no** | nothing declares or searches it |

The last row is the accepted case: a fresh `pi install npm:betterwright` on
default settings gets four invisible tools. The skill's guidance is then
unreachable advice, and the extension costs nothing but also does nothing.

## Work items

### 1. Skill content

- `pi-skills/betterwright-browser/SKILL.md` — Agent Skills frontmatter (`name`,
  `description` ≤1024 naming `browser`, `browser_login`, `browser_evidence`,
  `browser_visibility` so routing works), then: how to reach the tools
  (codemode script, `tool_search`, or `--tools`), the operate loop, exactness and
  proof discipline, secrets, downloads, live view.
- `pi-skills/betterwright-browser/references/captcha.md` — challenge stages and
  tile picking, expanded from `src/prompt.ts:50`.
- `pi-skills/betterwright-browser/references/media.md` — `recording.*`, live
  view and handoff, `media.inspect`.
- `pi-skills/betterwright-browser/references/evidence.md` —
  `browser_evidence` initialize/prove/audit/list/get.
- Rewrite `src/prompt.ts` `BASE_GUIDANCE` for the four-tool set. Replace the
  "never enable downloads in an ordinary run" line, which the new code
  contradicts.

### 2. `package.json`

- `"pi": { "extensions": ["./dist/src/pi-extension.js"], "skills": ["./pi-skills"] }`
- Add `"pi-skills"` to `files`.
- `scripts/check-package.ts` and `scripts/check-build.ts` are deliberately not
  extended, so the tarball path list is verified by hand.

### 3. `src/pi-extension.ts`

- Delete `TOOL_DESCRIPTION` (`:95`); replace descriptions with:

  | Tool | Description | Chars |
  |---|---|---|
  | `browser` | Run async Playwright JS in one persistent, policy-guarded browser. Read the betterwright-browser skill before the first call. | 125 |
  | `browser_login` | Fill a stored credential without exposing the secret. See the betterwright-browser skill. | 89 |
  | `browser_evidence` | Record proof screenshots per named requirement and audit task readiness. | 72 |
  | `browser_visibility` | Set browser visibility: visible, headless, or offscreen. | 56 |

- Delete the `browser_download` registration (`:973`-`:1003`) and the
  `approvedDownloads` plumbing only it used; `executeBrowser` passes
  `approvedDownloads: true` for every run. It must pass the grant only while
  `instance.downloadPolicy !== "deny"`: the worker rejects a *granted* run
  outright under deny (`src/worker.ts:2453`-`:2455`), so an unconditional grant
  would make every browser call fail on a deny host instead of just blocking
  downloads.
- `resolvedBrowserOptions` (`:153`) must set `downloadPolicy` to `"allow"` when
  neither the env var nor `browserOptions.downloadPolicy` supplies one. Today it
  only forwards the env var, and `BetterWright` would otherwise default to
  `"ask"` (`src/client.ts:417`, `:540`).
- Each registration gains `exposure: "deferred"`, `annotations`,
  `executionMode: "sequential"`, `namespace: { name: "betterwright", description }`.
- Delete the `before_agent_start` handler (`:1004`) and the `agentSystemPrompt`
  import.
- Delete `deactivateBrowserTools` (`:652`) and the `setActiveTools` /
  `getActiveTools` calls: nothing is declared, so there is nothing to withdraw.
  Budget exhaustion keeps throwing.
- `options.guardrails` still has no behavior. When it is set, emit one warning
  through `ctx.ui.notify` (or a startup warning) instead of silently ignoring it.
- Keep `agent_end` (evidence nudge), `session_shutdown`, `/browser-visibility`.
- Remove `promptSnippet` / `promptGuidelines` from all registrations.

### 4. `src/prompt.ts`, `src/tool-guidance.ts`

`agentSystemPrompt()` stays; only the download sentence in `BASE_GUIDANCE`
changes, because it is now false for the Pi path. `src/prompt.ts` still serves
`src/agent.ts`, `src/mcp-server.ts:709`, and the SDK exports.

### 5. Types

- `types/pi-extension.d.ts`: add `exposure`, `annotations`, `executionMode`,
  `namespace`, `defaultActive` to the registered-tool shape; drop
  `browser_download` from the `createPiExtension` doc comment and from
  `requireEvidence`'s comment; mark `PiExtensionOptions.guardrails`
  `@deprecated`.

### 6. Tests

- `tests/node/pi-extension.test.ts`: the fake's `activeTools` (`:25`), the tool
  list (`:177`), the `before_agent_start` handler assertion (`:195`), the
  description substring assertions (`:186`-`:193`), the three prompt-part cases
  (`:229`-`:264`), and the `browser_download` approval cases (`:575`, `:594`).
  Add coverage for four tools with `deferred` exposure, the metadata fields,
  `browser` saving without `ctx.ui.confirm`, `deny` refusing, and budget
  exhaustion.
- `tests/node/pi-evidence-history.test.ts:43` calls
  `tools.get("browser_download").execute(...)`; it must use `browser`.
- `tests/node/browser.test.ts` `registerTool` fakes (`:3447`, `:4529`, `:4559`,
  `:5625`): adjust any that enumerate the five tools.
- `tests/types/package.test.ts` is on the no-read list; if `bun run test:types`
  fails there, report the failure instead of opening the file.

### 7. Docs

- `SETUP.md:163` (tool list, the "loads `browser` and `browser_download`
  directly" claim, and the "adds the operator guidance to the system prompt"
  claim), `:269`, `:273` (download policy), `:282`-`:288` (MCP contrast — Pi now
  matches MCP's autonomous `browser_download`, and Pi's `browser` now downloads
  too), `:328`, `:348`-`:354`.
- `docs/environment.md:167` — default becomes `allow`; the "non-interactive `ask`
  fails closed" sentence no longer describes the Pi path.
- `docs/skills.md` — new section distinguishing the Pi-facing Agent Skill in
  `pi-skills/` from the runtime packs in `skills/`.
- `README.md`, root `SKILL.md` — tool lists.
- `CHANGELOG.md` — Unreleased, breaking: `browser_download` removed from the Pi
  extension (MCP unaffected), prompt injection removed, `browser` downloads
  without asking, `guardrails` no longer applies.

### 8. Gates

`bun run lint`, `bun run typecheck`, `bun run test:types`, `bun run test:unit`,
`bun run check:build`, then a manual `pi -e ./dist/src/pi-extension.js` session
to confirm the skill is listed and a browser call can be reached.

## Implementation record

Landed on `feat/pi-guidance-skill` in four commits. What was verified and what
was not:

- **Verified.** `bun run lint`, `bun run typecheck`, `bun run test:types`,
  `bun run test:unit` (1341 pass, 24 skip, 0 fail under the pinned Bun 1.4.0),
  and `bun run check:build` all pass. pi's own loader reads
  `pi-skills/betterwright-browser` with zero diagnostics (description 502
  chars), and `npm pack --dry-run` lists all four skill files, since
  `check-package.ts` was deliberately left alone.
- **Verified in source, not in a live session.** `--tools <name>`
  declares a `deferred` tool, because `_isActivatable` returns true for
  non-MCP names and `_applyToolLoadout` excludes only `hidden`. No interactive
  Pi session was run.
- **Untested.** The `allow` default itself: the extension constructs its own
  `BetterWright`, which the test fakes replace, so the resolver's fallback has
  no injection point. `tests/node/pi-extension.test.ts` covers the grant under
  `ask` and its absence under `deny`, not the default.
- **Accepted consequence.** `benchmarks/online-mind2web/runner.ts` still passes
  `--no-skills` and `--tools browser,browser_download,browser_evidence`, so the
  benchmark runs without the skill and with one silently ignored tool name.

## Risks

- **Stock settings reach nothing.** `defaultTools` is `read`, `bash`, `edit`,
  `write` (`dist/core/settings-manager.js:35`), so a fresh install sees no
  BetterWright tool: no codemode to search with, no `tool_search`, nothing
  declared. Accepted. The alternative was `ensureDiscoveryActive()` modelled on
  `dist/extensions/mcp/index.js:392`-`:429`.
- **The "0 prose" target is unachievable.** pi advertises every skill's name,
  description, and path on every request (`docs/skills.md:39`). The skill
  description that names four tools for routing is the always-on pointer the
  target table says will not exist; it is just much smaller than 4,335 chars.
- **Silent downloads.** `browser` may save files on any run; only
  `BETTERWRIGHT_PI_DOWNLOAD_POLICY=deny` stops it. Provider and attached
  browsers are forced to `deny` by `hostTarget` (`src/client.ts:660`), so a
  download attempt there now surfaces the worker's error instead of being
  silently impossible.
- **Benchmarks stop measuring the shipped configuration.** The harness passes
  `--no-skills` (`benchmarks/online-mind2web/runner.ts:491`), so the skill never
  loads, and its `--tools` list still names `browser_download`, which becomes a
  silently ignored unknown name after this change. Comparisons with earlier
  results are no longer like-for-like.
- **The tarball is verified by hand.** `scripts/check-package.ts:95`-`:105` keeps
  an explicit required-path list and `check-build.ts:46` walks only
  `pkg.pi.extensions`, so a missing `pi-skills/` passes `release:check`.
- **`browser_login` is conditional.** `withLogin` is false when
  `browserOptions.vault === false` (`src/pi-extension.ts:465`); the skill must
  describe it as optional.
- **Rollback** is a revert of the branch; the 4,335-char prompt text remains in
  `src/prompt.ts` for the SDK and MCP paths.
