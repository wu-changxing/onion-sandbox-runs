import { v, ConvexError } from "convex/values";
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
const id = { runId: v.id("runs") };
export const list = query({
  args: {},
  handler: (ctx) => ctx.db.query("runs").order("desc").take(40),
});
export const detail = query({
  args: id,
  handler: (ctx, a) => ctx.db.get(a.runId),
});
export const steps = query({
  args: id,
  handler: (ctx, a) =>
    ctx.db
      .query("runSteps")
      .withIndex("by_run", (q) => q.eq("runId", a.runId))
      .collect(),
});
export const artifacts = query({
  args: id,
  handler: async (ctx, a) =>
    Promise.all(
      (
        await ctx.db
          .query("runArtifacts")
          .withIndex("by_run", (q) => q.eq("runId", a.runId))
          .collect()
      ).map(async (f) => ({ ...f, url: await ctx.storage.getUrl(f.file) })),
    ),
});
async function start(ctx: MutationCtx, task: string, source?: Id<"runs">) {
  task = task.trim();
  if (!task || task.length > 600)
    throw new ConvexError("Enter a task of up to 600 characters.");
  const recent = await ctx.db.query("runs").order("desc").take(12);
  if (recent.length === 12 && recent[11]._creationTime > Date.now() - 3600000)
    throw new ConvexError("Demo limit reached. Try again in an hour.");
  if (
    (
      await ctx.db
        .query("runs")
        .withIndex("by_status", (q) => q.eq("status", "running"))
        .take(2)
    ).length >= 2
  )
    throw new ConvexError("Both sandboxes are busy. Try again shortly.");
  const runId = await ctx.db.insert("runs", {
    task,
    source,
    status: "running",
    deleted: false,
  });
  await ctx.scheduler.runAfter(0, internal.worker.execute, { runId });
  await ctx.scheduler.runAfter(240000, internal.runs.watch, { runId });
  for (const delay of [300000, 600000, 1200000])
    await ctx.scheduler.runAfter(delay, internal.worker.cleanup, { runId });
  return runId;
}
export const create = mutation({
  args: { task: v.string() },
  handler: (ctx, a) => start(ctx, a.task),
});
export const replay = mutation({
  args: id,
  handler: async (ctx, a) =>
    start(ctx, (await ctx.db.get(a.runId))!.task, a.runId),
});
async function finish(ctx: MutationCtx, runId: Id<"runs">, status: string) {
  if ((await ctx.db.get(runId))?.status !== "running") return;
  await ctx.db.patch(runId, { status, ended: Date.now() });
  if (status === "cancelled" || status === "timed out")
    await ctx.scheduler.runAfter(0, internal.worker.cleanup, { runId });
}
export const cancel = mutation({
  args: id,
  handler: (ctx, a) => finish(ctx, a.runId, "cancelled"),
});
export const watch = internalMutation({
  args: id,
  handler: (ctx, a) => finish(ctx, a.runId, "timed out"),
});
export const end = internalMutation({
  args: { ...id, status: v.string() },
  handler: (ctx, a) => finish(ctx, a.runId, a.status),
});
export const step = internalMutation({
  args: { ...id, kind: v.string(), message: v.string() },
  handler: async (ctx, a) => {
    if ((await ctx.db.get(a.runId))?.status !== "running") return false;
    await ctx.db.insert("runSteps", {
      ...a,
      message: a.message.slice(0, 4000),
    });
    return true;
  },
});
export const box = internalMutation({
  args: { ...id, sandbox: v.string() },
  handler: (ctx, a) => ctx.db.patch(a.runId, { sandbox: a.sandbox }),
});
export const removed = internalMutation({
  args: id,
  handler: (ctx, a) => ctx.db.patch(a.runId, { deleted: true }),
});
export const artifact = internalMutation({
  args: { ...id, file: v.id("_storage"), size: v.number(), name: v.string() },
  handler: (ctx, a) => ctx.db.insert("runArtifacts", a),
});
