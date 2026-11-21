import { fileURLToPath } from "node:url";
import { normaliseBasePath } from "./lib/config.js";

// BASE_PATH lets the hub mount Throttle under a sub-path such as /throttle.
// Next.js bakes it into the build, so `npm start` rebuilds when it changes.
const basePath = normaliseBasePath(process.env.BASE_PATH);

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath,
  // Inlined into the browser bundle so fetch() calls can prefix it.
  env: { BASE_PATH: basePath },
  // The parent folder has its own package-lock.json; keep Throttle rooted here.
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
  outputFileTracingRoot: fileURLToPath(new URL(".", import.meta.url)),
};

export default nextConfig;
