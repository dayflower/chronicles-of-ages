import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";
import { GENERATOR_VERSION, SCHEMA_VERSION } from "./src/core/version.ts";
import type { Shell } from "./src/worker/service.ts";

// Tells the service worker which files make up the build, once all of them are on disk.
const listShell = (): Plugin => ({
  name: "list-shell",
  apply: "build",
  writeBundle({ dir = "dist" }, bundle) {
    if (!("sw.js" in bundle)) return; // the background generator is bundled on its own
    const sw = join(dir, "sw.js"),
      code = readFileSync(sw, "utf8"),
      files: Shell["files"] = {};
    if (
      code.split("__SHELL__").length !== 2 ||
      /\b(import|export)\b/.test(code)
    )
      this.error("sw.js must be a plain script that reads __SHELL__ once");
    const paths = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => f.isFile())
      .map((f) => relative(dir, join(f.parentPath, f.name)))
      .map((p) => p.split(sep).join("/"))
      .filter((p) => p !== "sw.js")
      .sort();
    for (const path of paths) {
      const digest = createHash("sha256")
        .update(readFileSync(join(dir, path)))
        .digest("base64");
      files[path === "index.html" ? "./" : path] = `sha256-${digest}`;
    }
    const shell: Shell = {
      build: createHash("sha256")
        .update(code + JSON.stringify(files))
        .digest("hex")
        .slice(0, 12),
      saves: `${SCHEMA_VERSION}.${GENERATOR_VERSION}`,
      files,
    };
    writeFileSync(
      sw,
      code.replace("__SHELL__", () => JSON.stringify(shell)),
    );
  },
});

export default defineConfig({
  // Relative URLs let the build run from any directory or subpath.
  base: "./",
  // The port is part of the origin, so changing it hides the saves kept in IndexedDB.
  server: { port: Number(process.env.PORT ?? 8080), strictPort: true },
  worker: { format: "es" },
  plugins: [listShell()],
  build: {
    // Embedding pages may forbid data: stylesheets, so always emit files.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: "index.html",
        debug: "debug.html",
        sw: "src/worker/service.ts",
      },
      output: {
        // A service worker controls only its own directory and below, and its address must never change.
        entryFileNames: (chunk) =>
          chunk.name === "sw" ? "sw.js" : "assets/[name]-[hash].js",
      },
    },
  },
});
