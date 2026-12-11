import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import { builtinModules, createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import {
  WORKER_JOB_MODULES,
  verificarCargaModulosWorker,
} from "../../../api-worker/src/worker";

const thisDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(thisDir, "../../../..");
const workerDir = path.resolve(repoRoot, "artifacts/api-worker");
const bundlePath = path.resolve(workerDir, "dist/index.mjs");

const NODE_BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
]);

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("Porta efêmera indisponível")));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealth(port: number, timeoutMs = 15_000): Promise<{
  status: number;
  body: Record<string, unknown>;
}> {
  const deadline = Date.now() + timeoutMs;
  let lastErr: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/worker/status`);
      const body = (await res.json()) as Record<string, unknown>;
      return { status: res.status, body };
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error(`Health endpoint não respondeu em ${timeoutMs}ms: ${String(lastErr)}`);
}

describe("bundle de produção do api-worker no Node 24", () => {
  beforeAll(() => {
    execFileSync(process.execPath, [path.resolve(workerDir, "build.mjs")], {
      cwd: workerDir,
      stdio: "pipe",
      timeout: 60_000,
    });
  }, 60_000);

  it("declara em package.json e resolve em runtime todas as dependências externalizadas", () => {
    const pkgJson = JSON.parse(
      fs.readFileSync(path.resolve(workerDir, "package.json"), "utf8")
    ) as { dependencies?: Record<string, string> };
    const declaredDeps = new Set(Object.keys(pkgJson.dependencies ?? {}));

    const buildSource = fs.readFileSync(path.resolve(workerDir, "build.mjs"), "utf8");
    const externalBlockMatch = buildSource.match(/external\s*:\s*\[([\s\S]*?)\]/);
    expect(externalBlockMatch).not.toBeNull();
    const externalEntries = [...(externalBlockMatch?.[1] ?? "").matchAll(/["']([^"']+)["']/g)]
      .map((m) => m[1])
      .filter((entry) => !entry.includes("*"));

    const bundleCode = fs.readFileSync(bundlePath, "utf8");
    const importedExternalPkgs = new Set<string>();
    for (const match of bundleCode.matchAll(
      /^(?:import|export)\s+.*?\s+from\s+["']([^"']+)["']/gm
    )) {
      const spec = match[1];
      if (!spec.startsWith(".") && !NODE_BUILTINS.has(spec)) {
        importedExternalPkgs.add(spec);
      }
    }

    const packagesToVerify = new Set([...externalEntries, ...importedExternalPkgs]);
    expect(packagesToVerify.size).toBeGreaterThan(0);

    const workerRequire = createRequire(bundlePath);
    for (const pkg of packagesToVerify) {
      expect(
        declaredDeps.has(pkg),
        `Dependência externalizada "${pkg}" precisa estar declarada em artifacts/api-worker/package.json`
      ).toBe(true);

      const localModulePath = path.resolve(workerDir, "node_modules", ...pkg.split("/"));
      expect(
        fs.existsSync(localModulePath),
        `Dependência externalizada "${pkg}" precisa existir em artifacts/api-worker/node_modules`
      ).toBe(true);

      expect(() => workerRequire.resolve(pkg)).not.toThrow();
    }
  });

  it("cobre no smoke check todos os módulos de jobs importados por worker.ts e index.ts", () => {
    const workerSource = fs.readFileSync(path.resolve(workerDir, "src/worker.ts"), "utf8");
    const indexSource = fs.readFileSync(path.resolve(workerDir, "src/index.ts"), "utf8");
    const combined = `${workerSource}\n${indexSource}`;

    const referencedIds = new Set<string>();
    for (const match of combined.matchAll(
      /import\(\s*["']\.\.\/\.\.\/api-server\/src\/lib\/([^"']+)\.js["']/g
    )) {
      referencedIds.add(match[1]);
    }

    const registeredIds = new Set(WORKER_JOB_MODULES.map((m) => m.id));
    const missing = [...referencedIds].filter((id) => !registeredIds.has(id));
    expect(missing).toEqual([]);
  });

  it("carrega drive-watcher, verificação do certificado e todos os jobs no bundle de produção sem erro de dynamic require", () => {
    const output = execFileSync(
      process.execPath,
      ["--enable-source-maps", bundlePath, "--smoke-check"],
      {
        cwd: workerDir,
        env: {
          ...process.env,
          NODE_ENV: "production",
          DATABASE_URL: "postgres://invalid:invalid@127.0.0.1:1/invalid",
        },
        encoding: "utf8",
        timeout: 30_000,
      }
    );

    expect(output).not.toMatch(/Dynamic require of .* is not supported/i);
    expect(output).not.toMatch(/ERR_MODULE_NOT_FOUND|Cannot find (?:module|package)/i);

    const parsed = JSON.parse(output.trim().split("\n").pop() ?? "{}") as {
      ok: boolean;
      total: number;
      loaded: string[];
      failures: unknown[];
    };

    expect(parsed.ok).toBe(true);
    expect(parsed.failures).toEqual([]);
    expect(parsed.total).toBe(WORKER_JOB_MODULES.length);
    expect(parsed.loaded).toEqual(
      expect.arrayContaining([
        "secure-settings",
        "exclusividade-tarefas",
        "drive-watcher",
        "cert-source",
        "cert-expiry-alert",
        "telegram-webhook-guard",
        "device-throttle",
        "concierge-penalidade",
        "boloes-robo",
      ])
    );
  }, 30_000);

  it("sobe o bundle de produção no perfil full sem erros de dynamic require ou módulo ausente", async () => {
    const port = await getFreePort();
    const logs: string[] = [];

    const child = spawn(process.execPath, ["--enable-source-maps", bundlePath], {
      cwd: workerDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        PADAXOR_WORKER_PROFILE: "full",
        WORKER_PORT: String(port),
        DATABASE_URL: "postgres://invalid:invalid@127.0.0.1:1/invalid",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    child.stdout.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf8")));
    child.stderr.on("data", (chunk: Buffer) => logs.push(chunk.toString("utf8")));

    try {
      const health = await waitForHealth(port, 15_000);
      expect(health.status).toBe(200);
      expect(health.body.status).toBe("ok");
      expect(health.body.profile).toBe("full");

      const bootDeadline = Date.now() + 10_000;
      while (Date.now() < bootDeadline) {
        const joined = logs.join("");
        if (
          joined.includes("Worker iniciado.") &&
          joined.includes("telegram-webhook-guard: iniciado")
        ) {
          break;
        }
        await new Promise((r) => setTimeout(r, 150));
      }

      const fullLog = logs.join("");
      expect(fullLog).toContain("Worker iniciado.");
      expect(fullLog).toContain("telegram-webhook-guard: iniciado");
      expect(fullLog).not.toMatch(/Dynamic require of .* is not supported/i);
      expect(fullLog).not.toContain("esm_commonjs_dynamic_require");
      expect(fullLog).not.toMatch(/ERR_MODULE_NOT_FOUND|Cannot find (?:module|package)/i);
      expect(fullLog).not.toContain("module_unavailable");
    } finally {
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          resolve();
        }, 3_000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }, 30_000);

  it("falha o smoke check se qualquer job lançar dynamic require ou omitir exports esperados", async () => {
    const result = await verificarCargaModulosWorker([
      {
        id: "job-ok",
        boot: true,
        expectedExports: ["run"],
        load: async () => ({ run: () => undefined }),
      },
      {
        id: "job-dynamic-require",
        boot: true,
        expectedExports: ["processWatchedFolders"],
        load: async () => {
          throw new Error('Dynamic require of "events" is not supported');
        },
      },
      {
        id: "job-export-ausente",
        boot: false,
        expectedExports: ["checkCertExpiryAndAlert"],
        load: async () => ({}),
      },
    ]);

    expect(result.ok).toBe(false);
    expect(result.loaded).toEqual(["job-ok"]);
    expect(result.failures).toEqual([
      expect.objectContaining({
        id: "job-dynamic-require",
        boot: true,
        errorCategory: "esm_commonjs_dynamic_require",
      }),
      expect.objectContaining({
        id: "job-export-ausente",
        boot: false,
        errorCategory: "missing_exports",
      }),
    ]);
  });
});
