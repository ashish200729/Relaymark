// Builds the product and runs it the way it runs in production, with a database
// of its own. Playwright calls this once, before the first test.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { createTestDatabase } from "@relaymark/db/testing";

// Another copy of the tests can run at the same time on ports of its own.
const WEB_PORT = Number(process.env.BROWSER_TEST_PORT ?? 3100);
const API_PORT = WEB_PORT + 1_000;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

const root = join(import.meta.dirname, "..", "..");
const START_TIMEOUT_MS = 30_000;

const isTaken = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, "localhost");
    socket.once("error", () => resolve(false));
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
  });

async function waitFor(url: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline && child.exitCode === null) {
    const isUp = await fetch(url).then(
      (response) => response.ok,
      () => false,
    );
    if (isUp) return;
    await wait(200);
  }
  throw new Error(`${url} did not start`);
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null) return;
  child.kill();
  await once(child, "exit");
}

export default async function startProduct(): Promise<() => Promise<void>> {
  // Another copy would answer in place of this one, and its answers prove nothing.
  for (const port of [WEB_PORT, API_PORT]) {
    if (await isTaken(port)) throw new Error(`Port ${port} is in use. Stop what is using it, then try again.`);
  }

  if (existsSync(join(root, ".env.local"))) process.loadEnvFile(join(root, ".env.local"));
  const database = await createTestDatabase();
  // For the few tests that have to make time pass.
  process.env.BROWSER_TEST_DATABASE_URL = database.url;
  const running: ChildProcess[] = [];
  const stopAll = async () => {
    await Promise.all(running.map(stop));
    await database.close();
  };

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "production",
    SHOW_COMPONENTS: "1",
    DATABASE_URL: database.url,
    WEB_URL,
    API_URL: `http://127.0.0.1:${API_PORT}`,
    AUTH_SECRET: "only-the-browser-tests-use-this-auth-secret",
    WEB_SECRET: "only-the-browser-tests-use-this-web-secret",
    SECRETS_KEY: "only-the-browser-tests-use-this-secrets-key",
    HOST: "127.0.0.1",
    LOG_LEVEL: "error",
  };
  const web = join(root, "apps", "web");
  const next = join(web, "node_modules", "next", "dist", "bin", "next");

  try {
    const build = spawnSync("node", [next, "build"], { cwd: web, env, encoding: "utf8" });
    if (build.status !== 0) throw new Error(`The web app did not build.\n${build.stdout}${build.stderr}`);

    const start = (cwd: string, args: string[], port?: number) => {
      const child = spawn("node", args, { cwd, env: { ...env, ...(port && { PORT: String(port) }) }, stdio: ["ignore", "ignore", "inherit"] });
      running.push(child);
      return child;
    };
    start(join(root, "apps", "worker"), ["src/index.ts"]);
    await Promise.all([
      waitFor(`http://127.0.0.1:${API_PORT}/health`, start(join(root, "apps", "api"), ["src/index.ts"], API_PORT)),
      waitFor(`${WEB_URL}/sign-in`, start(web, [next, "start"], WEB_PORT)),
    ]);
  } catch (error) {
    await stopAll();
    throw error;
  }
  return stopAll;
}
