// electron/main/vite.config.ts
import { defineConfig } from "file:///Users/chiragpanchal/Downloads/Rax.diy-main%20copy%2022/node_modules/vite/dist/node/index.js";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import { builtinModules } from "module";
var __vite_injected_original_import_meta_url = "file:///Users/chiragpanchal/Downloads/Rax.diy-main%20copy%2022/electron/main/vite.config.ts";
var __filename = fileURLToPath(__vite_injected_original_import_meta_url);
var __dirname = dirname(__filename);
var external = [
  "electron",
  "node-pty",
  "simple-git",
  "express",
  "@remix-run/node",
  "@remix-run/express",
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`)
];
var vite_config_default = defineConfig({
  build: {
    outDir: resolve(__dirname, "../../build/electron/main"),
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, "index.ts"),
      formats: ["es"],
      fileName: () => "index.mjs"
    },
    rollupOptions: {
      external: (id) => {
        return external.some((ext) => id === ext || id.startsWith(ext + "/"));
      },
      output: {
        format: "es",
        entryFileNames: "[name].mjs"
      }
    },
    target: "node20",
    minify: false,
    sourcemap: true
  },
  resolve: {
    conditions: ["node"]
  },
  server: {
    watch: {
      // Prevent infinite rebuild loop
      ignored: [
        "**/build/**",
        "**/node_modules/**",
        "**/dist/**",
        "**/.git/**",
        "**/RaxProjects/**",
        "**/*.lock*",
        "**/yarn.lock",
        "**/package-lock.json",
        "**/pnpm-lock.yaml",
        "**/bun.lockb"
      ]
    }
  }
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiZWxlY3Ryb24vbWFpbi92aXRlLmNvbmZpZy50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiY29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2Rpcm5hbWUgPSBcIi9Vc2Vycy9jaGlyYWdwYW5jaGFsL0Rvd25sb2Fkcy9SYXguZGl5LW1haW4gY29weSAyMi9lbGVjdHJvbi9tYWluXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ZpbGVuYW1lID0gXCIvVXNlcnMvY2hpcmFncGFuY2hhbC9Eb3dubG9hZHMvUmF4LmRpeS1tYWluIGNvcHkgMjIvZWxlY3Ryb24vbWFpbi92aXRlLmNvbmZpZy50c1wiO2NvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9pbXBvcnRfbWV0YV91cmwgPSBcImZpbGU6Ly8vVXNlcnMvY2hpcmFncGFuY2hhbC9Eb3dubG9hZHMvUmF4LmRpeS1tYWluJTIwY29weSUyMDIyL2VsZWN0cm9uL21haW4vdml0ZS5jb25maWcudHNcIjtpbXBvcnQgeyBkZWZpbmVDb25maWcgfSBmcm9tICd2aXRlJztcbmltcG9ydCB7IGZpbGVVUkxUb1BhdGggfSBmcm9tICd1cmwnO1xuaW1wb3J0IHsgZGlybmFtZSwgcmVzb2x2ZSB9IGZyb20gJ3BhdGgnO1xuaW1wb3J0IHsgYnVpbHRpbk1vZHVsZXMgfSBmcm9tICdtb2R1bGUnO1xuXG5jb25zdCBfX2ZpbGVuYW1lID0gZmlsZVVSTFRvUGF0aChpbXBvcnQubWV0YS51cmwpO1xuY29uc3QgX19kaXJuYW1lID0gZGlybmFtZShfX2ZpbGVuYW1lKTtcblxuLy8gR2V0IGFsbCBkZXBlbmRlbmNpZXMgZnJvbSBwYWNrYWdlLmpzb24gdG8gbWFyayBhcyBleHRlcm5hbFxuY29uc3QgZXh0ZXJuYWwgPSBbXG4gICdlbGVjdHJvbicsXG4gICdub2RlLXB0eScsXG4gICdzaW1wbGUtZ2l0JyxcbiAgJ2V4cHJlc3MnLFxuICAnQHJlbWl4LXJ1bi9ub2RlJyxcbiAgJ0ByZW1peC1ydW4vZXhwcmVzcycsXG4gIC4uLmJ1aWx0aW5Nb2R1bGVzLFxuICAuLi5idWlsdGluTW9kdWxlcy5tYXAobSA9PiBgbm9kZToke219YCksXG5dO1xuXG5leHBvcnQgZGVmYXVsdCBkZWZpbmVDb25maWcoe1xuICBidWlsZDoge1xuICAgIG91dERpcjogcmVzb2x2ZShfX2Rpcm5hbWUsICcuLi8uLi9idWlsZC9lbGVjdHJvbi9tYWluJyksXG4gICAgZW1wdHlPdXREaXI6IHRydWUsXG4gICAgbGliOiB7XG4gICAgICBlbnRyeTogcmVzb2x2ZShfX2Rpcm5hbWUsICdpbmRleC50cycpLFxuICAgICAgZm9ybWF0czogWydlcyddLFxuICAgICAgZmlsZU5hbWU6ICgpID0+ICdpbmRleC5tanMnLFxuICAgIH0sXG4gICAgcm9sbHVwT3B0aW9uczoge1xuICAgICAgZXh0ZXJuYWw6IChpZCkgPT4ge1xuICAgICAgICAvLyBFeHRlcm5hbCBpZiBpdCdzIGluIG91ciBsaXN0IG9yIGlzIGEgTm9kZSBidWlsdGluXG4gICAgICAgIHJldHVybiBleHRlcm5hbC5zb21lKGV4dCA9PiBpZCA9PT0gZXh0IHx8IGlkLnN0YXJ0c1dpdGgoZXh0ICsgJy8nKSk7XG4gICAgICB9LFxuICAgICAgb3V0cHV0OiB7XG4gICAgICAgIGZvcm1hdDogJ2VzJyxcbiAgICAgICAgZW50cnlGaWxlTmFtZXM6ICdbbmFtZV0ubWpzJyxcbiAgICAgIH0sXG4gICAgfSxcbiAgICB0YXJnZXQ6ICdub2RlMjAnLFxuICAgIG1pbmlmeTogZmFsc2UsXG4gICAgc291cmNlbWFwOiB0cnVlLFxuICB9LFxuICByZXNvbHZlOiB7XG4gICAgY29uZGl0aW9uczogWydub2RlJ10sXG4gIH0sXG4gIHNlcnZlcjoge1xuICAgIHdhdGNoOiB7XG4gICAgICAvLyBQcmV2ZW50IGluZmluaXRlIHJlYnVpbGQgbG9vcFxuICAgICAgaWdub3JlZDogW1xuICAgICAgICAnKiovYnVpbGQvKionLFxuICAgICAgICAnKiovbm9kZV9tb2R1bGVzLyoqJyxcbiAgICAgICAgJyoqL2Rpc3QvKionLFxuICAgICAgICAnKiovLmdpdC8qKicsXG4gICAgICAgICcqKi9SYXhQcm9qZWN0cy8qKicsXG4gICAgICAgICcqKi8qLmxvY2sqJyxcbiAgICAgICAgJyoqL3lhcm4ubG9jaycsXG4gICAgICAgICcqKi9wYWNrYWdlLWxvY2suanNvbicsXG4gICAgICAgICcqKi9wbnBtLWxvY2sueWFtbCcsXG4gICAgICAgICcqKi9idW4ubG9ja2InLFxuICAgICAgXSxcbiAgICB9LFxuICB9LFxufSk7XG4iXSwKICAibWFwcGluZ3MiOiAiO0FBQXlYLFNBQVMsb0JBQW9CO0FBQ3RaLFNBQVMscUJBQXFCO0FBQzlCLFNBQVMsU0FBUyxlQUFlO0FBQ2pDLFNBQVMsc0JBQXNCO0FBSDJNLElBQU0sMkNBQTJDO0FBSzNSLElBQU0sYUFBYSxjQUFjLHdDQUFlO0FBQ2hELElBQU0sWUFBWSxRQUFRLFVBQVU7QUFHcEMsSUFBTSxXQUFXO0FBQUEsRUFDZjtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFDQTtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFDQSxHQUFHO0FBQUEsRUFDSCxHQUFHLGVBQWUsSUFBSSxPQUFLLFFBQVEsQ0FBQyxFQUFFO0FBQ3hDO0FBRUEsSUFBTyxzQkFBUSxhQUFhO0FBQUEsRUFDMUIsT0FBTztBQUFBLElBQ0wsUUFBUSxRQUFRLFdBQVcsMkJBQTJCO0FBQUEsSUFDdEQsYUFBYTtBQUFBLElBQ2IsS0FBSztBQUFBLE1BQ0gsT0FBTyxRQUFRLFdBQVcsVUFBVTtBQUFBLE1BQ3BDLFNBQVMsQ0FBQyxJQUFJO0FBQUEsTUFDZCxVQUFVLE1BQU07QUFBQSxJQUNsQjtBQUFBLElBQ0EsZUFBZTtBQUFBLE1BQ2IsVUFBVSxDQUFDLE9BQU87QUFFaEIsZUFBTyxTQUFTLEtBQUssU0FBTyxPQUFPLE9BQU8sR0FBRyxXQUFXLE1BQU0sR0FBRyxDQUFDO0FBQUEsTUFDcEU7QUFBQSxNQUNBLFFBQVE7QUFBQSxRQUNOLFFBQVE7QUFBQSxRQUNSLGdCQUFnQjtBQUFBLE1BQ2xCO0FBQUEsSUFDRjtBQUFBLElBQ0EsUUFBUTtBQUFBLElBQ1IsUUFBUTtBQUFBLElBQ1IsV0FBVztBQUFBLEVBQ2I7QUFBQSxFQUNBLFNBQVM7QUFBQSxJQUNQLFlBQVksQ0FBQyxNQUFNO0FBQUEsRUFDckI7QUFBQSxFQUNBLFFBQVE7QUFBQSxJQUNOLE9BQU87QUFBQTtBQUFBLE1BRUwsU0FBUztBQUFBLFFBQ1A7QUFBQSxRQUNBO0FBQUEsUUFDQTtBQUFBLFFBQ0E7QUFBQSxRQUNBO0FBQUEsUUFDQTtBQUFBLFFBQ0E7QUFBQSxRQUNBO0FBQUEsUUFDQTtBQUFBLFFBQ0E7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFDRixDQUFDOyIsCiAgIm5hbWVzIjogW10KfQo=
