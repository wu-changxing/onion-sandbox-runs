import { ConvexHttpClient } from "convex/browser";
import { Daytona, DaytonaNotFoundError } from "@daytonaio/sdk";
import { api } from "./convex/_generated/api.js";
import assert from "node:assert/strict";

async function verify() {
  const backend = new ConvexHttpClient(process.env.CONVEX_URL);
  const runId = process.argv[2];
  const args = { runId };
  const run = await backend.query(api.runs.detail, args);
  assert.equal(run.status, "completed");
  assert.ok(run.sandbox && run.deleted);
  const steps = await backend.query(api.runs.steps, args);
  console.log(runId, run.sandbox, steps.length, "steps");
  for (const kind of ["tool", "command", "stdout", "exit", "final", "storage"])
    assert.ok(steps.some((s) => s.kind === kind));
  const files = await backend.query(api.runs.artifacts, args);
  assert.ok(files.length);
  for (const file of files) {
    const response = await fetch(file.url);
    const bytes = (await response.arrayBuffer()).byteLength;
    console.log(file.name, bytes, "bytes", response.status);
    assert.equal(response.status, 200);
    assert.ok(bytes > 0 && bytes === file.size);
  }
  const daytona = new Daytona({ apiKey: process.env.DAYTONA_API_KEY });
  await assert.rejects(daytona.get(run.sandbox), DaytonaNotFoundError);
  console.log("Daytona confirmed sandbox not found");
}
verify().catch(() => {
  console.error(
    "Verification failed. Check the run, deployment and credentials.",
  );
  process.exitCode = 1;
});
