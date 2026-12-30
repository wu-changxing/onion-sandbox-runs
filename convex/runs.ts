import { v, ConvexError } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import type { Id, Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
const id = { runId: v.id("runs") };
export const list = query({
  args: {},
  handler: (ctx) => ctx.db.query("runs").order("desc").take(40),
});
export const resolveLink = query({
  args: { value: v.string() },
  handler: (ctx, { value }) => ctx.db.normalizeId("runs", value),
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

export const uploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const recent = await ctx.db.query("tickets").order("desc").take(40);
    if (recent.length === 40 && recent[39].issued > Date.now() - 3600000)
      throw new ConvexError("Upload limit reached. Try again in an hour.");
    const ticket = await ctx.db.insert("tickets", { issued: Date.now() });
    await ctx.scheduler.runAfter(3600000, internal.runs.expire, { ticket });
    return ctx.storage.generateUploadUrl();
  },
});
export const expire = internalMutation({
  args: { ticket: v.id("tickets") },
  handler: async (ctx, { ticket }) => ctx.db.delete(ticket),
});
// Include abandoned direct uploads that never reached a create mutation.
export const sweep = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const batch = await ctx.db.system
      .query("_storage")
      .paginate({ cursor: cursor ?? null, numItems: 64 });
    for (const f of batch.page) {
      if (f._creationTime > Date.now() - 3600000) continue;
      if (
        await ctx.db
          .query("uploads")
          .withIndex("by_file", (q) => q.eq("file", f._id))
          .first()
      )
        continue;
      if (
        await ctx.db
          .query("runArtifacts")
          .withIndex("by_file", (q) => q.eq("file", f._id))
          .first()
      )
        continue;
      await ctx.storage.delete(f._id);
    }
    if (!batch.isDone)
      await ctx.scheduler.runAfter(1000, internal.runs.sweep, {
        cursor: batch.continueCursor,
      });
  },
});
export const input = internalQuery({
  args: { upload: v.id("uploads") },
  handler: (ctx, a) => ctx.db.get(a.upload),
});
export const pair = query({
  args: { race: v.id("races") },
  handler: (ctx, a) => ctx.db.get(a.race),
});
const request = {
  task: v.string(),
  csv: v.optional(v.object({ file: v.id("_storage"), name: v.string() })),
};
async function start(
  ctx: MutationCtx,
  task: string,
  racing: boolean,
  csv?: { file: Id<"_storage">; name: string },
  source?: Doc<"runs">,
) {
  task = task.trim();
  if (!task || task.length > 600)
    throw new ConvexError("Enter a task of up to 600 characters.");
  const slots = racing ? 2 : 1;
  const recent = await ctx.db.query("runs").order("desc").take(24);
  if (
    recent.filter((r) => r._creationTime > Date.now() - 3600000).length +
      slots >
    24
  )
    throw new ConvexError("Hourly demo limit reached. Try again later.");
  const busy = await ctx.db
    .query("runs")
    .withIndex("by_status", (q) => q.eq("status", "running"))
    .take(2);
  if (busy.length + slots > 2)
    throw new ConvexError(
      racing
        ? "A race needs both sandboxes free. Try again shortly."
        : "Both sandboxes are busy. Try again shortly.",
    );
  let upload = source?.upload,
    filename = source?.filename;
  if (csv) {
    const meta = await ctx.db.system.get(csv.file);
    if (
      !meta ||
      meta.size === 0 ||
      meta.size > 1048576 ||
      meta.contentType !== "text/csv" ||
      !/^[-a-zA-Z0-9_. ()]{1,96}\.csv$/i.test(csv.name) ||
      meta._creationTime < Date.now() - 3600000
    )
      throw new ConvexError(
        "Choose a fresh, nonempty CSV up to 1 MiB with a simple filename.",
      );
    if (
      (await ctx.db
        .query("uploads")
        .withIndex("by_file", (q) => q.eq("file", csv.file))
        .first()) ||
      (await ctx.db
        .query("runArtifacts")
        .withIndex("by_file", (q) => q.eq("file", csv.file))
        .first())
    )
      throw new ConvexError("Upload already used.");
    upload = await ctx.db.insert("uploads", csv);
    filename = csv.name;
  }
  async function enqueue() {
    const runId = await ctx.db.insert("runs", {
      task,
      upload,
      filename,
      source: source?._id,
      status: "running",
      deleted: false,
    });
    await ctx.scheduler.runAfter(0, internal.worker.execute, { runId });
    await ctx.scheduler.runAfter(240000, internal.runs.watch, { runId });
    for (const delay of [300000, 600000, 1200000])
      await ctx.scheduler.runAfter(delay, internal.worker.cleanup, { runId });
    return runId;
  }

  const left = await enqueue();
  if (racing) {
    const right = await enqueue();
    const race = await ctx.db.insert("races", { left, right });
    await ctx.db.patch(left, { race });
    await ctx.db.patch(right, { race });
  }
  return left;
}
export const create = mutation({
  args: request,
  handler: (ctx, a) => start(ctx, a.task, false, a.csv),
});
export const race = mutation({
  args: request,
  handler: (ctx, a) => start(ctx, a.task, true, a.csv),
});
export const replay = mutation({
  args: { ...id, racing: v.optional(v.boolean()) },
  handler: async (ctx, a) => {
    const source = await ctx.db.get(a.runId);
    if (!source) throw new ConvexError("Unknown run.");
    return start(ctx, source.task, !!a.racing, undefined, source);
  },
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
    if (a.kind === "model")
      await ctx.db.patch(a.runId, { model: a.message.slice(0, 80) });
    if (a.kind === "exit" && /^Process exited with code -?\d+$/.test(a.message))
      await ctx.db.patch(a.runId, { exit: Number(a.message.split(" ").pop()) });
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
  args: {
    ...id,
    sha256: v.string(),
    file: v.id("_storage"),
    size: v.number(),
    name: v.string(),
  },
  handler: (ctx, a) => ctx.db.insert("runArtifacts", a),
});
