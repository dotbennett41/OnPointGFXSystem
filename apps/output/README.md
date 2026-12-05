# Output page

What OBS shows as a browser source (and a projector, or a preview frame). It draws what the
control app sends and nothing else: no buttons, no text of its own, no visible errors.

| File                | Does                                                                          |
| ------------------- | ----------------------------------------------------------------------------- |
| `src/main.ts`       | Reads the address parameters, loads the theme, connects, scales to the window |
| `src/output-app.ts` | Turns messages into graphics on the stage. Tested without a browser           |
| `src/page.css`      | A transparent page. The checkerboard is only for looking                      |

On a take it finds the template, checks the data against the template's schema, mounts it, puts it on
the stage and fits its text. Every check happens before the screen changes, so a bad message leaves
what was on air as it was, and the problem goes to the control app's log panel.

At exactly 1920 by 1080 (an OBS source) nothing is scaled. In any other window the stage is scaled
to fit, so a preview shows the whole frame.

Addresses and modes are in docs/running-the-graphics.md.
