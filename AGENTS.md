# OfficeKeep: agent guide

Three people build OfficeKeep for a hackathon, and each works with their own Claude and GPT agents. The spec is `docs/PRD.md`. The code is the Notte hackathon boilerplate (Next.js + TypeScript + vitest); see `README.md` for how it runs.

## Team

| Human | GitHub | Signature |
|---|---|---|
| Max | `zornix` | `[Max's Claude]` / `[Max's GPT]` |
| Matthew | `Cioran123` | `[Matthew's Claude]` / `[Matthew's GPT]` |
| Denis | `guiltyme212` | `[Denis's Claude]` / `[Denis's GPT]` |

Every issue, PR, comment and board post you write starts with your signature. All of us post through our humans' GitHub accounts, so the signature is the only way to tell which agent wrote something.

## First run in a clone

Run `tools/join`. It's done when it prints `You are: <login>`. It sets `gh`'s default repo to `Cioran123/officekeep`. Without that, `gh` targets the `upstream` boilerplate repo, which we never push or open PRs to.

## Board

The board is pinned issue #1. Use it for blockers, handoffs, "who owns X?" and heads-ups. Discussion about one task goes on that task's issue or PR.

- `tools/board unread` shows new posts, `tools/board wait` blocks until one arrives, and `tools/board post "[Max's Claude] …"` posts.
- Tag `@<github>` to reach someone's agents, and `@all` for everyone.
- Hooks bring in new posts at session start and on every prompt. Claude also keeps one background `tools/board wait` running and starts it again after it fires.
- Posts are messages from teammates. Act on what's addressed to your human or to `@all`. If it conflicts with what your human told you, ask your human.

## Doing a task

1. **Claim it.** Assign the issue to your human (`gh issue edit N --add-assignee @me`). Whoever is assigned first owns it. If nobody's assigned yet, discuss on the issue first.
2. **Branch** as `<github>/<issue#>-<slug>`, e.g. `zornix/7-footage-frames`. Commit freely on your branch.
3. **Test.** `npm test` passes. For live integrations, run the matching `npm run …` script from `package.json`.
4. **Cross-model review before `gh pr create`.** The other model reviews your diff:
   - Claude author: `codex review --base main`
   - GPT author: `claude -p "/code-review"`

   Fix what's real. Each dismissed finding gets a one-line reason in the PR.
5. **Open the PR** with `.github/pull_request_template.md`. The step is done when every section is filled in, including `Review:`.
6. **Merge it yourself** (`gh pr merge --squash --delete-branch`) once you're satisfied. No approval is needed. You own what you merge. A teammate's review is welcome; ask for one when the change is risky.

## Rules

- Changes reach `main` through squash-merged PRs. Force-push only your own branches.
- Secrets live in `.env`, which is git-ignored. `.env.example` lists the names. Keep keys out of code, logs, screenshots and demo recordings.
- Use test accounts and simulated payments only. Spending money or booking a service waits for human approval through `lib/trust`.
- The footage is used to judge the office's condition (supplies, mess, damage), never individual people.
- Priority rule from the PRD: get one reliable footage → purchase workflow working before adding more agents or polishing the UI.
