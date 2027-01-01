# Coding instructions

A browser app that configures the wired AJAZZ AK820 Pro keyboard over WebHID: Preact, TypeScript and Vite, with no backend. Mistakes reach real keyboards through a reverse-engineered protocol, and nothing can read back or restore what was overwritten.

## Rules by file type

These load when you open a matching file. Read them yourself before you create one, and after compaction:

- All code, styles, scripts and configuration: `.claude/rules/code.md`
- TypeScript and `.mjs` scripts: `.claude/rules/typescript.md`
- Protocol, device, image and lighting code: `.claude/rules/device.md`
- Components, pages and styles: `.claude/rules/ui.md`

When rules conflict: correct behaviour, then the specification, then readability, then style.

The specification is `docs/features.md` for scope, and `docs/learnings/` and `docs/protocol-notes.md` for the protocol. Results recorded from the physical keyboard win over both.

## Never

- Never send anything to a real keyboard or automate a browser that is connected to one. Test with `MockDeviceController` or a fake `HIDDevice`.
- Never push to or merge into `main` yourself: every push deploys the public site.
- Never claim that lighting or the display works on hardware because tests pass. Name the steps of `docs/manual-test.md` that a person must do.

## Scope

- Deliver the feature or fix, and clean up only the code it touches: its duplicates, unclear names, and what it leaves unused.
- Cleanup must not change behaviour. If tests do not cover the code, add them first.
- Suggest anything larger as separate work.

## Less code

- Before adding code, look for code to delete or reuse, or a feature of the browser, Preact or a current dependency.
- Build only what is needed now: no speculative options, layers or extension points.
- Never save lines by dropping validation, error handling, tests or clear names.
- Docs and agent instructions describe what is true now. Never commit status reports, such as test counts or uncommitted work: Git and the checks show those. Name only files that exist.
- Remove what a change replaces or stops using, including tests, styles, fixtures and docs. Search the whole repo for the name first. Code that only tests use is unused.

## Correctness

- Never swallow an error silently. Handle it, or rethrow it with its cause. Where failure is acceptable, a comment says why.
- Validate what enters the app: chosen files, `localStorage`, and input reports from the device.
- Never put secrets in the code or in a `VITE_` variable: those are published in the bundle.
- The keyboard's clock gets the computer's local time. Pass the `Date` in as a parameter; do not read the time inside a packet builder.
- A multi-packet transfer is one transaction: it completes, or it fails visibly. Never report success before the last step.

## Finding code and handling output

- "Project structure" in `README.md` maps the folders. Then search with `rg`, and read only the line ranges you need.
- The docs can lag behind the code. Check behaviour in the code, and report a doc that you find is wrong.
- Never read `package-lock.json` or `src/__tests__/fixtures/wire-golden.json` whole: use `jq` or `rg`.
- Send long output to a file under `.run/` and read only the failures and totals.
- `npm` and `npx` may be blocked in the shell. Use `command npm`, or run tools directly: `node_modules/.bin/vitest run PATH`.
- Edit files in `src/` with Edit or Write: a hook formats those edits, but not changes made through the shell.

## Before you finish

1. Review your own diff against this file and the rules that apply. Look for repetition, unclear names, leftovers, unintended changes in behaviour, and tests or docs that no longer match.
2. Run `scripts/check.sh`: tests with coverage, lint, format, build, and a search for unused exports and CSS custom properties. Full logs are in `.run/checks/`.
3. Report every check that failed or was not run.
