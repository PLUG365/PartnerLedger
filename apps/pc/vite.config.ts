import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { powerApps } from "@microsoft/power-apps-vite";

export default defineConfig({
  plugins: [react(), powerApps()],
  base: "./",
  build: {
    rollupOptions: {
      output: {
        // Use package entry points so Rollup can keep their shared dependencies together.
        manualChunks: {
          react: ["react", "react-dom/client"],
          "astryx-sheet": ["@astryxdesign/core/BottomSheet"],
          "astryx-select": ["@astryxdesign/core/Selector"],
          "astryx-calendar": ["@astryxdesign/core/Calendar"],
          "astryx-date-input": ["@astryxdesign/core/DateInput"],
          "power-apps": ["@microsoft/power-apps/app", "@microsoft/power-apps/data"],
        },
      },
    },
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
});
