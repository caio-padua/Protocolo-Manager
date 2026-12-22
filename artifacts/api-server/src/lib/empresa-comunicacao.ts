/**
 * Canais oficiais de comunicação da EMPRESA (aba "Comunicação" do cadastro da empresa).
 * Migração aditiva e idempotente (Regra de Ouro: nunca DROP, nunca altera cliente).
 * Segredos NÃO passam por aqui: seguem nas rotas atuais da empresa; esta camada guarda só nome, número/usuário e estado.
 */
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { carregarVinculosEmpresa } from "./professional-empresas";
import {
  CANAIS, ErroCanal, canalDeNumero, canalWhatsapp, estadoDaConexao, normalizarIdentificador, normalizarTexto,
  type Canal, type EstadoConexao, type FatosConexao,
} from "./empresa-comunicacao-regras";

type Linhas<T> = { rows: T[] };
const rows = async <T>(q: ReturnType<typeof sql>): Promise<T[]> => ((await db.execute(q)) as unknown as Linhas<T>).rows;

let pronto: Promise<void> | null = null;
export function garantirCanaisEmpresa(): Promise<void> {
  pronto ??= (async () => {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS empresa_canais_comunicacao (
      id SERIAL PRIMARY KEY,
      empresa_id INTEGER NOT NULL REFERENCES empresas(id),
      canal TEXT NOT NULL,
      nome_exibicao TEXT NOT NULL DEFAULT '',
      identificador TEXT NOT NULL DEFAULT '',
      ativo BOOLEAN NOT NULL DEFAULT TRUE,
      observacao TEXT NOT NULL DEFAULT '',
      origem TEXT NOT NULL DEFAULT 'tela',
      atualizado_por TEXT,
      criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CONSTRAINT ecc_canal_ck CHECK (canal IN ('whatsapp_meta','whatsapp_api','telegram','instagram','telefone_voz')),
      CONSTRAINT ecc_empresa_canal_uq UNIQUE (empresa_id, canal))`);
    await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS ecc_identificador_unico ON empresa_canais_comunicacao (canal, identificador) WHERE ativo AND identificador <> ''`);
    // Migra o "celular oficial" que antes morava num cadastro de cliente para o canal de WhatsApp por API da empresa.
    // Só copia o número (o cadastro do cliente não é alterado) e só quando a empresa ainda não tem linha desse canal.
    await db.execute(sql`INSERT INTO empresa_canais_comunicacao (empresa_id, canal, identificador, origem)
      SELECT c.empresa_id, 'whatsapp_api',
             CASE WHEN length(regexp_replace(c.phone,'[^0-9]','','g')) IN (10,11) THEN '55' || regexp_replace(c.phone,'[^0-9]','','g')
                  ELSE regexp_replace(c.phone,'[^0-9]','','g') END,
             'migrado_celular_oficial_cliente'
        FROM clients c
       WHERE c.numero_oficial_empresa AND c.deleted_at IS NULL AND c.empresa_id IS NOT NULL
         AND length(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')) BETWEEN 10 AND 13
       ON CONFLICT (empresa_id, canal) DO NOTHING`);
  })().catch((e) => { pronto = null; throw e; });
  return pronto;
}

export interface CanalDto {
  canal: Canal;
  nomeExibicao: string; nomeAutomatico: boolean;
  identificador: string; ativo: boolean; observacao: string; gravado: boolean; origem: string | null; atualizadoEm: string | null;
  conexao: { estado: EstadoConexao; detalhe: string };
}
export interface ComunicacaoDto { empresaId: number; empresaNome: string; canais: CanalDto[] }

async function empresaNome(empresaId: number): Promise<string> {
  const e = (await rows<{ nome: string }>(sql`SELECT nome FROM empresas WHERE id=${empresaId}`))[0];
  if (!e) throw new ErroCanal(404, "empresa", "Empresa não encontrada.");
  return e.nome;
}

async function fatos(empresaId: number): Promise<FatosConexao> {
  const e = (await rows<{ wa: boolean; tg: boolean; tw: boolean }>(sql`
    SELECT (coalesce(wa_phone_number_id,'')<>'' AND coalesce(wa_token,'')<>'') AS wa,
           (coalesce(telegram_bot_token,'')<>'' AND coalesce(telegram_bot_username,'')<>'') AS tg,
           (coalesce(twilio_account_sid,'')<>'' AND coalesce(twilio_auth_token,'')<>'' AND coalesce(twilio_numero,'')<>'') AS tw
      FROM empresas WHERE id=${empresaId}`))[0];
  const ev = (await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM evolution_instancias WHERE empresa_id=${empresaId} AND coalesce(instance_name,'')<>''`))[0];
  const ig = (await rows<{ n: number }>(sql`SELECT count(*)::int AS n FROM instagram_contas WHERE empresa_id=${empresaId} AND status='conectada' AND desvinculada_em IS NULL`).catch(() => [{ n: 0 }]))[0];
  return {
    waMetaCredenciais: !!e?.wa, telegramCredenciais: !!e?.tg, twilioCredenciais: !!e?.tw,
    evolutionInstancia: (ev?.n ?? 0) > 0, instagramContaConectada: (ig?.n ?? 0) > 0,
  };
}

export async function lerComunicacao(empresaId: number): Promise<ComunicacaoDto> {
  await garantirCanaisEmpresa();
  const nome = await empresaNome(empresaId);
  const gravados = await rows<{ canal: Canal; nome_exibicao: string; identificador: string; ativo: boolean; observacao: string; origem: string; atualizado_em: string }>(sql`
    SELECT canal, nome_exibicao, identificador, ativo, observacao, origem, atualizado_em FROM empresa_canais_comunicacao WHERE empresa_id=${empresaId}`);
  const f = await fatos(empresaId);
  const porCanal = new Map(gravados.map((g) => [g.canal, g]));
  const canais = CANAIS.map((c): CanalDto => {
    const g = porCanal.get(c);
    const proprio = g?.nome_exibicao?.trim() ?? "";
    return {
      canal: c, nomeExibicao: proprio || nome, nomeAutomatico: !proprio,
      identificador: g?.identificador ?? "", ativo: g?.ativo ?? true, observacao: g?.observacao ?? "", gravado: !!g,
      origem: g?.origem ?? null, atualizadoEm: g?.atualizado_em ?? null,
      conexao: estadoDaConexao(c, f),
    };
  });
  return { empresaId, empresaNome: nome, canais };
}

export interface EntradaCanal { nomeExibicao?: unknown; identificador?: unknown; ativo?: unknown; observacao?: unknown }

export async function salvarCanal(empresaId: number, canal: Canal, entrada: EntradaCanal, por: string): Promise<ComunicacaoDto> {
  await garantirCanaisEmpresa();
  const empNome = await empresaNome(empresaId);
  const identificador = normalizarIdentificador(canal, entrada.identificador);
  let nome = normalizarTexto(entrada.nomeExibicao, 80, "O nome");
  if (nome === empNome) nome = ""; // igual ao da empresa = segue o nome da empresa automaticamente
  const observacao = normalizarTexto(entrada.observacao, 300, "A observação");
  if (typeof entrada.ativo !== "boolean") throw new ErroCanal(400, "ativo", "Informe se o canal está ligado ou desligado.");
  const ativo = entrada.ativo;

  if (identificador && ativo && canalDeNumero(canal)) {
    // O mesmo número não pode servir duas empresas: ele roteia as conversas. Dentro da mesma empresa, Meta e API podem usar o mesmo aparelho.
    const familiaWhatsapp = canalWhatsapp(canal);
    const outro = (await rows<{ empresa_id: number; nome: string }>(sql`
      SELECT e.id AS empresa_id, e.nome FROM empresa_canais_comunicacao c JOIN empresas e ON e.id = c.empresa_id
       WHERE c.identificador=${identificador} AND c.ativo AND c.empresa_id <> ${empresaId}
         AND (c.canal = ${canal} OR (${familiaWhatsapp}::boolean AND c.canal IN ('whatsapp_meta','whatsapp_api'))) LIMIT 1`))[0];
    if (outro) throw new ErroCanal(409, "numero_em_uso", "Este número já é o canal oficial de outra empresa. Cada número serve uma empresa só.");
  }
  try {
    await db.execute(sql`INSERT INTO empresa_canais_comunicacao (empresa_id, canal, nome_exibicao, identificador, ativo, observacao, origem, atualizado_por)
      VALUES (${empresaId}, ${canal}, ${nome}, ${identificador}, ${ativo}, ${observacao}, 'tela', ${por})
      ON CONFLICT (empresa_id, canal) DO UPDATE SET nome_exibicao=EXCLUDED.nome_exibicao, identificador=EXCLUDED.identificador,
        ativo=EXCLUDED.ativo, observacao=EXCLUDED.observacao, origem='tela', atualizado_por=EXCLUDED.atualizado_por, atualizado_em=NOW()`);
  } catch (e) {
    const cod = (e as { code?: string; cause?: { code?: string } }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (cod === "23505") throw new ErroCanal(409, "numero_em_uso", "Este identificador já é o canal oficial de outra empresa.");
    throw e;
  }
  return lerComunicacao(empresaId);
}

export interface EmpresaEditavel { id: number; nome: string }

/** Empresas cuja comunicação o usuário pode editar pelo menu. Dono da plataforma: clínicas ativas; demais: as vinculadas a ele. */
export async function empresasEditaveis(professionalId: number, dono: boolean): Promise<EmpresaEditavel[]> {
  if (dono) {
    return rows<EmpresaEditavel>(sql`SELECT id, nome FROM empresas
      WHERE tipo IN ('clinic','genesis_seed') AND coalesce(status,'') <> 'ARQUIVADA' AND NOT coalesce(is_platform_owner,false) AND coalesce(ativa,true)
      ORDER BY (id = 5) DESC, nome ASC`);
  }
  const v = (await carregarVinculosEmpresa(professionalId)) ?? [];
  return v.filter((x) => x.ativa).map((x) => ({ id: x.empresaId, nome: x.nome }));
}
