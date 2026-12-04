import { build } from "esbuild";
import esbuildPluginPino from "esbuild-plugin-pino";
import { createRequire } from "node:module";
globalThis.require = createRequire(import.meta.url);
await build({ entryPoints:["src/scripts/teste-whats-dayana.ts"], platform:"node", bundle:true, format:"esm", outdir:".tmp-run/out", outExtension:{".js":".mjs"}, logLevel:"error",
 external:["*.node","sharp","pdf-parse","tesseract.js","playwright","puppeteer","puppeteer-core","@napi-rs/canvas","nodemailer","googleapis","@google-cloud/*","@google/*","pg-native","handlebars"],
 plugins:[esbuildPluginPino({transports:["pino-pretty"]})],
 banner:{js:`import { createRequire as __c } from 'node:module';import __p from 'node:path';import __u from 'node:url';globalThis.require=__c(import.meta.url);globalThis.__filename=__u.fileURLToPath(import.meta.url);globalThis.__dirname=__p.dirname(globalThis.__filename);`}});
