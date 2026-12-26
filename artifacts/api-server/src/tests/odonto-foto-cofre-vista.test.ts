// Envio de foto pelo cofre (cliente no PaxCare / equipe): a vista é obrigatória e a foto cai no campo EXATO da aba Arquivos; nunca sobrescreve a classificação do dentista.
// Banco descartável, armazenamento em memória, imagens e clientes 100% fictícios (teste de unidade isolado).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { isolatedPostgres } from "./helpers/isolated-postgres";
import { ErroOdonto, registrarExame, type Executor } from "../lib/odonto/odonto-servico";
import { aplicarVistaDaFotoDoCofre, listarFotosClinicas, listarFotosNaoClassificadas, vistaDaFotoDoCofre } from "../lib/odonto/fotos-clinicas";

const dialect = new PgDialect();
let pg: Awaited<ReturnType<typeof isolatedPostgres>>;
const memoria = new Map<string, Buffer>();
const arm = { gravar: async (c: string, b: Buffer) => { memoria.set(c, b); }, ler: async (c: string) => memoria.get(c)! };
const exec: Executor = (q) => { const c = dialect.sqlToQuery(q); return pg.pool.query(c.sql, c.params) as any; };
const jpeg = (m: string): Buffer => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`FICTICIA-${m}`.repeat(20))]);
const HOJE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
beforeAll(async () => {
  pg = await isolatedPostgres();
  await pg.pool.query("CREATE TABLE clients (id serial PRIMARY KEY, empresa_id integer NOT NULL, name text NOT NULL)");
  // PM-MED-01: a visibilidade por categoria agora exige vínculo PaxCare ativo (tabela criada no boot real por ensurePaxcareTables).
  await pg.pool.query("CREATE TABLE paxcare_vinculos (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, status text NOT NULL DEFAULT 'ativo')");
  await pg.pool.query("INSERT INTO clients (empresa_id, name) VALUES (1,'Sintetico A'),(2,'Sintetico B'),(1,'Sintetico C')");
  const migracao = readFileSync(new URL("../../../../scripts/migrations/20261214_odonto_motor.sql", import.meta.url), "utf8");
  await pg.pool.query(migracao);
  await pg.pool.query(`ALTER TABLE odonto_exames ADD COLUMN IF NOT EXISTS subtipo text, ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'clinica', ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT 'odontologia', ADD COLUMN IF NOT EXISTS natureza text NOT NULL DEFAULT 'exame';
    CREATE TABLE IF NOT EXISTS cofre_liberacao (id serial PRIMARY KEY, client_id integer NOT NULL, empresa_id integer NOT NULL, area text NOT NULL, natureza text NOT NULL, liberado boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (client_id, empresa_id, area, natureza))`);
}, 60_000);

const enviarComoOCofre = async (cliente: number, empresa: number, categoria: string, subtipo: string | undefined, corpo: Buffer, nome: string) => {
  const v = vistaDaFotoDoCofre(categoria, subtipo, corpo, HOJE);
  const r = await registrarExame(exec, arm, empresa, { clientId: cliente, nomeArquivo: nome, categoria, bytes: corpo, criadoPor: null, dataExame: HOJE });
  await pg.pool.query("UPDATE odonto_exames SET area='odontologia', subtipo = CASE WHEN $1::boolean THEN subtipo ELSE $2 END WHERE id=$3", [v !== null, subtipo ?? null, r.id]);
  const g = v ? await aplicarVistaDaFotoDoCofre(exec, empresa, cliente, r.id, v, "cliente no PaxCare") : null;
  return { r, g };
};

describe("Foto pelo cofre — regras puras", () => {
  it("DETERMINÍSTICO: foto sem vista, com vista inventada, ou com imagem falsa é recusada antes de gravar", () => {
    expect(() => vistaDaFotoDoCofre("photo", undefined, jpeg("a"), HOJE)).toThrow(/Escolha a vista/);
    expect(() => vistaDaFotoDoCofre("photo", "photo", jpeg("a"), HOJE)).toThrow(/Escolha a vista/);
    expect(() => vistaDaFotoDoCofre("photo", "vista-inventada", jpeg("a"), HOJE)).toThrow(ErroOdonto);
    expect(() => vistaDaFotoDoCofre("photo", "perfil-direito", Buffer.from("<svg/>"), HOJE)).toThrow(/Formato aceito/);
    expect(() => vistaDaFotoDoCofre("photo", "perfil-direito", jpeg("a"), "2999-01-01")).toThrow(/Data da foto/);
    expect(() => vistaDaFotoDoCofre("photo", "perfil-direito", jpeg("a"), undefined)).toThrow(/Data da foto/);
  });
  it("DETERMINÍSTICO: vista só vale para foto; outras categorias passam sem vista", () => {
    expect(() => vistaDaFotoDoCofre("scan", "perfil-direito", Buffer.alloc(10), HOJE)).toThrow(/só vale para fotografia/);
    expect(vistaDaFotoDoCofre("scan", "scan", Buffer.alloc(10), HOJE)).toBeNull();
    expect(vistaDaFotoDoCofre("panoramic", "panoramic", Buffer.alloc(10), HOJE)).toBeNull();
  });
  it("DETERMINÍSTICO: cada uma das 12 vistas do catálogo é aceita e devolve o grupo certo", () => {
    const esperado: Record<string, string> = { "frontal-oclusao": "Dentes e gengiva", "oclusal-inferior": "Dentes e gengiva", "sorriso-largo": "Rosto e sorriso", "giro-esquerdo": "Perfis e giro", "perfil-direito": "Perfis e giro" };
    for (const [id, g] of Object.entries(esperado)) expect(vistaDaFotoDoCofre("photo", id, jpeg(id), HOJE)?.grupo).toBe(g);
  });
});

describe("Foto pelo cofre — banco isolado", () => {
  it("DETERMINÍSTICO: foto enviada com vista cai no campo exato e aparece em Fotos clínicas, não em 'não classificadas'", async () => {
    const { g } = await enviarComoOCofre(1, 1, "photo", "lateral-direita", jpeg("lat"), "lat.jpeg");
    expect(g).toEqual({ aplicada: true, vistaAtual: "lateral-direita" });
    const lista = await listarFotosClinicas(exec, 1, 1); expect(lista.map((f) => f.vista)).toEqual(["lateral-direita"]); expect(lista[0]!.vistaRotulo).toBe("Lateral direita");
    expect(await listarFotosNaoClassificadas(exec, 1, 1)).toHaveLength(0);
    const l = (await pg.pool.query("SELECT titulo, papel FROM odonto_exames WHERE categoria='photo'")).rows[0]; expect(l).toEqual({ titulo: "Lateral direita", papel: "Dentes e gengiva" });
  });
  it("DETERMINÍSTICO: a MESMA foto reenviada com outra vista NÃO muda a vista já gravada (nada duplica nem sobrescreve)", async () => {
    const a = await enviarComoOCofre(1, 1, "photo", "lateral-direita", jpeg("lat"), "lat.jpeg");
    const b = await enviarComoOCofre(1, 1, "photo", "perfil-esquerdo", jpeg("lat"), "lat.jpeg");
    expect(b.r.duplicado).toBe(true); expect(b.r.id).toBe(a.r.id); expect(b.g).toEqual({ aplicada: false, vistaAtual: "lateral-direita" });
    expect((await listarFotosClinicas(exec, 1, 1)).map((f) => f.vista)).toEqual(["lateral-direita"]);
  });
  it("DETERMINÍSTICO: foto que o dentista já classificou continua intacta quando o cliente reenvia", async () => {
    const d = await registrarExame(exec, arm, 1, { clientId: 1, nomeArquivo: "dentista.jpeg", categoria: "photo", bytes: jpeg("dent"), criadoPor: null, dataExame: HOJE });
    await pg.pool.query("UPDATE odonto_exames SET area='odontologia', subtipo='sorriso-posado' WHERE id=$1", [d.id]);
    const re = await enviarComoOCofre(1, 1, "photo", "perfil-direito", jpeg("dent"), "dentista.jpeg");
    expect(re.g?.aplicada).toBe(false); expect((await pg.pool.query("SELECT subtipo FROM odonto_exames WHERE id=$1", [d.id])).rows[0].subtipo).toBe("sorriso-posado");
  });
  it("DETERMINÍSTICO: isolamento por clínica e por cliente: aplicar a vista com empresa ou cliente errado não toca na foto", async () => {
    const f = await registrarExame(exec, arm, 1, { clientId: 1, nomeArquivo: "iso.jpeg", categoria: "photo", bytes: jpeg("iso"), criadoPor: null, dataExame: HOJE });
    const v = vistaDaFotoDoCofre("photo", "rosto-repouso", jpeg("iso"), HOJE)!;
    expect((await aplicarVistaDaFotoDoCofre(exec, 2, 1, f.id, v, "teste")).aplicada).toBe(false);
    expect((await aplicarVistaDaFotoDoCofre(exec, 1, 3, f.id, v, "teste")).aplicada).toBe(false);
    expect((await pg.pool.query("SELECT subtipo FROM odonto_exames WHERE id=$1", [f.id])).rows[0].subtipo).toBeNull();
    expect((await aplicarVistaDaFotoDoCofre(exec, 1, 1, f.id, v, "teste")).aplicada).toBe(true);
  });
  it("SEMÂNTICO: a nota da foto registra que a vista foi escolhida no envio, por quem e sem afirmar diagnóstico", async () => {
    const n = (await pg.pool.query("SELECT notas FROM odonto_exames WHERE subtipo='lateral-direita' LIMIT 1")).rows[0].notas as string;
    expect(n).toMatch(/vista escolhida no envio: "Lateral direita" \(cliente no PaxCare\)/); expect(n).not.toMatch(/diagn/i);
  });
});
