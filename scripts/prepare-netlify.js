/**
 * Builds the Expo web export and copies it to netlify-drop/ with Netlify SPA rules.
 * Drag the netlify-drop folder onto Netlify (not the repo root — it has no index.html).
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const projectRoot = path.resolve(__dirname, "..");
const outDir = path.join(projectRoot, "netlify-drop");

function runExpoExport() {
  const expoCli = path.join(projectRoot, "node_modules", "expo", "bin", "cli");
  if (!fs.existsSync(expoCli)) {
    console.error("Run npm install first (expo CLI not found).");
    process.exit(1);
  }
  const result = spawnSync(process.execPath, [expoCli, "export", "--platform", "web"], {
    cwd: projectRoot,
    stdio: "inherit",
    env: { ...process.env, CI: "1" },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

fs.rmSync(outDir, { recursive: true, force: true });

runExpoExport();

const dist = path.join(projectRoot, "dist");
if (!fs.existsSync(dist)) {
  console.error(
    "Expected dist/ after expo export — not found. Check Expo version and web config.",
  );
  process.exit(1);
}

fs.cpSync(dist, outDir, { recursive: true });

const redirects = "/*    /index.html   200\n";
fs.writeFileSync(path.join(outDir, "_redirects"), redirects);

const indexPath = path.join(outDir, "index.html");
if (!fs.existsSync(indexPath)) {
  console.error("netlify-drop/index.html missing — export output may have changed.");
  process.exit(1);
}

console.log(
  "\nDone. Upload the folder:\n  " +
    outDir +
    "\nNetlify drag-and-drop: drop that folder (it contains index.html at its root).\n",
);
