// Starts everything for local development: Postgres, migrations, then the
// web app, API and worker together. Ctrl+C stops the apps; Postgres stays up.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const root = join(import.meta.dirname, "..");
process.chdir(root);

const succeeds = (command: string, args: string[]) => spawnSync(command, args).status === 0;

function run(command: string, args: string[]): void {
  const { status } = spawnSync(command, args, { stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
}

const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
for (const [name, value] of Object.entries(parseEnv(readFileSync(".env.example", "utf8")))) {
  if (name in local) continue;
  // Starts a new line first, because the file may not end with one.
  appendFileSync(".env.local", `\n${name}=${value || randomBytes(32).toString("base64url")}`);
  console.log(`Added ${name} to .env.local.`);
}

if (!succeeds("docker", ["info"])) {
  console.log("Docker is not running. Trying to start it with Colima...");
  if (!succeeds("colima", ["start"])) {
    console.error("Could not start Docker. Start it yourself, then run pnpm dev again.");
    process.exit(1);
  }
}

run("docker", ["compose", "up", "--detach", "--wait"]);
run("pnpm", ["db:migrate"]);

console.log("\n  Web  http://localhost:3000\n  API  http://localhost:4000/status\n");

// Ctrl+C reaches the apps directly. Ignoring it here lets them shut down first.
process.on("SIGINT", () => {});
run("pnpm", ["--parallel", "--filter", "./apps/*", "dev"]);
