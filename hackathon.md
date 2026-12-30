# Onion Sandbox Runs

| Field | Entry |
| --- | --- |
| Project | Onion Sandbox Runs |
| Event | Build Break · Week 3 |
| What it does | Give two isolated agents the same Python task and compare their files after both machines are deleted. |
| Live app | https://graceful-marlin-528.convex.site |
| Repo | https://github.com/wu-changxing/onion-sandbox-runs |
| Frontend | React, Vite and TypeScript served by Convex HTTP actions |
| Convex deployment | graceful-marlin-528 (production) |
| Components | React console, Convex backend and Python runner. No external Convex components. |
| Partner stack | Convex, Daytona |
| Convex features | Indexed tables, reactive queries, transactional mutations, scheduled functions, cron, Node actions, HTTP actions, File Storage and upload URLs |
| Auth | Shared public console. A secret authenticates runner events. Keep private data out of tasks and files. |
| AI models | ConnectOnion 1.9.8.post1 tries co/gemini-3.6-flash. Week 3 verification used LFM2.5 1.2B for generated Python and Qwen2.5 0.5B for the fixed audit and benchmark presets inside Daytona. |
| Started | 2026-12-28 |
| Last updated | 2026-12-31 |

## What changed since Week 2

Week 2 let an agent select among three fixed analyses. Free text now produces executable Python. You can follow the script, command, output and exit status, then inspect the source and report. Add a CSV to work on your own data. Race sends the same task and optional input to two fresh sandboxes. Compare SHA-256 digests by filename, including files produced on just one side.

## Partner evidence

- [convex/schema.ts](convex/schema.ts) and [convex/runs.ts](convex/runs.ts) define seven tables and schedule both race workers in one mutation. The scheduler also runs a watchdog and three cleanup checks per run. Optional fields preserve Week 2 history.
- [convex/runs.ts](convex/runs.ts) issues upload URLs and validates storage metadata. [convex/crons.ts](convex/crons.ts) schedules a paginated sweep of unclaimed blobs. Replay retains the original input.
- [convex/worker.ts](convex/worker.ts) uses the Daytona SDK to provision labeled sandboxes, stage the CSV and [runner.py](runner.py), install dependencies, execute the controller, retrieve outputs and verify deletion. It hashes the actual bytes before recording each Convex Storage reference.
- [convex/http.ts](convex/http.ts) authenticates events and serves the console. [src/main.tsx](src/main.tsx) subscribes to the race pair, both timelines, receipts and downloadable files. [verify.mjs](verify.mjs) independently downloads each artifact, recomputes its hash and checks Daytona for a not-found response.

## Week 3 log

**2026-12-31** — Deployed to the existing production URL. OpenOnion reported exhausted Gemini capacity and restricted alternative models to paid accounts. The fallback code model runs inside each Daytona machine. Initial tests exposed a package mount permission issue and unsuccessful CSV and chart exports. Moved dependencies to a read-only mount, changed repair prompts and simplified the dice prompt.

**2026-12-31** — Verified the following public production runs. Each exited with code 0. Downloads matched their recorded sizes and SHA-256 hashes. Daytona independently returned not found for each sandbox. Browser checks covered a CSV upload, a two-sandbox race, downloads, receipt expansion and a Week 2 permalink in Chromium at 1440×900 and 390px wide.

The CSV grouped East (120) and West (90). The generated dice script measured a 3.4999 mean over 10,000 rolls. The [benchmark race](https://graceful-marlin-528.convex.site/?run=jd73vsa5qf9c5tkc6xa4kwxykn8n3cax) produced identical benchmark.py files and different timing JSON and reports. Both runs chose sum(range(10000)) as fastest, at 138.77 and 164.52 µs per call.

| Task | Convex run | Daytona sandbox | Seconds | Steps | Files (bytes) |
| --- | --- | --- | ---: | ---: | --- |
| Code audit | [jd7b789xa4nt5wdhkxqw25kkgn8n3cbp](https://graceful-marlin-528.convex.site/?run=jd7b789xa4nt5wdhkxqw25kkgn8n3cbp) | 8b9f4d2e-943e-405f-8a71-aa30b5511dc3 | 43.041 | 18 | audit.txt 164, audit_code.py 575, report.md 397 |
| Custom squares | [jd7bfk6wdry64panj7fxshn9ms8n3z9k](https://graceful-marlin-528.convex.site/?run=jd7bfk6wdry64panj7fxshn9ms8n3z9k) | d2da1323-49e3-4b0d-8ca3-f381f6e6f94b | 62.151 | 16 | analysis.py 280, chart.png 18,129, report.md 130, squares.csv 72 |
| CSV totals | [jd76f9m7n75wnnbgzcsvws7qv58n3egr](https://graceful-marlin-528.convex.site/?run=jd76f9m7n75wnnbgzcsvws7qv58n3egr) | a9974a0a-3a17-4850-9eea-f8e0feb5d1b4 | 64.288 | 23 | analysis.py 160, report.md 350, totals.csv 32 |
| Generated dice | [jd7c04rk53x7yc8e0hg1gdbtsn8n2gf3](https://graceful-marlin-528.convex.site/?run=jd7c04rk53x7yc8e0hg1gdbtsn8n2gf3) | 4e646e41-0571-456f-8e41-400219c614ef | 80.371 | 20 | analysis.py 306, chart.png 13,092, report.md 194 |
| Race A | [jd73vsa5qf9c5tkc6xa4kwxykn8n3cax](https://graceful-marlin-528.convex.site/?run=jd73vsa5qf9c5tkc6xa4kwxykn8n3cax) | d3dadf2d-7083-453c-bc32-3acd0256cc4b | 45.718 | 20 | benchmark.json 112, benchmark.py 320, report.md 405 |
| Race B | [jd76dh9zvxrfaahha30e3647398n3dnk](https://graceful-marlin-528.convex.site/?run=jd76dh9zvxrfaahha30e3647398n3dnk) | 2728ace4-22bc-47b0-9055-beedf0efbb4a | 44.799 | 20 | benchmark.json 112, benchmark.py 320, report.md 405 |

[All verified SHA-256 receipts](docs/receipts.json) · [Live screenshot](docs/week3.png)

## Week 2 archive


- **2026-12-28** — Initialized the repository on parrot and deployed the tables, actions and console. The first callback attempt failed with an underscore header. Switched to a hyphenated header and verified rejection of unauthenticated requests.
- **2026-12-28** — Managed Gemini returned 503 and direct Gemini reported a monthly cap. Added a local Qwen adapter. Limited CPU threads after a timeout and constrained report conclusions to calculated facts after an inaccurate trend description.
- **2026-12-28** — Ran all three presets against production. Each row below has 15 events, including an analysis call, command, stdout, exit code 0, report tool call, answer and storage record. Each download returned HTTP 200 with the indicated byte count. Daytona returned not found for all three IDs.

| Task | Convex run | Daytona sandbox | Files (bytes) |
| --- | --- | --- | --- |
| Code audit | jd74pvrjc8zm0ys29btvd0434d8mzsmc | 0d731f8f-c9f4-46f8-ae9c-3892aa51867a | audit.txt 164, report.md 391 |
| Python benchmark | jd79bgva7n9q8fxgkhqvxs7eh98mypy4 | ba20f391-76e1-4df3-bfd9-91e797e5aae6 | benchmark.json 111, report.md 398 |
| Sales analysis (replay) | jd78cdq61tsnt8bxhe35dcnqt58mz01a | 0843a756-feda-4178-8f37-1429361d0eef | chart.png 29,966, report.md 378, sales.csv 9,342 |

**2026-12-28** — Headless Chromium at 1440×900 followed the live sales replay to completion. Expanded all 15 events, downloaded chart.png and opened /console directly with zero console errors or failed requests. [Screenshot](docs/console.png).
