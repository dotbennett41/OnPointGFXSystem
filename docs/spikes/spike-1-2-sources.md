# Spikes 1 and 2: source reachability and ESPN coverage

Run on 2026-12-05 from a cloud container, with a generic User-Agent, one request every 0.6 seconds, 22 probes plus follow-ups.

**Caveat.** This was a cloud container, not a GitHub Actions runner. Both are datacenter IPs, so results are a good sign, not proof. Rerun the throwaway workflow in `.github/workflows/spike-sources.yml` from the Actions page once the repo is under the program's organization.

## Reachability

| Source                                         | Result                            | Notes                                                                      |
| ---------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------- |
| ESPN site API (site.api.espn.com)              | Works                             | All seven sports answered 200 for team, schedule and scoreboard.           |
| ESPN core API (sports.core.api.espn.com)       | Works                             | One team endpoint tested.                                                  |
| ncaa-api public instance (ncaa-api.henrygd.me) | Works for basketball and football | Responses carry a 30 minute cache header. Self-host in the job as planned. |
| ncaa.com (www.ncaa.com)                        | Works                             | Standings page returned 200.                                               |
| conferenceusa.com home page                    | Works                             | Returned 200.                                                              |
| conferenceusa.com standings page               | **Blocked**                       | 403 with an Imperva Incapsula bot challenge.                               |
| wkusports.com                                  | **Blocked**                       | 403 with an Imperva Incapsula bot challenge, home page and roster page.    |
| stats.ncaa.org                                 | **Blocked**                       | 403 Access Denied from Akamai.                                             |

## ESPN coverage for WKU

Team ids are different per sport. Id 98 is WKU in men's and women's basketball, football and volleyball, but it is a different school in baseball, softball and women's soccer. The crosswalk in `config/teams.json` must be keyed by team and sport.

| Sport              | League path                          | WKU team id | Team | Schedule    | Roster      | ESPN headshots |
| ------------------ | ------------------------------------ | ----------- | ---- | ----------- | ----------- | -------------- |
| Men's basketball   | basketball/mens-college-basketball   | 98          | Yes  | 32 games    | 14 players  | 14 of 14       |
| Women's basketball | basketball/womens-college-basketball | 98          | Yes  | Not checked | 14 players  | 14 of 14       |
| Football           | football/college-football            | 98          | Yes  | 12 games    | 103 players | 98 of 103      |
| Baseball           | baseball/college-baseball            | 84          | Yes  | 58 games    | 100 players | 0              |
| Softball           | baseball/college-softball            | 496         | Yes  | 53 games    | 54 players  | 0              |
| Volleyball         | volleyball/womens-college-volleyball | 98          | Yes  | 32 games    | Empty       | 0              |
| Women's soccer     | soccer/usa.ncaa.w.1                  | 20324       | Yes  | 21 games    | Empty       | 0              |

Team records, 14 logos and colors came back for every sport.

## NCAA standings through ncaa-api

| Sport                                          | Result                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Men's basketball, Division I                   | 200, 32 conferences, Conference USA present                                                  |
| Women's basketball, Division I                 | 200, 32 conferences, Conference USA present                                                  |
| Football, FBS                                  | 200, 11 conferences, Conference USA present                                                  |
| Baseball, softball, volleyball, women's soccer | 500. Unknown whether that is out of season, a wrong path, or no standings. Retest in season. |

## What this changes in the plan

1. **Basketball and football are fully served by ESPN plus ncaa-api.** Phase 1 and Phase 2 for those sports can proceed as planned.
2. **The WKU Athletics adapter cannot be a plain HTTP scrape.** wkusports.com blocks datacenter requests. Options, in order: the other Sidearm path the site exposes, a headless browser in the job, the student lead running the season setup job from a campus or home connection and committing the output, official files from Athletics, or manual CSV. Season setup already runs rarely and by hand, so running it locally is a workable fallback.
3. **Baseball, softball, volleyball and soccer have no ESPN headshots, and volleyball and soccer have no ESPN rosters.** Their headshots and rosters depend on the WKU Athletics path in item 2.
4. **stats.ncaa.org is blocked.** It is only needed for V1 baseball stats. Defer that adapter and treat baseball stats as V1.5 unless item 2's fallback also works for it.
5. **Conference USA standings from the conference site are blocked.** NCAA standings through ncaa-api already include Conference USA for the sports tested, so the conference adapter becomes optional.

## Not yet done

- Spike 3 (output path with OBS) and spike 4 (control-room browser policy) need hardware.
- Women's basketball schedule, ncaa-api stat leaders, and ncaa-api standings in season for the four spring and fall sports.
- Decisions 6 (AI policy) and 7 (graphics PC) are still unconfirmed.
