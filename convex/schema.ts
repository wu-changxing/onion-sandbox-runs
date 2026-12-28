import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
const runId = v.id("runs");
export default defineSchema({
  runs: defineTable({
    task: v.string(),
    status: v.string(),
    sandbox: v.optional(v.string()),
    deleted: v.boolean(),
    ended: v.optional(v.number()),
    source: v.optional(runId),
  }).index("by_status", ["status"]),
  runSteps: defineTable({ runId, kind: v.string(), message: v.string() }).index(
    "by_run",
    ["runId"],
  ),
  runArtifacts: defineTable({
    runId,
    name: v.string(),
    size: v.number(),
    file: v.id("_storage"),
  }).index("by_run", ["runId"]),
});
