import fs from "node:fs";
const assets = {};
if (fs.existsSync("dist")) {
  for (const file of fs.readdirSync("dist", { recursive: true })) {
    const path = "dist/" + file;
    if (fs.statSync(path).isFile())
      assets["/" + file] = fs.readFileSync(path).toString("base64");
  }
}
fs.writeFileSync(
  "convex/assets.ts",
  "export const assets:Record<string,string>=" + JSON.stringify(assets),
);
fs.writeFileSync(
  "convex/python.ts",
  "export const runner=" + JSON.stringify(fs.readFileSync("runner.py", "utf8")),
);
