import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: resolve(import.meta.dirname, "src/web"),
  plugins: [react()],
  server: { fs: { allow: [import.meta.dirname] } },
  build: { outDir: resolve(import.meta.dirname, "dist/web"), emptyOutDir: true },
});
