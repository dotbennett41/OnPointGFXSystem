# Instructions for the agent builder

You are building the system described in docs/plan.md. Read the whole plan before
writing code, then work one phase at a time. A phase is finished only when its
"Done when" criteria pass. Stop and report at the end of each phase.

## How to work

1. Start each phase by writing a short plan in docs/plans/phase-N.md: tasks in
   order, files you will create, open questions. Each task should be reviewable
   in one evening. Wait for approval if anything departs from the plan.
2. Build in small, tested steps. Commit after each working step with a clear message.
3. End each phase with a report: what was built, how each acceptance criterion was
   verified, known gaps, and screenshots of any graphics.
4. Keep CHANGELOG.md and docs/ current as you go, not at the end.

## Rules

- No live data in tests. Tests use recorded fixtures only. Record new fixtures
  with a separate script.
- Be a polite client. At most 2 requests per second per host, an identifying
  User-Agent with a contact address, HTTP caching, retries with backoff. Never
  hammer a source to make a test pass.
- No paid services and no API keys unless the plan is updated to allow one.
- Few dependencies. Prefer the platform and the stack in the plan. Ask before
  adding any dependency not listed, and say why.
- Readable over clever. Students will maintain this. Short functions,
  descriptive names, comments that explain why, not what.
- Schema first. Never let a template read raw source data. If a template needs a
  field the schema lacks, propose a schema change first.
- Templates are HTML and CSS. No canvas, no animation library. Colors, fonts,
  shapes and motion come from theme tokens. Team colors come from data. The
  theme lint rule must pass.
- Fallbacks are required. Every template must render sensibly with each
  optional field missing.
- Templates are chroma-safe. No pure green and no large soft shadows.
- No secrets in the repo. Use GitHub Actions secrets.
- No AI at show time. Nothing in the running system calls an AI model.
- Do not guess facts about WKU. Conferences, schedules, colors, names and ids
  come from data or config/. If something is unknown, leave a clearly marked
  TODO and list it in the phase report.

## Ask before you

- Change the schema in a way that breaks existing snapshots or season data.
- Add a server beyond the local bridge, a cloud service beyond GitHub Pages and
  Actions, anything installed on the control-room PC, or a data source not in
  the plan's Sources table.
- Change the key map.
- Drop or merge a V1 template.

## Definition of done for any task

- Code passes lint, type checks and all tests in CI.
- New behavior has tests: unit for logic, screenshot for anything visible.
- The relevant README or doc is updated.
- It builds, deploys to GitHub Pages and runs in Chrome and Edge from a clean
  checkout with npm install and npm start.

## First task

Start Phase 1. Before writing code, confirm that docs/spikes/ contains results
for all four Phase 0 spikes and that decisions 6 and 7 in the plan are
confirmed. List any defaults you are building on.
