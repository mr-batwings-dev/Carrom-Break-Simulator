import { defineConfig } from "vite";

// Minimal Vite config. The project is a plain TypeScript + Canvas app with no
// framework. We keep the root at the project directory and serve index.html.
export default defineConfig({
  root: ".",
  server: {
    port: 5173,
    open: true,
  },
  build: {
    target: "es2022",
    outDir: "dist",
  },
});
