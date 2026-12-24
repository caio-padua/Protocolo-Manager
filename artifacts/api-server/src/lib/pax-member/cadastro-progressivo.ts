/**
 * PAX MEMBER — cadastro progressivo (PM-MED-01, só DEV).
 * Reaproveita `clients` (ficha única) e `lib/cadastro-titular.ts`. Tudo novo é ADITIVO e referencia clients.id.
 * Contatos adicionais NÃO são credencial: nenhuma rota de login lê estas tabelas.
 * Política (catálogos, unidades, limites, finalidades) mora no banco (tabelas pm_*), não em componente.
 * Autorização por EMPRESA x FINALIDADE x AÇÃO x CAMPO x VERSÃO DO DADO x VERSÃO DO VÍNCULO x PRAZO, com recibo e histórico só de inclusão.
 */
import { createHash, randomUUID } from "node:crypto";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";

type Linhas<T> = { rows: T[] };
type Exec = { execute: (q: SQL) => Promise<unknown> };
const ler = async <T>(x: Exec, q: SQL): Promise<T[]> => ((await x.execute(q)) as Linhas<T>).rows;

export class ErroPM extends Error { constructor(public http: number, public codigo: string, msg: string) { super(msg); } }

let pronto: Promise<void> | null = null;
export function garantirCadastroProgressivo(): Promise<void> {
  pronto ??= criar().catch((e) => { pronto = null; throw e; });
  return pronto;
}

async function criar(): Promise<void> {
  const q = (s: SQL) => db.execute(s);
  await q(sql`ALTER TABLE paxcare_vinculos ADD COLUMN IF NOT EXISTS versao INTEGER NOT NULL DEFAULT 1`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_opcoes (grupo TEXT NOT NULL, valor TEXT NOT NULL, rotulo TEXT NOT NULL, ordem INTEGER NOT NULL DEFAULT 0, ativo BOOLEAN NOT NULL DEFAULT TRUE, PRIMARY KEY (grupo, valor))`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_campos (chave TEXT PRIMARY KEY, rotulo TEXT NOT NULL, unidade_base TEXT NOT NULL, min_base NUMERIC NOT NULL, max_base NUMERIC NOT NULL, casas INTEGER NOT NULL DEFAULT 1, ativo BOOLEAN NOT NULL DEFAULT TRUE)`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_unidades (campo TEXT NOT NULL REFERENCES pm_campos(chave), unidade TEXT NOT NULL, fator NUMERIC NOT NULL, PRIMARY KEY (campo, unidade))`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_finalidades (chave TEXT PRIMARY KEY, rotulo TEXT NOT NULL, descricao TEXT NOT NULL, campos TEXT[] NOT NULL, validade_max_dias INTEGER NOT NULL, ativo BOOLEAN NOT NULL DEFAULT TRUE)`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_contatos (
    id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), tipo TEXT NOT NULL, valor TEXT NOT NULL, valor_norm TEXT NOT NULL,
    mesmo_celular BOOLEAN NOT NULL DEFAULT FALSE, verificado_em TIMESTAMPTZ, verificado_via TEXT, validade_em TIMESTAMPTZ,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), removido_em TIMESTAMPTZ,
    CONSTRAINT pm_contatos_tipo_ck CHECK (tipo IN ('email','celular','whatsapp','fixo')))`);
  await q(sql`CREATE UNIQUE INDEX IF NOT EXISTS pm_contatos_unico ON pm_contatos (client_id, tipo, valor_norm) WHERE removido_em IS NULL`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_preferencias_atendimento (
    client_id INTEGER PRIMARY KEY REFERENCES clients(id), nome_uso TEXT, idioma TEXT, canal TEXT, horario TEXT, modalidade TEXT,
    texto_ampliado BOOLEAN NOT NULL DEFAULT FALSE, interesses TEXT[] NOT NULL DEFAULT '{}', atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await q(sql`ALTER TABLE pm_preferencias_atendimento ADD COLUMN IF NOT EXISTS forma_aprender TEXT`);
  await q(sql`ALTER TABLE pm_preferencias_atendimento ADD COLUMN IF NOT EXISTS versao INTEGER NOT NULL DEFAULT 1`);
  await q(sql`ALTER TABLE pm_contatos ADD COLUMN IF NOT EXISTS versao INTEGER NOT NULL DEFAULT 1`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_rascunhos (client_id INTEGER NOT NULL REFERENCES clients(id), secao TEXT NOT NULL, dados JSONB NOT NULL, atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (client_id, secao))`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_medidas (
    id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), campo TEXT NOT NULL REFERENCES pm_campos(chave), versao INTEGER NOT NULL,
    valor_informado NUMERIC NOT NULL, unidade_informada TEXT NOT NULL, valor_base NUMERIC NOT NULL, data_medida DATE NOT NULL, origem TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), CONSTRAINT pm_medidas_origem_ck CHECK (origem IN ('relato_titular','medicao_profissional')), UNIQUE (client_id, campo, versao))`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_recibos (
    id SERIAL PRIMARY KEY, codigo TEXT NOT NULL UNIQUE, client_id INTEGER NOT NULL REFERENCES clients(id), empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    finalidade TEXT NOT NULL, campos JSONB NOT NULL, versao_vinculo INTEGER NOT NULL, expira_em TIMESTAMPTZ NOT NULL, hash TEXT NOT NULL, chave_idem TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (client_id, chave_idem))`);
  await q(sql`ALTER TABLE pm_recibos ADD COLUMN IF NOT EXISTS campos_recusados JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await q(sql`ALTER TABLE pm_recibos ADD COLUMN IF NOT EXISTS pedido_hash TEXT`);
  await q(sql`ALTER TABLE pm_finalidades ADD COLUMN IF NOT EXISTS validade_padrao_dias INTEGER NOT NULL DEFAULT 30`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_autorizacoes (
    id SERIAL PRIMARY KEY, recibo_id INTEGER NOT NULL REFERENCES pm_recibos(id), client_id INTEGER NOT NULL REFERENCES clients(id), empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    finalidade TEXT NOT NULL REFERENCES pm_finalidades(chave), acao TEXT NOT NULL DEFAULT 'ler', campo TEXT NOT NULL REFERENCES pm_campos(chave),
    versao_dado INTEGER NOT NULL, versao_vinculo INTEGER NOT NULL, expira_em TIMESTAMPTZ NOT NULL, ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), revogado_em TIMESTAMPTZ, CONSTRAINT pm_aut_acao_ck CHECK (acao IN ('ler')))`);
  await q(sql`CREATE UNIQUE INDEX IF NOT EXISTS pm_aut_ativa_unica ON pm_autorizacoes (client_id, empresa_id, finalidade, acao, campo) WHERE ativo`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_autorizacoes_hist (id SERIAL PRIMARY KEY, autorizacao_id INTEGER NOT NULL REFERENCES pm_autorizacoes(id), client_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL, evento TEXT NOT NULL, detalhe JSONB NOT NULL DEFAULT '{}'::jsonb, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  await q(sql`CREATE TABLE IF NOT EXISTS pm_leituras (id SERIAL PRIMARY KEY, client_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL, profissional_id INTEGER NOT NULL, finalidade TEXT NOT NULL, campos TEXT[] NOT NULL, em TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  // Catálogos (política no banco; ON CONFLICT DO NOTHING: nunca sobrescreve edição posterior)
  const op = (g: string, v: string, r: string, o: number) => q(sql`INSERT INTO pm_opcoes (grupo, valor, rotulo, ordem) VALUES (${g}, ${v}, ${r}, ${o}) ON CONFLICT DO NOTHING`);
  for (const [i, [v, r]] of ([["pt-BR", "Português (Brasil)"], ["en", "English"], ["es", "Español"]] as const).entries()) await op("idioma", v, r, i);
  for (const [i, [v, r]] of ([["email", "E-mail"], ["celular", "Celular (mensagem)"], ["whatsapp", "WhatsApp"]] as const).entries()) await op("canal", v, r, i);
  for (const [i, [v, r]] of ([["manha", "Manhã"], ["tarde", "Tarde"], ["noite", "Noite"]] as const).entries()) await op("horario", v, r, i);
  for (const [i, [v, r]] of ([["presencial", "Presencial"], ["online", "On-line"], ["domicilio", "Em casa"]] as const).entries()) await op("modalidade", v, r, i);
  for (const [i, [v, r]] of ([["acompanhamento_peso", "Acompanhamento de peso"], ["saude_integrativa", "Saúde integrativa"], ["odontologia_estetica", "Odontologia estética"], ["bem_estar", "Bem-estar e movimento"]] as const).entries()) await op("interesse", v, r, i);
  for (const [i, [v, r]] of ([["texto", "Texto para ler"], ["audio", "Áudio"], ["video", "Vídeo"], ["exemplos", "Exemplos do dia a dia"], ["sem_preferencia", "Sem preferência"]] as const).entries()) await op("aprender", v, r, i);
  const campo = (c: string, r: string, u: string, mn: number, mx: number, casas: number) => q(sql`INSERT INTO pm_campos (chave, rotulo, unidade_base, min_base, max_base, casas) VALUES (${c}, ${r}, ${u}, ${mn}, ${mx}, ${casas}) ON CONFLICT DO NOTHING`);
  await campo("altura", "Altura", "cm", 50, 250, 1); await campo("peso", "Peso", "kg", 2, 500, 1); await campo("cintura", "Cintura", "cm", 20, 300, 1);
  const un = (c: string, u: string, f: number) => q(sql`INSERT INTO pm_unidades (campo, unidade, fator) VALUES (${c}, ${u}, ${f}) ON CONFLICT DO NOTHING`);
  await un("altura", "cm", 1); await un("altura", "m", 100); await un("peso", "kg", 1); await un("peso", "lb", 0.45359237); await un("cintura", "cm", 1); await un("cintura", "in", 2.54);
  await q(sql`INSERT INTO pm_finalidades (chave, rotulo, descricao, campos, validade_max_dias) VALUES
    ('med_acompanhamento_corporal', 'PAX Med: acompanhamento de peso', 'A clínica lê altura, peso e cintura (com data e origem) para a consulta de acompanhamento. Não permite divulgar imagem, enviar ofertas nem treinar IA.', ARRAY['altura','peso','cintura'], 180)
    ON CONFLICT DO NOTHING`);
}

// ------------------------------------------------------------------ utilitários
const soDigitos = (v: string) => v.replace(/\D/g, "");
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 200;
export function normalizarContato(tipo: string, valor: string): { valor: string; norm: string } {
  const v = valor.trim().replace(/\s+/g, " ");
  if (tipo === "email") { if (!emailOk(v)) throw new ErroPM(400, "contato_invalido", "E-mail inválido."); return { valor: v, norm: v.toLowerCase() }; }
  const d = soDigitos(v);
  if (d.length < 10 || d.length > 15) throw new ErroPM(400, "contato_invalido", "Telefone inválido. Use código do país (se não for 55), DDD e número.");
  if (tipo === "fixo" && d.length > 13) throw new ErroPM(400, "contato_invalido", "Telefone fixo inválido.");
  return { valor: v, norm: d.startsWith("55") || d.length > 11 ? d : `55${d}` };
}
const hashCpfLeve = (s: string) => createHash("sha256").update(s).digest("hex");

// ------------------------------------------------------------------ catálogos
export async function catalogos() {
  await garantirCadastroProgressivo();
  const opcoes = await ler<{ grupo: string; valor: string; rotulo: string }>(db, sql`SELECT grupo, valor, rotulo FROM pm_opcoes WHERE ativo ORDER BY grupo, ordem`);
  const campos = await ler<{ chave: string; rotulo: string; unidade_base: string; min_base: string; max_base: string; casas: number }>(db, sql`SELECT * FROM pm_campos WHERE ativo ORDER BY chave`);
  const unidades = await ler<{ campo: string; unidade: string; fator: string }>(db, sql`SELECT campo, unidade, fator::text FROM pm_unidades ORDER BY campo, unidade`);
  const finalidades = await ler<{ chave: string; rotulo: string; descricao: string; campos: string[]; validade_max_dias: number; validade_padrao_dias: number }>(db, sql`SELECT chave, rotulo, descricao, campos, validade_max_dias, validade_padrao_dias FROM pm_finalidades WHERE ativo ORDER BY chave`);
  const por = (g: string) => opcoes.filter((o) => o.grupo === g).map((o) => ({ valor: o.valor, rotulo: o.rotulo }));
  return {
    idioma: por("idioma"), aprender: por("aprender"), canal: por("canal"), horario: por("horario"), modalidade: por("modalidade"), interesse: por("interesse"),
    campos: campos.map((c) => ({ chave: c.chave, rotulo: c.rotulo, unidadeBase: c.unidade_base, min: Number(c.min_base), max: Number(c.max_base), casas: c.casas, unidades: unidades.filter((u) => u.campo === c.chave).map((u) => u.unidade) })),
    finalidades: finalidades.map((f) => ({ chave: f.chave, rotulo: f.rotulo, descricao: f.descricao, campos: f.campos, validadeMaxDias: f.validade_max_dias, validadePadraoDias: Math.min(f.validade_padrao_dias, f.validade_max_dias) })),
  };
}

// ------------------------------------------------------------------ contatos
export async function listarContatos(clientId: number) {
  await garantirCadastroProgressivo();
  return (await ler<{ id: number; tipo: string; valor: string; mesmo_celular: boolean; verificado_em: string | null; versao: number }>(db, sql`SELECT id, tipo, valor, mesmo_celular, verificado_em, versao FROM pm_contatos WHERE client_id=${clientId} AND removido_em IS NULL ORDER BY id`))
    .map((c) => ({ id: c.id, tipo: c.tipo, valor: c.valor, mesmoCelular: c.mesmo_celular, verificado: !!c.verificado_em, versao: c.versao }));
}
export async function adicionarContato(clientId: number, b: { tipo?: unknown; valor?: unknown; mesmoCelular?: unknown }) {
  await garantirCadastroProgressivo();
  const tipo = String(b.tipo ?? "");
  if (!["email", "celular", "whatsapp", "fixo"].includes(tipo)) throw new ErroPM(400, "tipo", "Tipo de contato inválido.");
  const cli = (await ler<{ email: string | null; phone: string | null }>(db, sql`SELECT email, phone FROM clients WHERE id=${clientId} AND deleted_at IS NULL`))[0];
  if (!cli) throw new ErroPM(404, "cadastro", "Cadastro não encontrado.");
  const mesmo = b.mesmoCelular === true && tipo === "whatsapp";
  let valorEntrada = typeof b.valor === "string" ? b.valor : "";
  if (mesmo) { if (!cli.phone) throw new ErroPM(409, "sem_celular", "Informe primeiro o celular principal."); valorEntrada = cli.phone; }
  if (!valorEntrada) throw new ErroPM(400, "contato_invalido", "Informe o contato.");
  const n = normalizarContato(tipo, valorEntrada);
  if (tipo === "email" && cli.email && cli.email.toLowerCase() === n.norm) throw new ErroPM(409, "duplicado", "Este já é o seu e-mail principal.");
  const r = await ler<{ id: number }>(db, sql`INSERT INTO pm_contatos (client_id, tipo, valor, valor_norm, mesmo_celular) VALUES (${clientId}, ${tipo}, ${n.valor}, ${n.norm}, ${mesmo})
    ON CONFLICT (client_id, tipo, valor_norm) WHERE removido_em IS NULL DO NOTHING RETURNING id`);
  if (!r[0]) throw new ErroPM(409, "duplicado", "Você já cadastrou este contato.");
  return { id: r[0].id };
}
/** Edita o valor de um contato extra. Nunca vira credencial; a verificação (inexistente) volta a zero. */
export async function editarContato(clientId: number, id: number, b: { valor?: unknown; mesmoCelular?: unknown }) {
  await garantirCadastroProgressivo();
  const atual = (await ler<{ tipo: string; versao: number }>(db, sql`SELECT tipo, versao FROM pm_contatos WHERE id=${id} AND client_id=${clientId} AND removido_em IS NULL`))[0];
  if (!atual) throw new ErroPM(404, "contato", "Contato não encontrado.");
  // Edição concorrente: quem edita informa a versão que viu; versão diferente = outra aba alterou antes (nunca sobrescreve em silêncio).
  const visto = (b as { versao?: unknown }).versao;
  if (!Number.isInteger(visto)) throw new ErroPM(428, "versao_obrigatoria", "Informe a versão do contato que você está editando.");
  if (visto !== atual.versao) throw new ErroPM(409, "conflito_edicao", "Este contato foi alterado em outra aba. Recarregamos os dados; confira e edite de novo.");
  const n = normalizarContato(atual.tipo, typeof b.valor === "string" ? b.valor : "");
  const cli = (await ler<{ email: string | null }>(db, sql`SELECT email FROM clients WHERE id=${clientId}`))[0];
  if (atual.tipo === "email" && cli?.email && cli.email.toLowerCase() === n.norm) throw new ErroPM(409, "duplicado", "Este já é o seu e-mail principal.");
  try {
    const r = await ler(db, sql`UPDATE pm_contatos SET valor=${n.valor}, valor_norm=${n.norm}, mesmo_celular=FALSE, verificado_em=NULL, verificado_via=NULL, versao=versao+1 WHERE id=${id} AND client_id=${clientId} AND removido_em IS NULL AND versao=${atual.versao} RETURNING id`);
    if (!r[0]) throw new ErroPM(409, "conflito_edicao", "Este contato foi alterado em outra aba. Recarregamos os dados; confira e edite de novo.");
  } catch (e) {
    if (e instanceof ErroPM) throw e;
    if (String((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string }).code) === "23505") throw new ErroPM(409, "duplicado", "Você já cadastrou este contato.");
    throw e;
  }
  return { id };
}
export async function removerContato(clientId: number, id: number, versaoVista?: number) {
  await garantirCadastroProgressivo();
  const filtro = versaoVista === undefined ? sql`` : sql`AND versao=${versaoVista}`;
  const r = await ler(db, sql`UPDATE pm_contatos SET removido_em=NOW() WHERE id=${id} AND client_id=${clientId} AND removido_em IS NULL ${filtro} RETURNING id`);
  if (!r[0]) {
    const existe = (await ler(db, sql`SELECT 1 FROM pm_contatos WHERE id=${id} AND client_id=${clientId} AND removido_em IS NULL`))[0];
    if (existe) throw new ErroPM(409, "conflito_edicao", "Este contato foi alterado em outra aba. Recarregamos os dados; confira antes de remover.");
    throw new ErroPM(404, "contato", "Contato não encontrado.");
  }
}

// ------------------------------------------------------------------ preferências de atendimento (separadas de salvarPreferencias de ofertas)
export async function lerPreferenciasAtendimento(clientId: number) {
  await garantirCadastroProgressivo();
  const p = (await ler<any>(db, sql`SELECT * FROM pm_preferencias_atendimento WHERE client_id=${clientId}`))[0];
  return { versao: (p?.versao ?? 0) as number, nomeUso: p?.nome_uso ?? "", idioma: p?.idioma ?? "", aprender: p?.forma_aprender ?? "", canal: p?.canal ?? "", horario: p?.horario ?? "", modalidade: p?.modalidade ?? "", textoAmpliado: p?.texto_ampliado ?? false, interesses: (p?.interesses ?? []) as string[] };
}
export async function salvarPreferenciasAtendimento(clientId: number, b: Record<string, unknown>) {
  await garantirCadastroProgressivo();
  const cat = await catalogos();
  const escolha = (grupo: "idioma" | "aprender" | "canal" | "horario" | "modalidade", v: unknown): string | null => {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v !== "string" || !cat[grupo].some((o) => o.valor === v)) throw new ErroPM(400, "opcao", `Opção inválida em ${grupo}.`);
    return v;
  };
  const nome = typeof b.nomeUso === "string" ? b.nomeUso.trim().replace(/\s+/g, " ").slice(0, 80) : "";
  const interesses = Array.isArray(b.interesses) ? [...new Set(b.interesses.map(String))] : [];
  if (interesses.some((i) => !cat.interesse.some((o) => o.valor === i))) throw new ErroPM(400, "opcao", "Interesse inválido.");
  if (b.textoAmpliado !== undefined && typeof b.textoAmpliado !== "boolean") throw new ErroPM(400, "opcao", "Valor inválido em texto ampliado.");
  const v = { nome: nome || null, idioma: escolha("idioma", b.idioma), aprender: escolha("aprender", b.aprender), canal: escolha("canal", b.canal), horario: escolha("horario", b.horario), modalidade: escolha("modalidade", b.modalidade), ampliado: b.textoAmpliado === true };
  const arr = sql.raw(`ARRAY[${interesses.map((i) => `'${i.replace(/'/g, "''")}'`).join(",")}]::text[]`);
  // Edição concorrente: quem salva informa a versão que viu. Versão diferente = outra aba salvou antes; nunca sobrescreve em silêncio.
  const existe = (await ler<{ versao: number }>(db, sql`SELECT versao FROM pm_preferencias_atendimento WHERE client_id=${clientId}`))[0];
  const visto = b["versao"];
  const conflito = () => new ErroPM(409, "conflito_edicao", "Suas preferências foram alteradas em outra aba. Recarregamos os dados; confira e salve de novo.");
  if (!existe) {
    if (visto !== undefined && visto !== 0) throw conflito();
    const ins = await ler(db, sql`INSERT INTO pm_preferencias_atendimento (client_id, nome_uso, idioma, forma_aprender, canal, horario, modalidade, texto_ampliado, interesses)
      VALUES (${clientId}, ${v.nome}, ${v.idioma}, ${v.aprender}, ${v.canal}, ${v.horario}, ${v.modalidade}, ${v.ampliado}, ${arr}) ON CONFLICT (client_id) DO NOTHING RETURNING client_id`);
    if (!ins[0]) throw conflito();
  } else {
    if (!Number.isInteger(visto)) throw new ErroPM(428, "versao_obrigatoria", "Informe a versão das preferências que você está editando.");
    if (visto !== existe.versao) throw conflito();
    const up = await ler(db, sql`UPDATE pm_preferencias_atendimento SET nome_uso=${v.nome}, idioma=${v.idioma}, forma_aprender=${v.aprender}, canal=${v.canal}, horario=${v.horario}, modalidade=${v.modalidade}, texto_ampliado=${v.ampliado}, interesses=${arr}, versao=versao+1, atualizado_em=NOW() WHERE client_id=${clientId} AND versao=${existe.versao} RETURNING client_id`);
    if (!up[0]) throw conflito();
  }
  return lerPreferenciasAtendimento(clientId);
}

// ------------------------------------------------------------------ rascunho privado
const SECOES = ["identificacao", "contatos", "localizacao", "preferencias", "medidas", "progresso"] as const;
export async function lerRascunhos(clientId: number) {
  await garantirCadastroProgressivo();
  const r = await ler<{ secao: string; dados: unknown; atualizado_em: string }>(db, sql`SELECT secao, dados, atualizado_em FROM pm_rascunhos WHERE client_id=${clientId}`);
  return Object.fromEntries(r.map((x) => [x.secao, { dados: x.dados, atualizadoEm: x.atualizado_em }]));
}
export async function salvarRascunho(clientId: number, secao: string, dados: unknown) {
  await garantirCadastroProgressivo();
  if (!(SECOES as readonly string[]).includes(secao)) throw new ErroPM(400, "secao", "Seção inválida.");
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new ErroPM(400, "rascunho", "Rascunho inválido.");
  const txt = JSON.stringify(dados);
  if (txt.length > 4000) throw new ErroPM(400, "rascunho", "Rascunho grande demais.");
  await db.execute(sql`INSERT INTO pm_rascunhos (client_id, secao, dados) VALUES (${clientId}, ${secao}, ${txt}::jsonb) ON CONFLICT (client_id, secao) DO UPDATE SET dados=EXCLUDED.dados, atualizado_em=NOW()`);
}
export async function descartarRascunho(clientId: number, secao: string) {
  await garantirCadastroProgressivo();
  await db.execute(sql`DELETE FROM pm_rascunhos WHERE client_id=${clientId} AND secao=${secao}`);
}

// ------------------------------------------------------------------ medidas (histórico só de inclusão; não toca avaliação clínica)
export async function registrarMedida(clientId: number, b: { campo?: unknown; valor?: unknown; unidade?: unknown; data?: unknown }) {
  await garantirCadastroProgressivo();
  const campo = String(b.campo ?? ""); const unidade = String(b.unidade ?? "");
  const c = (await ler<{ chave: string; unidade_base: string; min_base: string; max_base: string; casas: number }>(db, sql`SELECT * FROM pm_campos WHERE chave=${campo} AND ativo`))[0];
  if (!c) throw new ErroPM(400, "campo", "Campo de medida inválido.");
  const u = (await ler<{ fator: string }>(db, sql`SELECT fator::text FROM pm_unidades WHERE campo=${campo} AND unidade=${unidade}`))[0];
  if (!u) throw new ErroPM(400, "unidade", "Unidade inválida para este campo.");
  const valor = typeof b.valor === "number" ? b.valor : Number(String(b.valor ?? "").replace(",", "."));
  if (!Number.isFinite(valor) || valor <= 0) throw new ErroPM(400, "valor", "Informe um valor numérico maior que zero.");
  const base = Math.round(valor * Number(u.fator) * 10 ** c.casas) / 10 ** c.casas;
  if (base < Number(c.min_base) || base > Number(c.max_base)) throw new ErroPM(422, "faixa", `Valor fora da faixa plausível (${c.min_base} a ${c.max_base} ${c.unidade_base}).`);
  const data = String(b.data ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data)) || new Date(data).toISOString().slice(0, 10) !== data) throw new ErroPM(400, "data", "Data inválida.");
  const hoje = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
  if (data > hoje) throw new ErroPM(422, "data", "A data da medida não pode ser futura.");
  return await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`pm_medida:${clientId}:${campo}`}))`);
    const v = Number((await ler<{ v: number }>(tx, sql`SELECT COALESCE(MAX(versao),0)+1 AS v FROM pm_medidas WHERE client_id=${clientId} AND campo=${campo}`))[0]!.v);
    await tx.execute(sql`INSERT INTO pm_medidas (client_id, campo, versao, valor_informado, unidade_informada, valor_base, data_medida, origem) VALUES (${clientId}, ${campo}, ${v}, ${valor}, ${unidade}, ${base}, ${data}, 'relato_titular')`);
    return { campo, versao: v, valorBase: base, unidadeBase: c.unidade_base };
  });
}
export async function listarMedidas(clientId: number) {
  await garantirCadastroProgressivo();
  const r = await ler<any>(db, sql`SELECT campo, versao, valor_informado::float8 AS vi, unidade_informada, valor_base::float8 AS vb, data_medida::text AS data, origem FROM pm_medidas WHERE client_id=${clientId} ORDER BY campo, versao DESC`);
  const porCampo: Record<string, any[]> = {};
  for (const m of r) (porCampo[m.campo] ??= []).push({ versao: m.versao, valor: m.vi, unidade: m.unidade_informada, valorBase: m.vb, data: m.data, origem: m.origem });
  return porCampo;
}

// ------------------------------------------------------------------ vínculo: reativar e revogar de forma atômica
/** Cria ou reativa o vínculo. Reativação sobe a versão e NÃO restaura nenhuma liberação ou autorização antiga. */
export async function vincularOuReativar(clientId: number, empresaId: number, c: { historico: boolean; exames: boolean; documentos: boolean }): Promise<{ id: number; versao: number }> {
  await garantirCadastroProgressivo();
  return await db.transaction(async (tx) => {
    const atual = (await ler<{ id: number; status: string; versao: number }>(tx, sql`SELECT id, status, versao FROM paxcare_vinculos WHERE client_id=${clientId} AND empresa_id=${empresaId} FOR UPDATE`))[0];
    if (!atual) {
      const n = (await ler<{ id: number; versao: number }>(tx, sql`INSERT INTO paxcare_vinculos (client_id, empresa_id, comp_historico, comp_exames, comp_documentos) VALUES (${clientId}, ${empresaId}, ${c.historico}, ${c.exames}, ${c.documentos})
        ON CONFLICT (client_id, empresa_id) DO UPDATE SET atualizado_em=NOW() RETURNING id, versao`))[0]!;
      return n;
    }
    if (atual.status === "ativo") {
      await tx.execute(sql`UPDATE paxcare_vinculos SET comp_historico=${c.historico}, comp_exames=${c.exames}, comp_documentos=${c.documentos}, atualizado_em=NOW() WHERE id=${atual.id}`);
      return { id: atual.id, versao: atual.versao };
    }
    await encerrarLiberacoes(tx, clientId, empresaId, "reativacao_sem_heranca");
    const r = (await ler<{ versao: number }>(tx, sql`UPDATE paxcare_vinculos SET status='ativo', revogado_em=NULL, versao=versao+1, atualizado_em=NOW(),
      comp_historico=${c.historico}, comp_exames=${c.exames}, comp_documentos=${c.documentos} WHERE id=${atual.id} RETURNING versao`))[0]!;
    return { id: atual.id, versao: r.versao };
  });
}

async function encerrarLiberacoes(tx: Exec, clientId: number, empresaId: number, motivo: string) {
  const aut = await ler<{ id: number }>(tx, sql`UPDATE pm_autorizacoes SET ativo=FALSE, revogado_em=NOW() WHERE client_id=${clientId} AND empresa_id=${empresaId} AND ativo RETURNING id`);
  for (const a of aut) await tx.execute(sql`INSERT INTO pm_autorizacoes_hist (autorizacao_id, client_id, empresa_id, evento, detalhe) VALUES (${a.id}, ${clientId}, ${empresaId}, 'revogada', ${JSON.stringify({ motivo })}::jsonb)`);
  const tem = (await ler<{ t: string | null }>(tx, sql`SELECT to_regclass('cofre_liberacao')::text AS t`))[0]?.t;
  let cofre = 0;
  if (tem) {
    const lib = await ler<{ area: string; natureza: string }>(tx, sql`UPDATE cofre_liberacao SET liberado=FALSE, updated_at=NOW() WHERE client_id=${clientId} AND empresa_id=${empresaId} AND liberado RETURNING area, natureza`);
    for (const l of lib) await tx.execute(sql`INSERT INTO cofre_liberacao_historico (client_id, empresa_id, area, natureza, liberado, por) VALUES (${clientId}, ${empresaId}, ${l.area}, ${l.natureza}, FALSE, ${`sistema:${motivo}`})`);
    cofre = lib.length;
  }
  return { autorizacoes: aut.length, cofre };
}

/** Revogação atômica por par titular/empresa: encerra o vínculo, as autorizações por campo e as liberações do cofre por categoria; sobe a versão. Outros vínculos e prontuários próprios ficam intactos. */
export async function revogarVinculoAtomico(clientId: number, vinculoId: number): Promise<{ empresaId: number; versao: number; autorizacoes: number; cofre: number } | null> {
  await garantirCadastroProgressivo();
  return await db.transaction(async (tx) => {
    const v = (await ler<{ id: number; empresa_id: number }>(tx, sql`SELECT id, empresa_id FROM paxcare_vinculos WHERE id=${vinculoId} AND client_id=${clientId} AND status='ativo' FOR UPDATE`))[0];
    if (!v) return null;
    const up = (await ler<{ versao: number }>(tx, sql`UPDATE paxcare_vinculos SET status='revogado', comp_historico=FALSE, comp_exames=FALSE, comp_documentos=FALSE, revogado_em=NOW(), atualizado_em=NOW(), versao=versao+1 WHERE id=${v.id} RETURNING versao`))[0]!;
    const enc = await encerrarLiberacoes(tx, clientId, v.empresa_id, "revogacao_vinculo");
    await tx.execute(sql`INSERT INTO paxcare_vinculos_hist (vinculo_id, acao, detalhe) VALUES (${v.id}, 'revogou', ${JSON.stringify({ ...enc, versao: up.versao })})`);
    return { empresaId: v.empresa_id, versao: up.versao, ...enc };
  });
}

// ------------------------------------------------------------------ autorizações por campo
export interface PedidoAutorizacao { empresaId: number; finalidade: string; campos: string[]; recusados?: string[]; versoesDados?: Record<string, number>; validadeDias: number; versaoVinculo: number; chaveIdem: string }
/** Impressão digital normalizada do pedido (a ordem dos campos não importa). */
export function impressaoDoPedido(clientId: number, p: PedidoAutorizacao): string {
  const campos = [...new Set(p.campos)].sort(); const recusados = [...new Set(p.recusados ?? [])].sort();
  return hashCpfLeve(JSON.stringify([clientId, p.empresaId, p.finalidade, "ler", p.validadeDias, p.versaoVinculo, campos.map((c) => [c, p.versoesDados?.[c] ?? null]), recusados]));
}
export async function conceder(clientId: number, p: PedidoAutorizacao) {
  await garantirCadastroProgressivo();
  if (!Number.isSafeInteger(p.empresaId) || p.empresaId <= 0) throw new ErroPM(400, "empresa", "Empresa inválida.");
  if (!Array.isArray(p.campos) || !Array.isArray(p.recusados ?? [])) throw new ErroPM(400, "campos", "Campos inválidos.");
  const campos = [...new Set(p.campos)].sort(); const recusados = [...new Set(p.recusados ?? [])].sort();
  if (campos.length + recusados.length === 0) throw new ErroPM(400, "campos", "Escolha ao menos uma decisão: autorizar ou recusar um campo.");
  if (campos.some((c) => recusados.includes(c))) throw new ErroPM(422, "campo_recusado", "Um campo não pode ser autorizado e recusado ao mesmo tempo.");
  if (!p.chaveIdem || p.chaveIdem.length < 8 || p.chaveIdem.length > 80) throw new ErroPM(400, "idempotencia", "Chave de repetição inválida.");
  if (!Number.isSafeInteger(p.validadeDias) || p.validadeDias < 1) throw new ErroPM(400, "prazo", "Prazo inválido.");
  const pedidoHash = impressaoDoPedido(clientId, p);
  return await db.transaction(async (tx) => {
    // 1) serializa repetições da mesma chave; 2) a chave só vale para o MESMO pedido.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`pm_idem:${clientId}:${p.chaveIdem}`}))`);
    const antigo = (await ler<{ codigo: string; campos: unknown; campos_recusados: unknown; expira_em: string; pedido_hash: string | null }>(tx, sql`SELECT codigo, campos, campos_recusados, expira_em, pedido_hash FROM pm_recibos WHERE client_id=${clientId} AND chave_idem=${p.chaveIdem}`))[0];
    if (antigo) {
      if (antigo.pedido_hash !== pedidoHash) throw new ErroPM(409, "idempotencia_conflito", "Esta chave já foi usada para um pedido diferente. Reabra a tela e confirme de novo.");
      return { recibo: antigo.codigo, campos: antigo.campos, recusados: antigo.campos_recusados, expiraEm: antigo.expira_em, repetido: true };
    }
    const v = (await ler<{ id: number; status: string; versao: number }>(tx, sql`SELECT id, status, versao FROM paxcare_vinculos WHERE client_id=${clientId} AND empresa_id=${p.empresaId} FOR UPDATE`))[0];
    if (!v || v.status !== "ativo") throw new ErroPM(409, "vinculo_inativo", "Não há vínculo ativo com esta clínica.");
    if (v.versao !== p.versaoVinculo) throw new ErroPM(409, "versao_vinculo", "O vínculo mudou. Recarregue a tela e confirme de novo.");
    const f = (await ler<{ campos: string[]; validade_max_dias: number }>(tx, sql`SELECT campos, validade_max_dias FROM pm_finalidades WHERE chave=${p.finalidade} AND ativo`))[0];
    if (!f) throw new ErroPM(400, "finalidade", "Finalidade inválida.");
    if (campos.some((c) => !f.campos.includes(c))) throw new ErroPM(422, "campo_fora_da_finalidade", "Há campo que esta finalidade não permite.");
    if (recusados.some((c) => !f.campos.includes(c))) throw new ErroPM(422, "campo_recusado", "Campo recusado inválido.");
    if (p.validadeDias > f.validade_max_dias) throw new ErroPM(422, "prazo", `O prazo máximo é ${f.validade_max_dias} dias.`);
    // Versão do dado EXATAMENTE a que o titular viu; travas na ordem fixa (alfabética), a mesma chave usada ao gravar medida.
    const itens: Array<{ campo: string; versaoDado: number }> = [];
    for (const campo of campos) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`pm_medida:${clientId}:${campo}`}))`);
      const m = (await ler<{ versao: number | null }>(tx, sql`SELECT MAX(versao) AS versao FROM pm_medidas WHERE client_id=${clientId} AND campo=${campo}`))[0];
      if (!m?.versao) throw new ErroPM(422, "sem_dado", `Registre ${campo} antes de autorizar.`);
      const visto = p.versoesDados?.[campo];
      if (!Number.isSafeInteger(visto)) throw new ErroPM(409, "versao_dado", `Falta a versão de ${campo} que você viu. Reabra a tela e confirme de novo.`);
      if (visto !== Number(m.versao)) throw new ErroPM(409, "versao_dado", `O valor de ${campo} mudou depois que você o viu. Revise o valor atual e confirme de novo.`);
      itens.push({ campo, versaoDado: Number(m.versao) });
    }
    const expira = new Date(Date.now() + p.validadeDias * 86400_000).toISOString();
    const codigo = `PMREC-${randomUUID()}`;
    const hash = hashCpfLeve(JSON.stringify({ clientId, empresaId: p.empresaId, finalidade: p.finalidade, itens, recusados, versaoVinculo: v.versao, expira }));
    const rec = (await ler<{ id: number }>(tx, sql`INSERT INTO pm_recibos (codigo, client_id, empresa_id, finalidade, campos, campos_recusados, versao_vinculo, expira_em, hash, chave_idem, pedido_hash)
      VALUES (${codigo}, ${clientId}, ${p.empresaId}, ${p.finalidade}, ${JSON.stringify(itens)}::jsonb, ${JSON.stringify(recusados)}::jsonb, ${v.versao}, ${expira}, ${hash}, ${p.chaveIdem}, ${pedidoHash}) RETURNING id`))[0]!;
    // Recusa EXPLÍCITA encerra a autorização ativa do mesmo titular/empresa/finalidade/ação/campo, na mesma transação do recibo. Omissão não toca em nada.
    const encerradas: string[] = [];
    for (const campo of recusados) {
      const enc = await ler<{ id: number }>(tx, sql`UPDATE pm_autorizacoes SET ativo=FALSE, revogado_em=NOW() WHERE client_id=${clientId} AND empresa_id=${p.empresaId} AND finalidade=${p.finalidade} AND acao='ler' AND campo=${campo} AND ativo RETURNING id`);
      for (const e of enc) await tx.execute(sql`INSERT INTO pm_autorizacoes_hist (autorizacao_id, client_id, empresa_id, evento, detalhe) VALUES (${e.id}, ${clientId}, ${p.empresaId}, 'revogada', ${JSON.stringify({ motivo: "recusa_explicita", recibo: codigo, campo })}::jsonb)`);
      if (enc.length) encerradas.push(campo);
    }
    for (const it of itens) {
      const subst = await ler<{ id: number }>(tx, sql`UPDATE pm_autorizacoes SET ativo=FALSE, revogado_em=NOW() WHERE client_id=${clientId} AND empresa_id=${p.empresaId} AND finalidade=${p.finalidade} AND acao='ler' AND campo=${it.campo} AND ativo RETURNING id`);
      for (const s of subst) await tx.execute(sql`INSERT INTO pm_autorizacoes_hist (autorizacao_id, client_id, empresa_id, evento, detalhe) VALUES (${s.id}, ${clientId}, ${p.empresaId}, 'substituida', '{}'::jsonb)`);
      const a = (await ler<{ id: number }>(tx, sql`INSERT INTO pm_autorizacoes (recibo_id, client_id, empresa_id, finalidade, campo, versao_dado, versao_vinculo, expira_em)
        VALUES (${rec.id}, ${clientId}, ${p.empresaId}, ${p.finalidade}, ${it.campo}, ${it.versaoDado}, ${v.versao}, ${expira}) RETURNING id`))[0]!;
      await tx.execute(sql`INSERT INTO pm_autorizacoes_hist (autorizacao_id, client_id, empresa_id, evento, detalhe) VALUES (${a.id}, ${clientId}, ${p.empresaId}, 'concedida', ${JSON.stringify({ recibo: codigo, versaoDado: it.versaoDado, versaoVinculo: v.versao })}::jsonb)`);
    }
    return { recibo: codigo, campos: itens, recusados, encerradas, expiraEm: expira, repetido: false };
  });
}

export async function revogarAutorizacao(clientId: number, autorizacaoId: number) {
  await garantirCadastroProgressivo();
  return await db.transaction(async (tx) => {
    const a = (await ler<{ id: number; empresa_id: number }>(tx, sql`UPDATE pm_autorizacoes SET ativo=FALSE, revogado_em=NOW() WHERE id=${autorizacaoId} AND client_id=${clientId} AND ativo RETURNING id, empresa_id`))[0];
    if (!a) throw new ErroPM(404, "autorizacao", "Autorização ativa não encontrada.");
    await tx.execute(sql`INSERT INTO pm_autorizacoes_hist (autorizacao_id, client_id, empresa_id, evento, detalhe) VALUES (${a.id}, ${clientId}, ${a.empresa_id}, 'revogada', ${JSON.stringify({ motivo: "titular" })}::jsonb)`);
    return { ok: true };
  });
}

export async function listarAutorizacoes(clientId: number) {
  await garantirCadastroProgressivo();
  const r = await ler<any>(db, sql`SELECT a.id, a.empresa_id, e.nome AS empresa, a.finalidade, a.campo, a.versao_dado, a.versao_vinculo, a.expira_em, a.ativo, a.criado_em, a.revogado_em, rc.codigo,
      (SELECT MAX(m.versao) FROM pm_medidas m WHERE m.client_id=a.client_id AND m.campo=a.campo) AS versao_atual
    FROM pm_autorizacoes a JOIN empresas e ON e.id=a.empresa_id JOIN pm_recibos rc ON rc.id=a.recibo_id WHERE a.client_id=${clientId} ORDER BY a.id DESC LIMIT 200`);
  const agora = Date.now();
  return r.map((a: any) => ({
    id: a.id, empresaId: a.empresa_id, empresa: a.empresa, finalidade: a.finalidade, campo: a.campo, versaoDado: a.versao_dado, expiraEm: a.expira_em, recibo: a.codigo,
    estado: !a.ativo ? "revogada" : new Date(a.expira_em).getTime() <= agora ? "expirada" : Number(a.versao_atual) !== a.versao_dado ? "dado_mudou" : "ativa",
    criadoEm: a.criado_em, revogadoEm: a.revogado_em,
  }));
}

export async function vinculosDoTitular(clientId: number) {
  await garantirCadastroProgressivo();
  return (await ler<any>(db, sql`SELECT v.id, v.empresa_id, e.nome, v.status, v.versao FROM paxcare_vinculos v JOIN empresas e ON e.id=v.empresa_id WHERE v.client_id=${clientId} ORDER BY v.id`))
    .map((v: any) => ({ id: v.id, empresaId: v.empresa_id, empresa: v.nome, status: v.status, versao: v.versao }));
}

// ------------------------------------------------------------------ leitura pela clínica (PAX Med)
export interface SessaoClinica { empresaId: number; profissionalId: number; empresasDoProfissional: Set<number> }
async function profissionalHabilitado(s: SessaoClinica): Promise<boolean> {
  if (!s.empresasDoProfissional.has(s.empresaId)) return false;
  const p = (await ler<{ active: boolean; professional_type: string | null; locked_until: string | null }>(db, sql`SELECT active, professional_type, locked_until FROM professionals WHERE id=${s.profissionalId}`))[0];
  return !!p && p.active === true && p.professional_type === "medico" && (!p.locked_until || new Date(p.locked_until).getTime() < Date.now());
}
export async function lerMedidasConsentidas(s: SessaoClinica, clientId: number, finalidade: string) {
  await garantirCadastroProgressivo();
  if (!(await profissionalHabilitado(s))) throw new ErroPM(403, "profissional", "Profissional não habilitado nesta clínica.");
  const f = (await ler<{ campos: string[] }>(db, sql`SELECT campos FROM pm_finalidades WHERE chave=${finalidade} AND ativo`))[0];
  if (!f) throw new ErroPM(400, "finalidade", "Finalidade inválida.");
  const v = (await ler<{ versao: number }>(db, sql`SELECT versao FROM paxcare_vinculos WHERE client_id=${clientId} AND empresa_id=${s.empresaId} AND status='ativo'`))[0];
  if (!v) throw new ErroPM(403, "sem_vinculo", "O cliente não está vinculado a esta clínica.");
  const itens = await ler<any>(db, sql`SELECT a.campo, a.versao_dado, a.expira_em, rc.codigo,
      (SELECT row_to_json(m) FROM (SELECT versao, valor_informado::float8 AS valor, unidade_informada AS unidade, valor_base::float8 AS valor_base, data_medida::text AS data, origem
         FROM pm_medidas x WHERE x.client_id=a.client_id AND x.campo=a.campo ORDER BY versao DESC LIMIT 1) m) AS atual
    FROM pm_autorizacoes a JOIN pm_recibos rc ON rc.id=a.recibo_id
    WHERE a.client_id=${clientId} AND a.empresa_id=${s.empresaId} AND a.finalidade=${finalidade} AND a.acao='ler' AND a.ativo AND a.expira_em > NOW() AND a.versao_vinculo=${v.versao}
    ORDER BY a.campo`);
  const saida = itens.filter((i: any) => f.campos.includes(i.campo)).map((i: any) => i.atual && i.atual.versao === i.versao_dado
    ? { campo: i.campo, estado: "consentido", valor: i.atual.valor, unidade: i.atual.unidade, data: i.atual.data, origem: i.atual.origem, versao: i.atual.versao, recibo: i.codigo }
    : { campo: i.campo, estado: "desatualizado", recibo: i.codigo });
  await db.execute(sql`INSERT INTO pm_leituras (client_id, empresa_id, profissional_id, finalidade, campos) VALUES (${clientId}, ${s.empresaId}, ${s.profissionalId}, ${finalidade}, ${sql.raw(`ARRAY[${saida.map((x: any) => `'${String(x.campo).replace(/[^a-z_]/g, "")}'`).join(",")}]::text[]`)})`);
  return { itens: saida };
}

// ------------------------------------------------------------------ revisão (só pede o que falta)
export async function revisao(clientId: number) {
  await garantirCadastroProgressivo();
  const c = (await ler<any>(db, sql`SELECT name, cpf, birth_date, email, phone, pais, address, complemento FROM clients WHERE id=${clientId} AND deleted_at IS NULL`))[0];
  if (!c) throw new ErroPM(404, "cadastro", "Cadastro não encontrado.");
  const [contatos, pref, medidas, rascunhos, cat] = await Promise.all([listarContatos(clientId), lerPreferenciasAtendimento(clientId), listarMedidas(clientId), lerRascunhos(clientId), catalogos()]);
  const cpfD = soDigitos(c.cpf ?? "");
  const identificacao = { nome: !!c.name && c.name.trim().length >= 3, cpf: cpfD.length === 11, nascimento: !!c.birth_date, contato: !!(c.email || c.phone) };
  const falta = (o: Record<string, boolean>) => Object.entries(o).filter(([, v]) => !v).map(([k]) => k);
  const camposMedida = cat.campos.map((k) => k.chave);
  return {
    secoes: [
      { id: "identificacao", obrigatoria: true, completa: falta(identificacao).length === 0, faltando: falta(identificacao) },
      { id: "contatos", obrigatoria: false, completa: contatos.length > 0, faltando: contatos.length ? [] : ["contato_adicional"] },
      { id: "localizacao", obrigatoria: false, completa: !!(c.pais && c.address), faltando: [!c.pais && "pais", !c.address && "endereco"].filter(Boolean) as string[] },
      { id: "preferencias", obrigatoria: false, completa: !!(pref.idioma && pref.canal && pref.horario && pref.modalidade && pref.aprender), faltando: (["idioma", "aprender", "canal", "horario", "modalidade"] as const).filter((k) => !pref[k]) },
      { id: "medidas", obrigatoria: false, completa: camposMedida.every((k) => medidas[k]?.length), faltando: camposMedida.filter((k) => !medidas[k]?.length) },
    ],
    obrigatoriasCompletas: falta(identificacao).length === 0,
    cadastro: { contatoPrincipalVerificado: false, nome: c.name, cpfMascarado: cpfD.length === 11 ? `***.${cpfD.slice(3, 6)}.${cpfD.slice(6, 9)}-**` : null, nascimento: c.birth_date, email: c.email ?? "", telefone: c.phone ?? "", pais: c.pais ?? "", endereco: c.address ?? "", complemento: c.complemento ?? "" },
    contatos, preferencias: pref, medidas, rascunhos, catalogos: cat,
    vinculos: await vinculosDoTitular(clientId), autorizacoes: await listarAutorizacoes(clientId), recusas: await listarRecusas(clientId),
  };
}

/** Campos que o titular recusou no último recibo de cada empresa/finalidade (para a tela mostrar "recusado"). */
export async function listarRecusas(clientId: number) {
  const ativos = await ler<{ empresa_id: number; finalidade: string; campo: string }>(db, sql`SELECT empresa_id, finalidade, campo FROM pm_autorizacoes WHERE client_id=${clientId} AND ativo AND expira_em > NOW()`);
  return (await ler<any>(db, sql`SELECT DISTINCT ON (empresa_id, finalidade) empresa_id, finalidade, campos_recusados, codigo, criado_em FROM pm_recibos WHERE client_id=${clientId} ORDER BY empresa_id, finalidade, id DESC`))
    .map((r: any) => ({ empresaId: r.empresa_id, finalidade: r.finalidade, campos: (r.campos_recusados as string[]).filter((c) => !ativos.some((a) => a.empresa_id === r.empresa_id && a.finalidade === r.finalidade && a.campo === c)), recibo: r.codigo }));
}
