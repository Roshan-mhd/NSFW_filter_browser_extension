import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig(({ mode }) => {
  const buildPopup = mode !== "content" && mode !== "background";
  const entryName = mode === "content" ? "content" : "background";

  return {
    plugins: [
      react(),
      ...(buildPopup
        ? [
            {
              name: "copy-extension-manifest",
              generateBundle() {
                const manifest = JSON.parse(
                  readFileSync(new URL("./manifest.json", import.meta.url), "utf8"),
                );
                manifest.action.default_popup = "index.html";
                manifest.action.default_icon = "logo_icon.png";
                manifest.background.service_worker = "background.js";
                manifest.content_scripts[0].js = ["content.js"];
                manifest.web_accessible_resources[0].resources = [
                  "models/mobilenet_v2/*",
                  "meme.gif",
                ];
                this.emitFile({
                  type: "asset",
                  fileName: "manifest.json",
                  source: JSON.stringify(manifest, null, 2),
                });
              },
            },
          ]
        : []),
    ],
    base: "./",
    publicDir: buildPopup ? "public" : false,
    build: {
      outDir: "dist",
      emptyOutDir: buildPopup,
      ...(buildPopup
        ? {}
        : {
            lib: {
              entry: resolve(projectRoot, `src/${entryName}.js`),
              name: entryName === "content" ? "ThirstTrapContent" : "ThirstTrapBackground",
              formats: ["iife"],
              fileName: () => `${entryName}.js`,
            },
          }),
    },
  };
});
