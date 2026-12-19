import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig(({ mode }) => {
  const serverPort = loadEnv(mode, repoRoot, "").PORT || "3000";
  return {
    envDir: repoRoot,
    server: {
      port: 5173,
      proxy: {
        "/ws": { target: `ws://localhost:${serverPort}`, ws: true },
        "/healthz": `http://localhost:${serverPort}`,
        "/api": `http://localhost:${serverPort}`,
      },
    },
  };
});
