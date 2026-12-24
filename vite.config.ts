import { defineConfig } from "vite";

export default defineConfig({
  // Relative URLs let the build run from any directory or subpath.
  base: "./",
  // The port is part of the origin, so changing it hides the saves kept in IndexedDB.
  server: { port: Number(process.env.PORT ?? 8080), strictPort: true },
  worker: { format: "es" },
  build: {
    // Embedding pages may forbid data: stylesheets, so always emit files.
    assetsInlineLimit: 0,
    rollupOptions: { input: ["index.html", "debug.html"] },
  },
});
