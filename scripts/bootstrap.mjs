import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = path.resolve(import.meta.dirname, "..");
mkdirSync(path.join(root, "data/raw"), { recursive: true });
mkdirSync(path.join(root, "data/forms"), { recursive: true });
const named = path.join(root, "BNS bare act 2023.pdf");
const dest = path.join(root, "data/raw/bns.pdf");
if (existsSync(named) && !existsSync(dest)) copyFileSync(named, dest);
if (!existsSync(dest)) {
  console.error("Place BNS bare act 2023.pdf at repo root or data/raw/bns.pdf");
  process.exit(1);
}
const run = (args: string[]) => {
  const r = spawnSync("npx", ["tsx", ...args], { cwd: path.join(root, "backend"), stdio: "inherit", shell: true });
  if (r.status) process.exit(r.status);
};
run(["src/scripts/extractForms.ts"]);
run(["src/scripts/ingest.ts"]);
