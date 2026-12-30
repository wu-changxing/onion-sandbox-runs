import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.hourly(
  "Remove unclaimed blobs",
  { minuteUTC: 17 },
  internal.runs.sweep,
  {},
);
export default crons;
