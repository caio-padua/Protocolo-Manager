/**
 * Prova em PostgreSQL descartável (instância própria, sem rede, dados sintéticos) de que:
 * 1. DELETE /clients/:id/telegram remove o vínculo ativo e revoga link mágico e senha de
 *    validação emitidos anteriormente, preservando o histórico em telegram_inbox_messages;
 * 2. link mágico e senha de validação emitidos ANTES da desvinculação não religam o canal;
 * 3. nova ativação explícita pelo colaborador (POST /clients/:id/telegram-link ou
 *    POST /clients/:id/activate-telegram) gera credenciais novas e volta a vincular normalmente.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express from "express";
import request from "supertest";

vi.mock("../routes/collaborator", () => ({
  requireCollaborator: (req: Record<string, unknown>, _res: unknown, next: () => void) => {
    req["collaborator"] = { professionalId: 1, role: "medico" };
    next();
  },
  collaboratorGuard: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

vi.mock("../lib/email-service", () => ({
  sendTelegramOnboardingEmail: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("../lib/whatsapp", () => ({
  sendWhatsapp: vi.fn().mockResolvedValue({ sent: false, via: "link", link: "" }),
  isWhatsappConfigured: vi.fn().mockReturnValue(false),
}));

let dir = "";
let pool: { query: (q: string, v?: unknown[]) => Promise<{ rows: any[] }>; end: () => Promise<void> };
let app: express.Express;
let magic: typeof import("../lib/telegram-magic-link");
let contato: typeof import("../lib/telegram-contato");

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "pg-unlink-revoga-"));
  const data = join(dir, "data");
  execFileSync("initdb", ["-D", data, "-A", "trust", "-U", "teste"], { stdio: "ignore" });
  execFileSync(
    "pg_ctl",
    ["-D", data, "-o", `-c listen_addresses='' -k ${dir}`, "-l", join(dir, "log"), "-w", "start"],
    { stdio: "ignore" },
  );
  execFileSync("createdb", ["-h", dir, "-U", "teste", "t"], { stdio: "ignore" });
  process.env.DATABASE_URL = `postgresql://teste@/t?host=${encodeURIComponent(dir)}`;

  const dbmod = await import("@workspace/db");
  pool = dbmod.pool as unknown as typeof pool;

  await pool.query(`
    CREATE TABLE clients (
      id serial PRIMARY KEY,
      name text NOT NULL,
      cpf text,
      email text,
      phone text,
      birth_date text,
      status text NOT NULL DEFAULT 'active',
      empresa_id int,
      password_hash text,
      validation_password text,
      validation_password_sent_at timestamptz,
      telegram_chat_id text,
      telegram_vinculado_em timestamptz,
      telegram_last_test_ok boolean,
      telegram_magic_token text,
      telegram_magic_expira_em timestamptz,
      telegram_magic_usado_em timestamptz,
      deleted_at timestamptz,
      updated_at timestamptz
    )
  `);
  await pool.query(`
    CREATE TABLE telegram_inbox_messages (
      id serial PRIMARY KEY,
      empresa_id int NOT NULL,
      cliente_id int NOT NULL,
      chat_id text NOT NULL,
      texto text NOT NULL,
      direcao text NOT NULL DEFAULT 'entrada',
      recebida_em timestamptz NOT NULL DEFAULT now()
    )
  `);
  await pool.query(`
    INSERT INTO clients (id, name, cpf, email, empresa_id, status)
    VALUES (42, 'Sintetica Silva', '12345678901', 'sintetica@teste.invalid', 5, 'active')
  `);
  await pool.query(`
    INSERT INTO telegram_inbox_messages (empresa_id, cliente_id, chat_id, texto, direcao)
    VALUES (5, 42, 'chat-antigo-42', 'Mensagem historica preservada', 'entrada')
  `);

  magic = await import("../lib/telegram-magic-link");
  contato = await import("../lib/telegram-contato");
  const { default: clientsRouter } = await import("../routes/clients");

  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as { tenantContext: { empresaId: number } }).tenantContext = { empresaId: 5 };
    next();
  });
  app.use(clientsRouter);
}, 60_000);

afterAll(async () => {
  try { await pool?.end(); } catch { /* ignora */ }
  try { execFileSync("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "stop"], { stdio: "ignore" }); } catch { /* ignora */ }
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("DELETE /clients/:id/telegram — revogação de link e senha pendentes", () => {
  it("impede reativação por link ou senha antigos, preserva histórico e permite nova ativação explícita", async () => {
    // 1. Emite senha e link mágico antes da desvinculação
    const ativacao = await request(app).post("/clients/42/activate-telegram");
    expect(ativacao.status).toBe(200);
    const senhaAntiga: string = ativacao.body.code;
    expect(senhaAntiga).toBe("LVA8901");

    const linkAntesRes = await request(app).post("/clients/42/telegram-link");
    expect(linkAntesRes.status).toBe(200);
    const tokenAntigo = new URL(linkAntesRes.body.url).searchParams.get("start")!;
    expect(tokenAntigo).toBeTruthy();

    // Simula vínculo ativo (ex.: paciente vinculou pela senha, deixando o link pendente)
    await pool.query(
      `UPDATE clients SET telegram_chat_id = 'chat-antigo-42', telegram_vinculado_em = now() WHERE id = 42`,
    );

    // 2. Colaborador desvincula o Telegram
    const unlinkRes = await request(app).delete("/clients/42/telegram");
    expect(unlinkRes.status).toBe(200);
    expect(unlinkRes.body.ok).toBe(true);

    // Todos os meios de vinculação devem estar limpos no banco
    const { rows: afterUnlink } = await pool.query(
      `SELECT telegram_chat_id, telegram_vinculado_em, telegram_magic_token,
              telegram_magic_expira_em, telegram_magic_usado_em,
              validation_password, validation_password_sent_at
         FROM clients WHERE id = 42`,
    );
    expect(afterUnlink[0]).toEqual({
      telegram_chat_id: null,
      telegram_vinculado_em: null,
      telegram_magic_token: null,
      telegram_magic_expira_em: null,
      telegram_magic_usado_em: null,
      validation_password: null,
      validation_password_sent_at: null,
    });

    // Histórico de mensagens permanece intacto
    const { rows: historico } = await pool.query(
      `SELECT cliente_id, chat_id, texto FROM telegram_inbox_messages WHERE cliente_id = 42`,
    );
    expect(historico).toEqual([
      { cliente_id: 42, chat_id: "chat-antigo-42", texto: "Mensagem historica preservada" },
    ]);

    // 3. Link antigo e senha antiga NÃO religam o canal
    const tentativaLinkAntigo = await magic.consumirLinkMagico(tokenAntigo, "chat-antigo-42");
    expect(tentativaLinkAntigo).toEqual({ status: "desconhecido" });

    const tentativaSenhaAntiga = await contato.buscarCadastroPorCodigo([senhaAntiga]);
    expect(tentativaSenhaAntiga).toBeNull();

    // Reenvio de onboarding sem nova ativação explícita é recusado
    const reenvioSemAtivar = await request(app).post("/clients/42/resend-telegram-onboarding");
    expect(reenvioSemAtivar.status).toBe(422);

    // Painel de comunicação reflete estado limpo
    const commRes = await request(app).get("/clients/42/comunicacao");
    expect(commRes.status).toBe(200);
    expect(commRes.body.telegram).toMatchObject({
      vinculado: false,
      senhaGerada: false,
      senha: null,
      senhaGeradaEm: null,
    });

    // 4. Nova ativação explícita pelo colaborador volta a funcionar (link individual)
    const novoLinkRes = await request(app).post("/clients/42/telegram-link");
    expect(novoLinkRes.status).toBe(200);
    const tokenNovo = new URL(novoLinkRes.body.url).searchParams.get("start")!;
    expect(tokenNovo).not.toBe(tokenAntigo);

    // Link antigo segue inválido mesmo após emissão de novo link
    expect(await magic.consumirLinkMagico(tokenAntigo, "chat-antigo-42")).toEqual({ status: "desconhecido" });

    // Novo link vincula normalmente
    const consumoNovo = await magic.consumirLinkMagico(tokenNovo, "chat-novo-42");
    expect(consumoNovo).toMatchObject({ status: "vinculado", clienteId: 42 });

    // 5. Desvincula novamente e confirma nova ativação explícita por código de validação
    expect((await request(app).delete("/clients/42/telegram")).status).toBe(200);
    expect(await contato.buscarCadastroPorCodigo([senhaAntiga])).toBeNull();

    const reativacao = await request(app).post("/clients/42/activate-telegram");
    expect(reativacao.status).toBe(200);
    expect(await contato.buscarCadastroPorCodigo([reativacao.body.code])).toEqual({
      id: 42,
      name: "Sintetica Silva",
    });
  });
});
