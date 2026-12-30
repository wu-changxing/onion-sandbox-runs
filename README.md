# Onion Sandbox Runs

[Live console](https://graceful-marlin-528.convex.site) · [Build Break Week 3](hackathon.md) · [Verified receipts](docs/receipts.json)

Give a ConnectOnion agent a Python task, attach a public CSV or race two fresh Daytona sandboxes. Watch the code and command results arrive in Convex. After the machines disappear, compare the files byte for byte.

![Production console with a completed Week 3 run](docs/week3.png)

## Try it

1. Choose **Dice simulation** or write a short, specific task. For example, “Calculate the first 12 squares and save squares.csv with columns n and square.”
2. Optionally attach a UTF-8 CSV with a header, up to 1 MiB. Ask for an operation on its columns. The runner supplies the headers and exposes the file as `input.csv`.
3. Choose **Run task** or **Race**. The latter reserves both slots and schedules independent workers against the same input. Expand **Sandbox setup** to see provisioning and provider events.
4. Download the generated Python, data, chart or report. Expand **SHA-256** in each receipt. Identical hashes mean identical bytes. Different hashes can reflect formatting or timing alone. Check the results yourself before relying on an analysis.
5. Copy the run URL or replay it with the same data. Sales analysis, Python benchmark and code audit retain their fixed analysis tools. The dice prompt, free text and all CSV jobs use generated Python.

**Shared public demo.** Anyone can inspect, cancel or replay tasks. Treat all prompts, uploads and artifacts as public. Never include credentials or private data. Generated files are untrusted. Review source before running it elsewhere. The console limits all visitors together to two active runs, 24 starts and 40 upload URLs per rolling hour. A race consumes two starts.

## Architecture

- [Convex mutations and queries](convex/runs.ts) claim fresh uploads, validate size and type, admit runs transactionally and schedule the worker, four-minute watchdog and three deletion retries. [The hourly sweep](convex/crons.ts) removes unclaimed blobs older than one hour. Claimed inputs stay available for replay. This deployment dedicates File Storage to run inputs and artifacts.
- [The Node action](convex/worker.ts) provisions a labeled Daytona Python sandbox, stages the CSV and runner, installs dependencies and runs the controller. It hashes the downloads, stores them in Convex and verifies deletion with a second Daytona lookup. Cancellation schedules cleanup too.
- [The controller](runner.py) tries managed `co/gemini-3.6-flash` via ConnectOnion. During verification OpenOnion returned a capacity error. A checksum-verified LFM2.5 1.2B fallback generated Python inside Daytona. Its ConnectOnion adapter sequences planning, writing, execution, error feedback, output inspection and a report assembled from measured results. Only the three fixed presets can fall back to Qwen2.5 0.5B. Small models can make mistakes or fail to repair a script.
- Generated code runs in Bubblewrap inside Daytona as an unprivileged user with a cleared environment, isolated network, no procfs, read-only runtime mounts and a writable work directory. Each Python invocation has a 24-second timeout, process, memory and file limits. The controller sends bounded events (up to 4,000 characters per event) to [the authenticated HTTP action](convex/http.ts). The same router serves [the React client](src/main.tsx).
- The runner and worker allow at most eight plain filenames with extensions `.md`, `.txt`, `.csv`, `.json`, `.png` and `.py`, each up to 5 MiB. Source is served as plain text. The input is excluded. Historical Week 2 runs have no stored hashes.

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

To verify an existing completed run, export `CONVEX_URL` and the Daytona key for the same account, then run `node verify.mjs RUN_ID [MORE_RUN_IDS...]`. It checks tool events, downloads every artifact, compares sizes and SHA-256 digests and asks Daytona for the deleted sandbox. See [hackathon.md](hackathon.md) for live run IDs.
