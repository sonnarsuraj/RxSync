# RxSync — Instructions for Claude

**Before doing anything else, read `brain.md` in full.** It's a condensed, kept-current
snapshot of the stack, architecture, conventions, and full file structure — built
specifically so you don't need to re-explore the repo (Glob/Grep/Explore-agent sweeps)
or re-read `SPECS.md`'s full history to get oriented. This is the project's primary
token-saving mechanism; treat it as load-bearing, not optional.

After any change that makes `brain.md` stale (new route/component/action/migration,
new gotcha, status change), update it in the same turn — small Edit, not a rewrite.
Decision-worthy changes (the *why*) also get one line in `SPECS.md`'s Decision Log;
routine edits don't.

Other root docs, in order of when to open them:
- `brain.md` — always, first. Current-state context.
- `BRAIN_HISTORY.md` — dated change log (the what/why per feature). Large: grep it, never read it whole.
- `AGENTS.md` — before touching any Next.js API (this Next.js major version has real
  breaking changes from what training data assumes).
- `SPECS.md` — only when you need the *rationale* behind a past decision, not for
  routine orientation.
- `AppPrompt` — original full product spec, source of truth for scope questions.
