# Onion Sandbox Runs

[Open the live console](https://graceful-marlin-528.convex.site) · [Build Break notes](hackathon.md)

Watch a ConnectOnion agent work in a disposable Daytona sandbox. The console keeps the timeline and files after the machine is gone. Choose a preset to launch it immediately, or describe a variation in the custom task field. Expand **Sandbox setup** for provisioning and installation details.

| Preset | Python work | Files in Convex Storage |
| --- | --- | --- |
| Sales analysis | Aggregate 1,200 synthetic orders with pandas and plot monthly revenue | sales.csv, chart.png, report.md |
| Python benchmark | Measure three ways to sum integers with timeit | benchmark.json, report.md |
| Code audit | Inspect a sample Python module with ast | audit.txt, report.md |

![Completed sales analysis with sandbox deletion and saved files](docs/console.png)

## How it works

1. A Convex mutation creates a run and schedules execution, a four-minute watchdog and three cleanup checks. Replay copies the task into a new run.
2. A Node action provisions a Daytona Python sandbox, uploads [runner.py](runner.py) and installs ConnectOnion. Only the runner receives the model and callback credentials.
3. The runner calls `Agent.input`. It tries managed Gemini first. If the provider is unavailable, a ConnectOnion LLM adapter loads a checksum-verified Qwen2.5 0.5B Instruct GGUF inside Daytona. Constrained decoding selects one analysis tool. The adapter sequences planning, execution and report writing, and Qwen picks a relevant conclusion from computed facts.
4. The runner posts events to the authenticated HTTP action. React subscribes to indexed queries for history, current status, events and downloadable files.
5. The worker downloads allowlisted outputs, persists them as Convex blobs and requests deletion in a finally block. The console shows **Deleted** only after a Daytona lookup returns not found. Cancellation also schedules cleanup. Daytona auto-stop and auto-delete provide a final safeguard.

This is a shared public demo. Anyone can inspect, cancel or replay runs. Keep sensitive data out of prompts. Two runs may execute at once, with up to twelve starts per rolling hour across all users. Custom tasks use the same bounded tools as the presets. Model output never becomes executable Python or shell input. Check generated conclusions against the measurements.

## Develop and deploy

Use Node 22.20+ and npm. Configure your own Convex production deployment and export its `CONVEX_DEPLOY_KEY`, `CONVEX_URL` and `CONVEX_SITE_URL` in the shell. Set `VITE_CONVEX_URL` to your public cloud URL when building a fork. The default targets the live demo. Keep all private values out of Vite variables.

Install dependencies with `npm ci`. In a shell with the Daytona and OpenOnion keys exported and tracing disabled, configure the backend once.

```sh
printf '%s' "$DAYTONA_API_KEY" | npx convex env set DAYTONA_API_KEY
printf '%s' "$OPENONION_API_KEY" | npx convex env set OPENONION_API_KEY
openssl rand -hex 32 | tr -d '\n' | npx convex env set CALLBACK_SECRET
npm run build
npx convex deploy -y
```

`npm run dev` starts Vite against the configured deployment. `npm run build` type-checks the app and backend, builds Vite assets and embeds them and the runner into ignored TypeScript modules. Rebuild before each deploy. The Convex HTTP router serves the SPA and its hashed assets on the deployment's site domain.

To verify an existing completed run, export `CONVEX_URL` and the Daytona key for the same account, then run `node verify.mjs RUN_ID`. It checks tool events, downloads every artifact, compares byte counts and asks Daytona for the deleted sandbox. See [hackathon.md](hackathon.md) for live run IDs.
