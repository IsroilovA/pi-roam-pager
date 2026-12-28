# Working on Pager

Build it the way Pi's own plugins are built: when unsure, see how a built-in one does the same thing.

## Rules

- **Fix the cause**, not the place where it showed, preferably by removing code.
- **KISS.** Don't overengineer, least of all for cases that almost never happen.
- **No text that adds nothing.** A title gets a description only where someone would otherwise choose wrongly.
- **Look at a changed screen** at desktop and phone width before you call it done.
- **`spec/` is a contract with others:** other apps go by it. Change it there first, and its cases with it. It names no app.
- **Give commands a timeout** that fits them, so nothing hangs forever.

## Considered

Left out for a reason; don't add them unasked.

- Quiet hours, sounds: devices have their own.
- Minimum run time: an open session already stays quiet.
- Rate limits: not needed so far.
- Switches per project or session: they applied to everyone there. The bell is for one task, the rest is each person's.
- Telling people what a schedule or another agent finished: too much. The agent tells them when it matters.
- Sessions past the 50 last active: that many working at once doesn't happen.
- Recovering taps iOS loses: guesswork, and Pi opens anyway.

## Not tested yet

Real phones, Safari, Firefox and Edge. Above all an iPhone with Pi in an app's frame: whether the press in the frame lets
the page around it ask. Don't write that one works because the tests pass.
