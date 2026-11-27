# Captchas and bot challenges

A challenge is resumable state. BetterWright records it in the result envelope's
`challenges` list (page, provider, URL, routing advice), repeats the advice in
`warnings`, and attaches a `captcha` image when it can capture one. Challenge
reporting survives a failed snippet, so the next step continues from the same
page and profile.

## The helpers

| Helper | Use |
|---|---|
| `captcha.inspect(bounds?)` | Capture the challenge image for you to look at. |
| `captcha.click(bounds)` | Click a checkbox-style widget. |
| `captcha.clickTiles(indexes)` | Apply numbered image-grid picks. |
| `captcha.drag(from, to, {steps})` | Drag a slider or puzzle handle. |
| `captcha.readText(bounds?)` | Crop a region so you can read its text. |
| `captcha.solve({tiles:[indexes]})` | Click those tiles, verify, then re-check the page. |

Click and drag use shaped pointer movement and return a post-action
accessibility snapshot. Always read the fresh result envelope before choosing the
next step.

## Stages

1. **Widget** — a checkbox or "verify you are human" button: `captcha.solve()`
   with no tiles, or `captcha.click(bounds)`.
2. **`processing` / spinner** — not solved yet. Wait for the next state instead
   of clicking again.
3. **Image grid** — open the numbered crop (`captcha.inspect()`), pick the
   matching tiles by index, then `captcha.solve({tiles:[indexes]})`. A
   replacement grid is the same stage: keep picking.
4. **Text or arithmetic** — `captcha.readText()`, then fill the answer with
   `human.type`.
5. **Slider or puzzle** — `captcha.drag(from, to, {steps})` and re-inspect.

## Limits

- If the same stage rejects an action, stop native attempts immediately.
- Continue through at most three distinct stages before handing off to a human,
  a host-provided research tool, or an alternate first-party source.
- Never repeat a failed action, rotate identities, or retry a submission,
  purchase, or message. Replay the original action only when it is idempotent or
  the state proves it did not already complete.
- When the challenge clears, verify the application state before claiming
  success.
