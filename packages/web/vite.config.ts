import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Local development split:
 *   Browser -> Vite (5173) -> proxy /api/* -> Worker (wrangler dev, 8787)
 *
 * In production one Worker serves both the built app and /api/*, so the HttpOnly
 * session cookie stays same-origin in both environments.
 */
const apiProxy = {
  "/api": {
    target: "http://127.0.0.1:8787",
    changeOrigin: false,
    secure: false,
  },
} as const;

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
