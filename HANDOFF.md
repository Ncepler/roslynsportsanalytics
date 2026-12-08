# Handoff: Roslyn Film Analyzer

For the next person who looks after this site. The first half needs no coding. The second half is for whoever edits the code. Never put a password, key or recovery code in this file or in the code; the places to keep them are listed below.

## What it is

A private website for the Roslyn High School sports analytics club. A member picks a team and a game, uploads the game video, and an AI (Google Gemini) watches it and writes a log of what happened, one row per possession. A member checks and fixes the log, then saves it. The site keeps the saved logs, works out the tables and season trends from them, and shows them to the club. The video itself is never kept.

Live pages: a team picker, then for each team **Schedule**, **Analyze a game** and **Season trends**. Every team shows the current season (like "26/27"), and every page has breadcrumbs at the top. Admins also get an **Admin** page. **Data & privacy** (in the menu) explains in plain words what is stored.

## Who can do what

| Sign-in | Password | Can do |
|---|---|---|
| Member | The club password | See every team, analyze games, save and fix games. |
| Admin | A separate admin password | Everything a member can, plus the Admin page: Gemini credit and spend, teams, seasons, schedules, data download. |

There is also a private "owner test": on the **Practice demo page (`/test`), admins see "Run a real video through the AI"**, unlocked with the secret owner code (`ADMIN_BYPASS_CODE`). It runs the whole real process (upload, Gemini, review) on any video, skips the Roslyn-only check, saves nothing, counts toward no team or season, and spends real Gemini credits. It is the way to test with a video that isn't a real Roslyn game.

## Accounts and who should own them

Everything below should belong to a **club account** (a club-named email), with the people who help invited as members. Nothing important should live only in one student's personal account, because students graduate.

| Service | What it does | Where | Who should own it |
|---|---|---|---|
| Club email | Owns all the accounts below | (the club's email provider) | The advisor, with officers added as recovery contacts |
| Supabase | The database (teams, schedules, saved game logs) | supabase.com, club project | Club account; members invited. **Already set up this way.** |
| Vercel | Hosts the website; holds the secret settings | vercel.com | Club account (move it from a personal account when ready) |
| GitHub | Holds the code | github.com | Club account or organization (move it from a personal account when ready) |
| Google AI Studio | Gemini, the only AI the site uses: it watches video and writes the Season summary. Billing lives here. | aistudio.google.com | Club account for the key; see "Gemini billing" |
| Hudl | Where the school's game footage is. The app never touches Hudl. A coach or athletic director downloads games and shares the files. | hudl.com | The school |

**Where the club email's recovery and 2-step sign-in details are kept:** _(fill this in: for example "in the advisor's school password manager, and printed in the sealed envelope in room ___". Do not write the codes here.)_

## Secret settings (environment variables)

These are set in two places: your own computer (a file called `.env.local`, never shared or uploaded) and Vercel (Project → Settings → Environment Variables). After changing anything in Vercel you must redeploy (Deployments → the latest one → Redeploy), or nothing changes.

| Name | What it is | Where to get it |
|---|---|---|
| `SUPABASE_URL` | Address of the database | Supabase → Project Settings → API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | The database key the website uses. **Paste Supabase's "Secret" key here** (newer projects show only a Publishable and a Secret key; the Publishable one is not used and must not go here). Very powerful; never share it. | Supabase → Project Settings → API Keys → Secret |
| `CLUB_PASSWORD` | The member password | You choose it |
| `ADMIN_PASSWORD` | The admin password (must differ from the club password) | You choose it |
| `SESSION_SECRET` | Random text that makes sign-ins tamper-proof (32+ characters) | Any password generator, or `openssl rand -base64 32` |
| `GEMINI_API_KEY` | Lets the site use Gemini (video analysis, schedule screenshots and the Season summary). Google now issues only `AQ.` keys; paste the whole key with nothing cut off. | aistudio.google.com/apikey |
| `GEMINI_MODEL` | Leave EMPTY: every sport runs on Gemini 3.5 Flash-Lite by default (change it in `lib/sports/overrides.ts`). Optional. If set, this one model is used for EVERYTHING and overrides each sport's own default (basketball and lacrosse default to `gemini-3.8-flash`). Leave it unset to use the defaults. If it is wrong, the site names the models your key can use. | Google's model list |
| `GEMINI_TIER` | `free` or `paid`. `free` shows a banner "don't upload student footage". Switch to `paid` only once billing is set up. | You set it |
| `CRON_SECRET` | Random text (16+ characters) that lets Vercel's daily keep-alive call run. It reads one row each day so Supabase doesn't pause the project for inactivity. Without it the keep-alive refuses to run. Vercel adds it to the request by itself. | Any password generator, or `openssl rand -base64 32` |
| `ADMIN_BYPASS_CODE` | Secret code for the owner test. Leave empty to turn that feature off. | You choose it |
| `BLOB_READ_WRITE_TOKEN` (or `BLOB_STORE_ID` + `BLOB_WEBHOOK_PUBLIC_KEY`) | Added by Vercel when you connect a Blob store. Used only for the few minutes a video is handed to Gemini. | Vercel → Storage |

## Everyday tasks (no coding)

**Add a team.** Admin → Teams → pick gender, level and sport → Add team. A duplicate is refused. To retire a team, press Archive (data is kept; Restore brings it back).

**Add a season.** Admin → Seasons → label like `2026-27`, start and end dates → tick "Make current" → Add season. Exactly one season is current.

**Add a game to the schedule.** Admin → Schedule → choose the team and season → date, opponent, home or away, optional location → Add game. If the opponent is new, choose "Add a new opponent…". A game's date must fall inside its season.

**Add a whole schedule at once.** Admin → Schedule → "Add several games at once". Either type the games into the table, or choose "From screenshots": add up to 3 pictures of the schedule and press "Read the schedule". The AI copies the rows into the table; you check every row against the picture, fix anything marked, and press "Add N games". This only ever adds games: it can't change or delete games that are already there, and games already on the schedule are skipped. Game times aren't stored, and a neutral-site game is saved as "away" with the venue in the location.

**Set up a brand-new copy of the site.** Run every file in `supabase/migrations/` in number order in the Supabase SQL editor (`0001_init.sql`, `0002_save_game.sql`, `0003_seed_club_teams_and_schedule.sql` which adds the club's teams, the 2026-27 season and the Roslyn Boys Varsity Basketball schedule, `0004_game_analysis_lock.sql`, then `0005_lock_public_api.sql`, which locks the public API key out of every table). Then add the secret settings above.

**If something says "Gemini rejected…".** The message now quotes Google's own reason. A bad or incomplete key, a model name Google doesn't have, and a refused request each get their own message. Fix the setting it names in Vercel and redeploy.

**Analyze a game.** Team → Analyze a game → pick the game (or add one that isn't on the schedule) → upload the video → trim → check who is playing → Analyze → review → Save game. To fix a saved game later, open it from "Already analyzed" on the same page.

**Change a password.** In Vercel, edit `CLUB_PASSWORD` or `ADMIN_PASSWORD`, then redeploy. Everyone who signed in with the old password is signed out on their next click (each sign-in remembers which password made it). There is no password-free login. To sign out absolutely everyone, change `SESSION_SECRET`.

**Check the AI credit.** Admin (type `/admin`) → "Gemini credit and spend" shows credit left, total spent, this month, and one full game's estimated cost. Google's console is the real balance (the app can't read it), so after you add credit, type the balance Google shows into "Set the balance from Google". It needs migration `0008_usage_and_credit.sql` run once in Supabase. Spend is counted from each request's size and the published price, so it can be a few cents off.

**Download all the data.** Admin → Export all data → Download JSON. Do this before any big change, and a few times a year. Keep the file private.

**Where Gemini billing lives.** Billing is attached to the Google project that owns the API key (aistudio.google.com → Billing). It is prepaid credit: when it runs out, analysis stops with a "credits are used up" message. Today the credit is paid personally by the student who built the site, not by the club or school. Decide who pays before that student graduates, then move the key and billing to the club's Google account.

**Free Supabase projects can pause.** On the free plan, Supabase can pause a project after a period of no use (about a week at the time of writing; check their current terms). If the site says the database can't be reached, open the Supabase dashboard and press Restore on the project. The data is kept. Upgrading to a paid plan prevents pausing.

**Privacy.** The video is never kept. The database holds team names, schedules, and per-possession logs with jersey numbers only: no student names, faces, or appearance notes. Before real use, ask the district's data protection officer whether New York Education Law 2-d applies (the Data & privacy page says the app makes no compliance claim).

## For whoever edits the code

Next.js (App Router) + TypeScript + Tailwind, hosted on Vercel, database on Supabase. `CLAUDE.md` in the code folder is the full set of decisions and rules; read it first. Run it locally with `npm install` then `npm run dev`; check a change with `npx tsc --noEmit`, `npx eslint .` and `npm run build`.

**Database changes.** All SQL is in `supabase/migrations/`, numbered. To change the database, write a new numbered file (never edit an old one), then paste it into the Supabase SQL editor (club project → SQL Editor) and run it. They are: `0001_init.sql` (tables), `0002_save_game.sql` (the save function), `0003_seed_club_teams_and_schedule.sql` (the club's teams, season and one schedule; safe to run twice), `0004_game_analysis_lock.sql` (one person per game) and `0005_lock_public_api.sql` (takes all table access away from Supabase's public key, as a second lock behind row level security; safe to run twice). If you set up a new Supabase project, run them in order.

**Tests.** `npm test` runs the automated tests (`tests/`): the club's formulas against its sample sheet, the scoreboard check, cleaning up the AI's replies, the number check on AI text, sign-in cookies, the page and API gate, and what a save may contain. `npm run check` runs the type checker, the linter and the tests together. Run it before every push to `main`.

**Add a sport, or a level, to the team list.** Edit `lib/teams/options.ts` (add one line to `SPORTS`, or to `LEVELS` for something like JV2). The current levels are Varsity, JV and JV2 (junior high teams are not tracked). Every dropdown and check reads that file, and no database change is needed. The new sport gets teams and schedules; its Analyze tab says "Stats for this sport aren't set up yet" until it has stats.

**Give a sport stats.** Create `lib/sports/<sport>.ts` (copy `basketball.ts` or `lacrosse.ts`), register it in `lib/sports/index.ts`, and add the sport's value to `SPORTS_WITH_STATS` in `lib/teams/options.ts`. You will also need a prompt, derivations in `lib/derive/`, and sheet layouts in `lib/sheets/`.

**Add a stat to basketball or lacrosse.** Add one entry to that sport's config in `lib/sports/` (id, label, tier, what to tell the AI, which pass logs it, whether it is on by default). If it needs math, add the function in `lib/derive/` and, if it should appear in a sheet, in `lib/sheets/`. Totals and percentages are always calculated in code and never stored.

**Roles and passwords** are checked in `proxy.ts` (who may open which page) and again inside each API route (`lib/api.ts`). Roles live in the signed sign-in cookie (`lib/auth/session.ts`).

**Gemini.** All calls go through `lib/gemini/client.ts`, which uses the official `@google/genai` package pinned to API version `v1beta` (the newer default, `v1`, rejects what the site sends) and sends the key in the `x-goog-api-key` header. Never put the key in a web address or check it by prefix or length. Reading schedule pictures lives in `lib/schedule/` and `app/api/admin/schedule/`.

**Where things live.** `app/(app)/t/[slug]/` team pages · `app/(app)/admin/` and `app/api/admin/` admin · `app/api/games/save` and `.../[id]/log` saving and re-opening · `lib/db/` all database code (server only) · `lib/season/` Season math · `components/analyze/` the analysis screens · `components/nav/` the menu and tabs · `/test` is a simulation that never writes anything.

## Known gaps (as of the last session)

- **Database:** the site has connected to the real Supabase project (the team list loaded). Saving a game, Season trends and the schedule importer have not yet been used against it; they were tested against a stand-in, and the SQL was tested on a real Postgres engine. If a page shows a database message, it says what to fix (wrong address, wrong key, tables missing).
- **Gemini:** the video analysis, the schedule-picture reader and the Season summary have never completed a run against the real Gemini API. Three setup problems were found and fixed along the way (file addresses, API version `v1beta`, and clearer error messages), so the next real run is the real test.
- **Vercel Blob** (the temporary video hand-off) has not been proven with a large real video.
- **Passwords:** `CLUB_PASSWORD` and `ADMIN_PASSWORD` must both be set in Vercel. If one is empty, that login always fails. The old `ALLOW_TEST_LOGIN` and `TEST_LOGIN_ROLE` settings are no longer read; delete them from Vercel.
- One person per game is enforced by a 30-minute claim (migration 0004). Saving over an already analyzed game asks for confirmation.
- Stored data never expires automatically; an admin deletes games by hand.
- The Roslyn-only video check (the AI must see "Roslyn" on screen) has not been tried on real game footage and may wrongly reject some games.
- Lacrosse efficiency formulas, a few stat definitions, and the open questions in `CLAUDE.md` section 18 still need the club's answers.
