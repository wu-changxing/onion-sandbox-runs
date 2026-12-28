"use node";
import { Daytona, DaytonaNotFoundError, type Sandbox } from "@daytonaio/sdk";
import { internalAction, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { runner } from "./python";
const args = { runId: v.id("runs") };
const db = internal.runs;
const client = () => new Daytona({ apiKey: process.env.DAYTONA_API_KEY! });
async function remove(ctx: ActionCtx, runId: Id<"runs">, id: string) {
  const daytona = client();
  try {
    const box = await daytona.get(id);
    await box.delete(25, true);
    await daytona.get(id);
  } catch (e) {
    if (e instanceof DaytonaNotFoundError)
      await ctx.runMutation(db.removed, { runId });
  }
}
export const cleanup = internalAction({
  args,
  handler: async (ctx, a) => {
    const run = await ctx.runQuery(api.runs.detail, a);
    if (run?.sandbox && !run.deleted) await remove(ctx, a.runId, run.sandbox);
  },
});
const types: Record<string, string> = {
  "report.md": "text/markdown",
  "sales.csv": "text/csv",
  "chart.png": "image/png",
  "audit.txt": "text/plain",
  "benchmark.json": "application/json",
};
export const execute = internalAction({
  args,
  handler: async (ctx, { runId }) => {
    let box: Sandbox | undefined;
    let phase = "Sandbox creation";
    const step = (kind: string, message: string) =>
      ctx.runMutation(db.step, { runId, kind, message });
    let status = "failed";
    try {
      const run = await ctx.runQuery(api.runs.detail, { runId });
      if (run?.status !== "running") return;
      await step("status", "Creating Daytona sandbox");
      box = await client().create(
        {
          language: "python",
          autoStopInterval: 6,
          autoDeleteInterval: 0,
          labels: { onionRun: runId },
        },
        { timeout: 45 },
      );
      await ctx.runMutation(db.box, { runId, sandbox: box.id });
      phase = "Runner upload";
      if (!(await step("status", "Sandbox ready · Uploading runner.py")))
        return;
      await box.fs.uploadFile(Buffer.from(runner), "/tmp/runner.py", 15);
      phase = "Python installation";
      const install =
        "pip install -q connectonion==1.9.8.post1 pandas matplotlib && pip install -q --only-binary llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.38";
      await step("command", install);
      const setup = await box.process.executeCommand(
        install,
        undefined,
        undefined,
        100,
      );
      if (setup.exitCode !== 0) throw Error();
      phase = "Agent execution";
      if (!(await step("command", "python /tmp/runner.py"))) return;
      const response = await box.process.executeCommand(
        "python /tmp/runner.py",
        undefined,
        {
          RUN_ID: runId,
          OMP_NUM_THREADS: "1",
          OPENBLAS_NUM_THREADS: "1",
          MKL_NUM_THREADS: "1",
          TASK: run.task,
          SITE: process.env.CONVEX_SITE_URL!,
          OPENONION_API_KEY: process.env.OPENONION_API_KEY!,
          CALLBACK_SECRET: process.env.CALLBACK_SECRET!,
        },
        120,
      );
      const manifest = response.result.match(/OUTPUTS=(\[.*\])/);
      if (response.exitCode !== 0 || !manifest) throw Error();
      phase = "Artifact storage";
      const files: string[] = JSON.parse(manifest[1]);
      for (const name of files) {
        if (!Object.hasOwn(types, name)) throw Error();
        const bytes = await box.fs.downloadFile(name, 15);
        const file = await ctx.storage.store(
          new Blob([new Uint8Array(bytes)], { type: types[name] }),
        );
        await ctx.runMutation(db.artifact, {
          runId,
          name,
          file,
          size: bytes.length,
        });
      }
      await step("storage", files.length + " files saved to Convex Storage");
      status = "completed";
    } catch (e) {
      await step(
        "error",
        phase +
          " failed (" +
          (e instanceof Error ? e.constructor.name : "unknown") +
          "). Try replaying this task.",
      );
    } finally {
      if (box) await remove(ctx, runId, box.id);
      await ctx.runMutation(db.end, { runId, status });
    }
  },
});
