"use node";
import { Daytona, DaytonaNotFoundError, type Sandbox } from "@daytonaio/sdk";
import { internalAction, type ActionCtx } from "./_generated/server";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { createHash } from "node:crypto";
import { tasks } from "../src/tasks";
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
  md: "text/markdown",
  csv: "text/csv",
  png: "image/png",
  txt: "text/plain",
  json: "application/json",
  py: "text/plain",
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
      await box.fs.uploadFile(Buffer.from(runner), "runner.py", 15);
      if (run.upload) {
        phase = "CSV download";
        const upload = await ctx.runQuery(db.input, { upload: run.upload });
        const data = upload && (await ctx.storage.get(upload.file));
        if (!data || data.size > 1048576) throw Error();
        await box.fs.uploadFile(
          Buffer.from(await data.arrayBuffer()),
          "input.csv",
          15,
        );
        await step("storage", "Uploaded " + run.filename + " as input.csv");
      }
      phase = "Python installation";
      const install =
        "sudo mkdir -m 777 /work && pip install -q connectonion==1.9.8.post1 && pip install -q --target deps pandas matplotlib && sudo mv deps /deps && pip install -q --only-binary llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu llama-cpp-python==0.3.38";
      await step("command", install);
      const setup = await box.process.executeCommand(
        install,
        undefined,
        undefined,
        100,
      );
      if (setup.exitCode !== 0) throw Error();
      phase = "Agent execution";
      if (!(await step("command", "python runner.py"))) return;
      const response = await box.process.executeCommand(
        "python runner.py",
        undefined,
        {
          RUN_ID: runId,
          OMP_NUM_THREADS: "1",
          OPENBLAS_NUM_THREADS: "1",
          MKL_NUM_THREADS: "1",
          TASK_B64: Buffer.from(run.task).toString("base64"),
          PRESET: String(
            run.upload
              ? -1
              : tasks.slice(0, 3).findIndex((t) => t.task === run.task),
          ),
          SITE: process.env.CONVEX_SITE_URL!,
          OPENONION_API_KEY: process.env.OPENONION_API_KEY!,
          CALLBACK_SECRET: process.env.CALLBACK_SECRET!,
        },
        155,
      );
      const manifest = response.result.match(/OUTPUTS=(\[.*\])/);
      if (response.exitCode !== 0 || !manifest) throw Error();
      phase = "Artifact storage";
      const files: string[] = JSON.parse(manifest[1]);
      if (
        !Array.isArray(files) ||
        !files.includes("report.md") ||
        files.length > 8 ||
        new Set(files).size !== files.length
      )
        throw Error();
      for (const name of files) {
        if (
          typeof name !== "string" ||
          !/^[-a-zA-Z0-9_][-a-zA-Z0-9_.]{0,79}\.[a-z]+$/.test(name) ||
          name === "input.csv"
        )
          throw Error();
        const ext = name.split(".").pop()!;
        if (!Object.hasOwn(types, ext)) throw Error();
        const bytes = await box.fs.downloadFile("/work/" + name, 15);
        if (
          !bytes.length ||
          bytes.length > 5242880 ||
          [process.env.OPENONION_API_KEY, process.env.CALLBACK_SECRET].some(
            (k) => k && bytes.includes(k),
          )
        )
          throw Error();
        const file = await ctx.storage.store(
          new Blob([new Uint8Array(bytes)], { type: types[ext] }),
        );
        await ctx.runMutation(db.artifact, {
          runId,
          name,
          file,
          size: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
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
