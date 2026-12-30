import { ConvexHttpClient } from "convex/browser";
import { Daytona, DaytonaNotFoundError } from "@daytonaio/sdk";
import { api } from "./convex/_generated/api.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

const backend = new ConvexHttpClient(process.env.CONVEX_URL);
const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY });
async function verify(runId) {
  const args = { runId };
  const run = await backend.query(api.runs.detail, args);
  assert.equal(run.status, "completed");
  assert.ok(run.sandbox && run.deleted);
  if (run.race) {
    const pair = await backend.query(api.runs.pair, { race: run.race });
    assert.ok(pair && [pair.left, pair.right].includes(runId));
    const other = await backend.query(api.runs.detail, {
      runId: pair.left === runId ? pair.right : pair.left,
    });
    assert.equal(run.race, other.race);
    assert.equal(run.task, other.task);
    assert.equal(run.upload, other.upload);
    assert.notEqual(run.sandbox, other.sandbox);
  }
  const steps = await backend.query(api.runs.steps, args);
  for (const kind of ["tool", "command", "exit", "final", "storage"])
    assert.ok(steps.some((s) => s.kind === kind));
  if (run.model) {
    assert.equal(run.exit, 0);
    assert.ok(steps.some((s) => s.kind === "model" && s.message === run.model));
  }
  const files = await backend.query(api.runs.artifacts, args);
  assert.ok(files.length <= 8);
  assert.ok(files.some((f) => f.name === "report.md"));
  const artifacts = [];
  for (const file of files) {
    assert.ok(file.name !== "input.csv" && file.size <= 5242880);
    const response = await fetch(file.url);
    assert.equal(response.status, 200);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok(bytes.length > 0 && bytes.length === file.size);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (run.model || file.sha256) assert.equal(file.sha256, sha256);
    artifacts.push({ name: file.name, size: bytes.length, sha256 });
  }
  await assert.rejects(daytona.get(run.sandbox), DaytonaNotFoundError);
  return {
    runId,
    race: run.race,
    filename: run.filename,
    sandbox: run.sandbox,
    created: new Date(run._creationTime).toISOString(),
    durationMs: Math.round(run.ended - run._creationTime),
    steps: steps.length,
    model: run.model,
    exit: run.exit,
    daytona: "not found",
    artifacts,
  };
}
try {
  const ids = process.argv.slice(2);
  assert.ok(ids.length);
  const results = [];
  for (const id of ids) results.push(await verify(id));
  console.log(JSON.stringify(results, null, 2));
} catch {
  console.error(
    "Verification failed. Check the run, deployment and credentials.",
  );
  process.exitCode = 1;
}
