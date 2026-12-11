import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build as esbuild } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { rm } from "node:fs/promises";

globalThis.require = createRequire(import.meta.url);

const artifactDir = path.dirname(fileURLToPath(import.meta.url));

async function buildAll() {
  const distDir = path.resolve(artifactDir, "dist");
  await rm(distDir, { recursive: true, force: true });

  await esbuild({
    entryPoints: [path.resolve(artifactDir, "src/index.ts")],
    platform: "node",
    bundle: true,
    format: "esm",
    // O bundle ESM executa dependências CommonJS que ainda fazem require
    // dinâmico de módulos nativos do Node (por exemplo, pg → events) ou leem
    // __dirname/__filename (por exemplo, pdfkit). Tudo precisa existir em runtime.
    banner: {
      js: [
        'import { createRequire as __bannerCreateRequire } from "node:module";',
        'import __bannerPath from "node:path";',
        'import __bannerUrl from "node:url";',
        'const require = __bannerCreateRequire(import.meta.url);',
        'const __filename = __bannerUrl.fileURLToPath(import.meta.url);',
        'const __dirname = __bannerPath.dirname(__filename);',
        'globalThis.require ??= require;',
      ].join("\n"),
    },
    outdir: distDir,
    outExtension: { ".js": ".mjs" },
    logLevel: "info",
    external: [
      "*.node",
      "@replit/connectors-sdk",
      "node-cron",
      "pino",
      "@napi-rs/canvas",
      "@napi-rs/canvas-*",
    ],
    plugins: [esbuildPluginPino({ transports: [] })],
    sourcemap: true,
    minify: false,
  });
}

buildAll().catch((e) => {
  console.error(e);
  process.exit(1);
});
