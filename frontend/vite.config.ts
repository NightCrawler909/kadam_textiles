import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
export default defineConfig({
  resolve: { dedupe: ["pdf-lib"], alias: { "npm:pdf-lib@1.17.1": "pdf-lib" } },
  plugins: [react(), tailwindcss()],

  test: { environment: "jsdom", globals: true },
});
