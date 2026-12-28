# Onion Sandbox Runs

| Field | Entry |
| --- | --- |
| Project | Onion Sandbox Runs |
| Event | Build Break · Week 2 |
| What it does | Run a Python agent in a fresh sandbox, follow its tools live, then download its work after deletion. |
| Live app | https://graceful-marlin-528.convex.site |
| Repo | https://github.com/wu-changxing/onion-sandbox-runs |
| Frontend | React, Vite, TypeScript, hosted by a Convex HTTP router |
| Convex deployment | graceful-marlin-528 (production) |
| Components | React console, Convex backend, Python runner. No external Convex components. |
| Partner stack | Convex, Daytona |
| Convex features | Indexed tables, reactive queries, public and internal mutations, scheduled functions, Node actions, HTTP actions, File Storage |
| Auth | Public shared runs. Runner callbacks require a server-side secret in X-Callback-Secret. |
| AI models | ConnectOnion 1.9.8.post1 tries co/gemini-3.6-flash. Verified runs used Qwen2.5-0.5B-Instruct Q4_K_M inside Daytona. |
| Started | 2026-12-28 |
| Last updated | 2026-12-28 |

## Partner evidence

- [convex/schema.ts](convex/schema.ts) and [convex/runs.ts](convex/runs.ts) define three tables, subscribe by run and creation order, and schedule the worker, timeout and stale sandbox cleanup. Replays preserve the source ID.
- [convex/worker.ts](convex/worker.ts) uses `@daytonaio/sdk` to provision a sandbox, upload the runner, install dependencies, execute the agent and download files. It stores each blob in Convex and verifies removal with a second Daytona lookup.
- [runner.py](runner.py) calls ConnectOnion’s `Agent.input` with Python analysis and file tools. The local fallback uses grammar-constrained model inference to select the analysis and prioritize a measured finding. The tools supply the report facts.
- [convex/http.ts](convex/http.ts) ingests authenticated POSTs at `/api/run-event` and serves bundled assets built by [bundle.mjs](bundle.mjs). [src/main.tsx](src/main.tsx) subscribes to the four reactive queries.
- [verify.mjs](verify.mjs) independently checks a completed run, file downloads and Daytona removal.

## Log

- **2026-12-28** — Initialized the repository on parrot and deployed the tables, actions and console. The first callback attempt failed with an underscore header. Switched to a hyphenated header and verified rejection of unauthenticated requests.
- **2026-12-28** — Managed Gemini returned 503 and direct Gemini reported a monthly cap. Added a local Qwen adapter. Limited CPU threads after a timeout and constrained report conclusions to calculated facts after an inaccurate trend description.
- **2026-12-28** — Ran all three presets against production. Each row below has 15 events, including an analysis call, command, stdout, exit code 0, report tool call, answer and storage record. Each download returned HTTP 200 with the indicated byte count. Daytona returned not found for all three IDs.

| Task | Convex run | Daytona sandbox | Files (bytes) |
| --- | --- | --- | --- |
| Code audit | jd74pvrjc8zm0ys29btvd0434d8mzsmc | 0d731f8f-c9f4-46f8-ae9c-3892aa51867a | audit.txt 164, report.md 391 |
| Python benchmark | jd79bgva7n9q8fxgkhqvxs7eh98mypy4 | ba20f391-76e1-4df3-bfd9-91e797e5aae6 | benchmark.json 111, report.md 398 |
| Sales analysis (replay) | jd78cdq61tsnt8bxhe35dcnqt58mz01a | 0843a756-feda-4178-8f37-1429361d0eef | chart.png 29,966, report.md 378, sales.csv 9,342 |

**2026-12-28** — Headless Chromium at 1440×900 followed the live sales replay to completion. Expanded all 15 events, downloaded chart.png and opened /console directly with zero console errors or failed requests. [Screenshot](docs/console.png).
