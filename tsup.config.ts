import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/cli.ts"],
  format: ["esm"],
  target: "node18",
  platform: "node",
  clean: true,
  sourcemap: true,
  // DuckDB ships native prebuilt binaries; keep it external so tsup never
  // tries to bundle the .node addon.
  external: ["@duckdb/node-api", "@duckdb/node-bindings"],
  banner: {
    js: "#!/usr/bin/env node",
  },
});
