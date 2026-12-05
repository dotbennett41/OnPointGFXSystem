# Runbook: the data jobs

Two jobs keep the data fresh. Both write to the `data` branch, never to `main`, and both are safe to run again.

## One-time setup (a program owner does this once)

1. **Pages.** Settings > Pages > Source: GitHub Actions.
2. **Email.** Settings > Secrets and variables > Actions. Add these secrets from a program-owned mailbox:
   `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `MAIL_TO` (several addresses separated by commas).
   Optional secret `SMTP_PORT` (default 465, implicit TLS). Without these the jobs still run and only GitHub's own failed-run email is sent.
3. **Contact (optional).** Add the repository variable `CONTACT_EMAIL` if the program wants the data sources to see a contact address in the User-Agent. It is not set by default.

## Season setup (by hand, once per sport per season)

Run when the sport's roster posts.

1. Edit `config/scope.json`: season, and for the sport its home team ESPN id and conference group. ESPN team ids differ per sport (WKU is 98 in basketball but 84 in baseball), so each sport has its own entry. A new sport needs an entry and a pin in `config/teams.json` (for example `"wbb:98": "wku"`) so WKU keeps one id across sports.
2. Actions > Season setup > Run workflow. Pick the sport.
3. Read the run summary and `season/<season>-<sport>.report.json` on the data branch. Errors need a fix, warnings are worth a look.
4. To fix a name or abbreviation, add it to `config/teams.json` under `names`, then run again. To force a team id, add a pin (`"mbb:98": "wku"`).
5. To fix a team color, add it under `colors` by team id, then run again. Set only the slot that is wrong; the other keeps the feed's value. A color set here replaces the feed's on every run, so it stays fixed:

   ```json
   "colors": { "belmont": { "primary": "182142", "secondary": "ffd100" } }
   ```

   Use six hex digits, with or without `#`. A team id that is not in the season data is reported as a warning, so a typo does not pass silently.

Graphics draw each team in its own primary color, as the data has it, even when it is dark or matches the other team. The secondary is used only if a team has no primary, and a gray block only if it has neither. Only the text on the block adapts, so it always reads.

## The weekly pull (automatic, Friday 10:00 UTC)

One run pulls **every sport in season** into one snapshot. A sport is in season unless its entry in `config/scope.json` has `"inSeason": false`; flip that at the end of a sport's season and back at the start of the next. Season setup must have been run for each sport first. If any one sport cannot be pulled, nothing is published and the run reports which sport failed, so the app keeps showing the previous week for all of them.

The run writes `snapshots/<week>-<time>.json`, its report, `latest.json` and `last-run.json` to the data branch, then deploys Pages.

- **Off-season:** set the repository variable `WEEKLY_PAUSED` to `true`. Set it back to `false` (or delete it) to resume. Running the workflow by hand still works.
- **If ESPN fails:** `latest.json` is not touched, so the app keeps showing the previous week. `last-run.json` carries the reason and the app shows it in a banner. You get an email and GitHub marks the run failed.
- **If the data has errors** (for example a final game with no score): the snapshot is published so the producer can correct it in the app, and you get an email. Warnings do not send email.
- Snapshots are never edited after they are written.

## Running locally

```bash
npm ci
NODE_USE_ENV_PROXY=1 npm run season -- --sport mbb --data data   # NODE_USE_ENV_PROXY only behind a proxy
NODE_USE_ENV_PROXY=1 npm run weekly -- --data data            # every sport in season; add --sport wbb for one
```

`npm run record:espn` re-records the test fixtures from the live site. Review the diff before committing.
