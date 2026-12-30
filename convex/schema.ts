import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
const runId = v.id("runs");
export default defineSchema({
  uploads: defineTable({ file: v.id("_storage"), name: v.string() }).index(
    "by_file",
    ["file"],
  ),
  tickets: defineTable({ issued: v.number() }),
  races: defineTable({ left: runId, right: runId }),
  runs: defineTable({
    race: v.optional(v.id("races")),
    upload: v.optional(v.id("uploads")),
    filename: v.optional(v.string()),
    model: v.optional(v.string()),
    exit: v.optional(v.number()),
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
    sha256: v.optional(v.string()),
    size: v.number(),
    file: v.id("_storage"),
  })
    .index("by_run", ["runId"])
    .index("by_file", ["file"]),
});
