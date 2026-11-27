# Recording, artifacts, and media

## Recording

```js
await recording.start({ name: "demo.mp4", fps: 60, maxDurationMs: 30_000 });
await recording.status();
await recording.stop();
await recording.restart({ name: "take-2.mp4" });
```

`screenshot()` writes an image artifact; `recording.*` writes a video artifact.
Only one recording runs per session. The default container is MP4; a `.webm`
name selects VP8/WebM. `recording.restart()` finishes the previous take before
starting another. Capture stays attached to the tab where it started, including
its later navigation. Closing the tab, closing the session, or shutting down
finishes the recording first. A failed encoder returns a failed status and
removes the incomplete file. Output FPS does not prove capture cadence — check
`recording.status()`.

## Artifacts

`screenshot(options)` options: `kind` (`proof`, `question`, `debug`, `captcha`;
default `debug`), `name`, `annotate`, `fullPage`, `type` (`png`/`jpeg`),
`quality`. It returns `{kind, path, media}`, where `media` is
`MEDIA:<absolute path>` so a host can render the file.

- `kind: "proof"` — the visible end state of a task. Capture one before claiming
  success.
- `kind: "question"` — the state behind a question you are asking the user; the
  session keeps pages open longer while it is outstanding.
- `kind: "debug"` — a look at the current state; no special handling.
- `kind: "captcha"` — a captured challenge image.

`{annotate:true}` draws a labelled box over every interactive element, including
child frames, and the refs in the image are current — use it to confirm what a
ref points at before a consequential click.

`artifactPath(name)` returns a writable path inside the session's artifact
directory (for a `page.pdf({path})`, for example). Writes are confined to it. The
directory has a per-session quota (100 MB by default); the oldest artifacts are
evicted first, with a warning in the result.

Downloads land in the same artifact directory. Never hand a non-image artifact
(a download, spilled output) to a host as an image.

## Media

`media.inspect()` reports every `<video>` and `<audio>` element on the page and
its frames: `kind`, `title`, `source`, `paused`, `ended`, `currentTime`,
`duration`, `readyState`, `visible`, plus each frame's `documentTitle` and
visible headings. Use it to match what is actually playing against the requested
item before claiming playback.

## Live view

The snippet sandbox cannot start live view. `betterwright view` attaches to the
running session daemon and holds a viewer on the same tabs; the interactive
console has `--live-view` and `/live`. Anyone the operator invites can watch,
chat, or take control, and hand it back with Done. While a view is open, passive
watching does not pause the agent; a takeover does.
