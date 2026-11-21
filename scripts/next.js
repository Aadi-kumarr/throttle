// Runs Next.js with HOST and PORT from .env.
//   node scripts/next.js dev     development server with hot reload
//   node scripts/next.js build   production build
//   node scripts/next.js start   applies pending migrations, builds if the code or
//                                BASE_PATH changed since the last build, then serves

import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import "./load-env.js";

const root = fileURLToPath(new URL("..", import.meta.url));
process.chdir(root);

const { normaliseBasePath } = await import("../lib/config.js");
const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
const host = process.env.HOST || "127.0.0.1";
const port = process.env.PORT || "8600";
const basePath = normaliseBasePath(process.env.BASE_PATH);
const STAMP = join(".next", "throttle-build.json");

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [nextBin, ...args], { stdio: "inherit" });
    const forward = (signal) => child.kill(signal);
    process.on("SIGINT", forward);
    process.on("SIGTERM", forward);
    child.on("exit", (code) => {
      process.off("SIGINT", forward);
      process.off("SIGTERM", forward);
      code === 0 ? resolve() : reject(new Error(`next ${args[0]} exited with code ${code}`));
    });
  });
}

function newestMtime(paths) {
  let newest = 0;
  const visit = (p) => {
    if (!existsSync(p)) return;
    const stat = statSync(p);
    if (stat.isDirectory()) readdirSync(p).forEach((name) => visit(join(p, name)));
    else newest = Math.max(newest, stat.mtimeMs);
  };
  paths.forEach(visit);
  return newest;
}

function needsBuild() {
  if (!existsSync(join(".next", "BUILD_ID")) || !existsSync(STAMP)) return true;
  const stamp = JSON.parse(readFileSync(STAMP, "utf8"));
  if (stamp.basePath !== basePath) return true;
  const sources = ["app", "components", "lib", "next.config.mjs", "package.json", "postcss.config.mjs"];
  return newestMtime(sources) > stamp.builtAt;
}

async function build() {
  const builtAt = Date.now();
  await run(["build"]);
  writeFileSync(STAMP, JSON.stringify({ basePath, builtAt }));
}

async function migrate() {
  const { getConfig } = await import("../lib/config.js");
  const { createPool } = await import("../lib/db.js");
  const { migrate: apply } = await import("../lib/migrate.js");
  const pool = createPool(getConfig().databaseUrl);
  try {
    await apply(pool, { log: (line) => console.log(`[migrate] ${line}`) });
  } finally {
    await pool.end();
  }
}

const command = process.argv[2];
try {
  if (command === "dev") {
    await run(["dev", "-H", host, "-p", port]);
  } else if (command === "build") {
    await build();
  } else if (command === "start") {
    await migrate();
    if (needsBuild()) {
      console.log("Building Throttle (first start, or the code or BASE_PATH changed)...");
      await build();
    }
    console.log(`Throttle: http://localhost:${port}${basePath || "/"}`);
    await run(["start", "-H", host, "-p", port]);
  } else {
    throw new Error("Usage: node scripts/next.js dev|build|start");
  }
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
