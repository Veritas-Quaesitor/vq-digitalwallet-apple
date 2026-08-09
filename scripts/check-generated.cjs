"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const generatedPaths = ["docs/vq-apple-pay.js", "docs/api"];

for (const generatedPath of generatedPaths) {
  if (!fs.existsSync(path.join(root, generatedPath))) {
    throw new Error(`Missing generated output: ${generatedPath}`);
  }
}
execFileSync("git", ["diff", "--exit-code", "--", ...generatedPaths], {
  cwd: root,
  stdio: "inherit",
});
process.stdout.write("Committed GitHub Pages SDK and API documentation are current.\n");
