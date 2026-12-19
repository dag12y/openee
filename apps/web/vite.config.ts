import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
  publicDir: fileURLToPath(new URL("../../public", import.meta.url)),
  plugins: [tailwindcss()],
  // Pre-bundle worker-only imports in dev so first use does not reload the lab.
  optimizeDeps: { include: ["@huggingface/tokenizers", "onnxruntime-web/webgpu"] },
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    fs: {
      allow: [repoRoot],
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
  },
  build: {
    outDir: fileURLToPath(new URL("../../dist", import.meta.url)),
    emptyOutDir: true,
  },
  worker: {
    format: "es",
  },
});
