import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
const proxy = {
  "/api": { target: "http://127.0.0.1:5000", changeOrigin: false, ws: true },
  "/health": { target: "http://127.0.0.1:5000", changeOrigin: false },
  "/sitemap.xml": { target: "http://127.0.0.1:5000", changeOrigin: false },
  "/robots.txt": { target: "http://127.0.0.1:5000", changeOrigin: false },
};
export default defineConfig({
  plugins: [react()],
  build: { manifest: true },
  server: {
    port: 5173,
    proxy,
  },
  preview: { proxy },
});
