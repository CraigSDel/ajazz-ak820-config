---
name: feature
description: Builds one feature on the current branch with a planner, a developer and one review by a checker, and commits it locally.
argument-hint: <what you want>
disable-model-invocation: true
---

# Build a feature

The request:

<request>
$ARGUMENTS
</request>

You coordinate the project subagents `planner`, `developer` and `checker`; this command is the user's request to use them. Do not explore the code, repeat their work or soften what they report. Run them one at a time, on the branch that is checked out, without worktrees. Tell the user in one line when each starts and what it concluded.

## 1. Start

- If the request is empty, ask what to build and stop.
- If this conversation already holds other work, every step would pay for it again. Suggest `/clear` and then `/feature` with the full request, and stop, unless the user already chose to go on here.
- If `git status --porcelain` prints anything, list the files, ask the user to commit them, and stop. Never stash, discard or commit them yourself.
- On `main` or a detached HEAD, ask which feature branch to use, and switch to it.
- Empty `.run/feature/`, creating it if needed.

## 2. Plan

Give `planner` the request, word for word. Show the user the goal, criteria, design and assumptions from `.run/feature/plan.md`. Then ask the open questions and for approval in one `AskUserQuestion`. If an answer changes the plan, continue the same planner with `SendMessage` to revise it, and ask again. Write no code before the user approves.

## 3. Build

Give `developer` the path of the plan. If it reports that the plan does not work or a check fails, agree with the user on what to do.

## 4. Review once

Give `checker` the path of the plan and the developer's summary. If it has findings, continue the same developer with `SendMessage` to fix them. Do not start a second review: if a fix changes the design, or the developer disputes a **serious** finding, the user decides.

## 5. Commit and report

Commit the changed files, by name, only if the checks pass and no serious finding is open. Otherwise stop without committing and say why. Never push, merge or open a pull request.

Report briefly:

- the commit
- each criterion with its test
- the cleanup
- the findings and what was done about them
- what a person must still try on the keyboard, from the plan
- every check that failed or was not run
