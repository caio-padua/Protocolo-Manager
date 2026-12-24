// PX-ODONTO-08-R3 — CÓPIA CONGELADA do manifesto.ts como estava ao fim do E1 (antes do R3). NÃO EDITAR.
// Serve só aos testes: prova que o perfil LEGADO do código novo gera o MESMO selo e as MESMAS verificações que o E1 gerava, sobre os mesmos dados.
// Única diferença de import: caminhos relativos ajustados à pasta de testes. A leitura de GLB usada aqui é a atual (o R3 corrigiu o bug do GLB).
// PX-ODONTO-08 (E1), item 4: MANIFESTO ÚNICO VERSIONADO por clínica + ordem + dente (FDI). Liga 4 STL, 2 GLB e 3 papéis de IA, tudo CALCULADO PELO SERVIDOR:
//   STL1 original da arcada | STL2 superfícies de estudo | STL3 projeto individual do dente | STL4 peça de estudo e fabricação
//   GLB1 cockpit leve da arcada | GLB2 plano de tratamento em camadas (prévia visual, nunca fabricação)
//   papéis: visão, projeto e auditoria (as 3 IAs), referenciados por papel + hash da saída que o PRÓPRIO servidor gravou ao executar.
// O navegador só aponta os arquivos (ids). Hash, geometria, margem, proveniência, peça ativa e saídas de IA são lidos e recalculados aqui.
// Nenhum campo "confirmado" ou "aprovado" de quem envia entra no cálculo (corpo fechado: campo desconhecido é recusado).
// A saída (conferirSaida) relê tudo de novo: arquivo trocado, dente diferente, peça em nova versão, IA ausente ou só dublê bloqueiam a saída INTEIRA.
import { sql } from "drizzle-orm";
import { ErroOdonto, exigirCliente, sha256Hex, type ArmazenamentoOdonto, type Executor } from "../../lib/odonto/odonto-servico";
import { validarStlParaGravacao } from "../../lib/odonto/stl-sem-cor";
import { lerGlb } from "../../lib/odonto/glb-leitura";
import { medirMargem, triangulosDoStl, type MedidaMargem } from "../../lib/odonto/espessura-stl";
import { visivelParaEmpresa } from "../../lib/exames-cofre/visibilidade";
import { PAPEIS_IA, type PapelIA, type ResultadoExecucao } from "../../lib/odonto-ia/contratos";

export const SLOTS_STL = ["stl1", "stl2", "stl3", "stl4"] as const;
export const SLOTS_GLB = ["glb1", "glb2"] as const;
export const SLOTS = [...SLOTS_STL, ...SLOTS_GLB] as const;
export type SlotChave = (typeof SLOTS)[number];
export const ROTULO_SLOT: Readonly<Record<SlotChave, string>> = {
  stl1: "STL1 original da arcada", stl2: "STL2 superfícies de estudo", stl3: "STL3 projeto individual do dente", stl4: "STL4 peça de estudo e fabricação",
  glb1: "GLB1 cockpit leve da arcada", glb2: "GLB2 plano de tratamento em camadas (prévia visual)",
};
const PARAMETROS = ["tolerancia_escala_mm", "tolerancia_posicao_mm", "tolerancia_arcada_mm", "tolerancia_glb_mm", "dimensao_maior_eixo_minima_mm", "dimensao_maior_eixo_maxima_mm",
  "volume_minimo_mm3", "margem_lente_minima_mm", "margem_grade_amostras", "margem_amostras_minimas", "glb_unidade_para_mm", "glb2_camadas_minimas", "aceita_duble_homologacao"] as const;
type Params = Record<(typeof PARAMETROS)[number], number>;

const inteiroPos = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const fdiOk = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 11 && v <= 85;
const fmt = (n: number) => n.toFixed(3).replace(".", ",");
type V3 = [number, number, number];

/** JSON com chaves em ordem: a mesma coisa sempre gera os mesmos bytes (e portanto o mesmo hash). */
export function jsonCanonico(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(",")}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonico(o[k])}`).join(",")}}`;
}
const hashDe = (v: unknown): string => sha256Hex(Buffer.from(jsonCanonico(v), "utf8"));

// ---------- saída das IAs gravada pelo servidor (papel + hash canônico da saída) ----------
export async function registrarSaidaIA(exec: Executor, empresaId: number, casoChave: string, papel: PapelIA, r: Extract<ResultadoExecucao, { estado: "executado" }>): Promise<{ id: number; saidaSha256: string }> {
  const saidaSha256 = hashDe(r.saida);
  const ins = await exec(sql`INSERT INTO odonto_ia_saidas (empresa_id, caso_chave, papel, saida, saida_sha256, provedor_identificacao, duble, fdis)
    VALUES (${empresaId}, ${casoChave}, ${papel}, ${JSON.stringify(r.saida)}::jsonb, ${saidaSha256}, ${r.provedor.identificacao}, ${r.provedor.duble}, ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(r.fdiAutorizados ?? [])}::jsonb)::int)) RETURNING id`);
  return { id: Number(ins.rows[0].id), saidaSha256 };
}

// ---------- leitura do estado atual (tudo relido e recalculado) ----------
interface SlotLido {
  chave: SlotChave; id: number; exameId: number | null; nome: string | null; sha256Registrado: string | null; sha256: string | null; bytes: number | null; erro: "nao_encontrado" | "indisponivel" | null;
  tipo: "stl" | "glb"; valido: boolean; motivo: string | null;
  triangulos?: number; caixaMm?: { min: V3; max: V3 }; dimensoesMm?: V3; volumeMm3?: number;
  camadas?: string[]; caixaGlbMm?: { min: V3; max: V3 } | null; temTransformacao?: boolean; margem?: MedidaMargem;
}
type PapelLido = { estado: "ausente" } | { estado: "presente"; saidaSha256: string; gravadoSha256: string; provedor: string; duble: boolean; fdis: number[] };
type PecaLida = { estado: "sem_ordem" } | { estado: "ordem_ambigua"; casos: number } | { estado: "na_ordem"; casoId: number; versao: number; sha256: string } | { estado: "fora_da_ordem"; fdisDaOrdem: number[] };
interface Entrada { clientId: number; ordemRef: string; fdi: number; slots: Record<SlotChave, number> }
interface Estado extends Entrada { lidos: Record<SlotChave, SlotLido>; papeis: Record<PapelIA, PapelLido>; peca: PecaLida; params: Params }
export interface Verificacao { codigo: string; ok: boolean | null; detalhe: string }

async function carregarParametros(exec: Executor): Promise<Params> {
  const r = await exec(sql`SELECT chave, valor::float8 AS valor FROM odonto_manifesto_parametros WHERE ativo`);
  const m = new Map<string, number>(r.rows.map((x) => [String(x.chave), Number(x.valor)]));
  const faltam = PARAMETROS.filter((k) => !m.has(k));
  if (faltam.length) throw new ErroOdonto(500, `Parâmetro do manifesto ausente ou desativado: ${faltam.join(", ")}. Nada foi calculado.`);
  return Object.fromEntries(PARAMETROS.map((k) => [k, m.get(k)!])) as Params;
}

async function lerSlot(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, clientId: number, chave: SlotChave, id: number, p: Params): Promise<SlotLido> {
  const tipo = (SLOTS_GLB as readonly string[]).includes(chave) ? "glb" : "stl";
  const base: SlotLido = { chave, id, exameId: null, nome: null, sha256Registrado: null, sha256: null, bytes: null, erro: null, tipo, valido: false, motivo: null };
  const r = tipo === "stl"
    ? await exec(sql`SELECT x.id AS exame_id, x.nome_arquivo AS nome, x.storage_path, x.sha256 FROM odonto_exames x WHERE x.id = ${id} AND x.empresa_id = ${empresaId} AND x.client_id = ${clientId} AND ${visivelParaEmpresa("x", empresaId)} LIMIT 1`)
    : await exec(sql`SELECT r.exame_id, r.tipo || ' #' || r.id AS nome, r.storage_path, r.sha256 FROM odonto_resultados_3d r JOIN odonto_exames x ON x.id = r.exame_id
        WHERE r.id = ${id} AND r.empresa_id = ${empresaId} AND r.tipo = 'glb' AND x.empresa_id = ${empresaId} AND x.client_id = ${clientId} LIMIT 1`);
  const l = r.rows[0];
  if (!l) return { ...base, erro: "nao_encontrado", motivo: "não encontrado nesta clínica para este cliente" };
  const lido = { ...base, exameId: Number(l.exame_id), nome: String(l.nome), sha256Registrado: String(l.sha256) };
  let bytes: Buffer;
  try { bytes = await arm.ler(String(l.storage_path)); } catch { return { ...lido, erro: "indisponivel", motivo: "arquivo indisponível no armazenamento" }; }
  const comHash = { ...lido, sha256: sha256Hex(bytes), bytes: bytes.length };
  if (tipo === "stl") {
    const v = validarStlParaGravacao(bytes), g = v.inspecao.geometria;
    const geo = g ? { triangulos: v.inspecao.triangulos, caixaMm: g.caixaMm, dimensoesMm: g.dimensoesMm, volumeMm3: g.volumeMm3 } : {};
    if (!v.ok) return { ...comHash, ...geo, motivo: v.mensagem };
    const s: SlotLido = { ...comHash, ...geo, valido: true };
    if (chave === "stl4") {
      const tri = triangulosDoStl(bytes);
      s.margem = tri ? medirMargem(tri, p.margem_grade_amostras) : { medidaMm: null, espessuraMinimaMm: null, espessuraMaximaMm: null, eixo: null, amostrasValidas: 0, amostrasBorda: 0, amostrasDescartadas: 0, motivo: "triângulos ilegíveis" };
    }
    return s;
  }
  const g = lerGlb(bytes), f = p.glb_unidade_para_mm;
  const caixaGlbMm = g.caixa ? { min: g.caixa.min.map((x) => x * f) as V3, max: g.caixa.max.map((x) => x * f) as V3 } : null;
  return { ...comHash, valido: g.valido, motivo: g.motivo, camadas: g.camadas, caixaGlbMm, temTransformacao: g.temTransformacao };
}

async function lerPapeis(exec: Executor, empresaId: number, ordemRef: string): Promise<Record<PapelIA, PapelLido>> {
  const r = await exec(sql`SELECT DISTINCT ON (papel) papel, saida, saida_sha256, provedor_identificacao, duble, fdis FROM odonto_ia_saidas WHERE empresa_id = ${empresaId} AND caso_chave = ${ordemRef} ORDER BY papel, id DESC`);
  const out = Object.fromEntries(PAPEIS_IA.map((p) => [p, { estado: "ausente" } as PapelLido])) as Record<PapelIA, PapelLido>;
  for (const x of r.rows) out[x.papel as PapelIA] = { estado: "presente", saidaSha256: hashDe(x.saida), gravadoSha256: String(x.saida_sha256), provedor: String(x.provedor_identificacao), duble: Boolean(x.duble), fdis: (x.fdis as number[]).map(Number) };
  return out;
}

async function lerPeca(exec: Executor, empresaId: number, ordemRef: string, fdi: number): Promise<PecaLida> {
  const c = await exec(sql`SELECT id FROM protetico_casos WHERE clinica_empresa_id = ${empresaId} AND ordem_ref = ${ordemRef} ORDER BY id`);
  if (!c.rows[0]) return { estado: "sem_ordem" };
  if (c.rows.length > 1) return { estado: "ordem_ambigua", casos: c.rows.length }; // mesma ordem enviada a mais de um laboratório: não há "a" peça ativa
  const p = await exec(sql`SELECT DISTINCT ON (fdi) fdi, versao, arquivo_sha256 FROM protetico_caso_pecas WHERE caso_id = ${Number(c.rows[0].id)} ORDER BY fdi, versao DESC`);
  const a = p.rows.find((x) => Number(x.fdi) === fdi);
  return a ? { estado: "na_ordem", casoId: Number(c.rows[0].id), versao: Number(a.versao), sha256: String(a.arquivo_sha256) } : { estado: "fora_da_ordem", fdisDaOrdem: p.rows.map((x) => Number(x.fdi)).sort((x, y) => x - y) };
}

async function coletarEstado(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, e: Entrada): Promise<Estado> {
  const params = await carregarParametros(exec);
  const lidos = {} as Record<SlotChave, SlotLido>;
  for (const k of SLOTS) lidos[k] = await lerSlot(exec, arm, empresaId, e.clientId, k, e.slots[k], params);
  return { ...e, lidos, papeis: await lerPapeis(exec, empresaId, e.ordemRef), peca: await lerPeca(exec, empresaId, e.ordemRef, e.fdi), params };
}

// ---------- verificações (posição, escala, orientação, proveniência, margem, peça ativa, papéis) ----------
const centro = (c: { min: V3; max: V3 }): V3 => [(c.min[0] + c.max[0]) / 2, (c.min[1] + c.max[1]) / 2, (c.min[2] + c.max[2]) / 2];
const dentroDaCaixa = (c: V3, cx: { min: V3; max: V3 }, tol: number) => [0, 1, 2].every((k) => c[k]! >= cx.min[k]! - tol && c[k]! <= cx.max[k]! + tol);

function avaliar(s: Estado): Verificacao[] {
  const v: Verificacao[] = [], p = s.params;
  const ver = (codigo: string, ok: boolean | null, detalhe: string) => { v.push({ codigo, ok, detalhe }); };
  for (const k of SLOTS) {
    const l = s.lidos[k];
    ver(`arquivo_${k}`, l.erro === null, l.erro === null ? `${ROTULO_SLOT[k]}: relido do armazenamento (${l.bytes} bytes).` : `${ROTULO_SLOT[k]}: ${l.motivo}.`);
    if (l.erro !== null) continue;
    ver(`hash_${k}`, l.sha256 === l.sha256Registrado, l.sha256 === l.sha256Registrado ? `${ROTULO_SLOT[k]}: o hash recalculado confere com o registro.` : `${ROTULO_SLOT[k]}: o hash recalculado (${l.sha256!.slice(0, 12)}) é DIFERENTE do registrado (${l.sha256Registrado!.slice(0, 12)}): arquivo trocado.`);
    ver(`${l.tipo}_${k}`, l.valido, l.valido ? `${ROTULO_SLOT[k]}: ${l.tipo === "stl" ? `${l.triangulos} triângulos, geometria válida` : `${l.camadas!.length} camadas, caixa lida`}.` : `${ROTULO_SLOT[k]}: ${l.motivo}.`);
  }
  const lidosOk = SLOTS.filter((k) => s.lidos[k].erro === null);
  const hashes = lidosOk.map((k) => s.lidos[k].sha256);
  ver("arquivos_distintos", new Set(hashes).size === hashes.length, new Set(hashes).size === hashes.length ? "Os seis arquivos são distintos." : "Dois ou mais slots apontam para o MESMO conteúdo: cada etapa precisa do seu próprio arquivo.");
  const exStl = new Set(SLOTS_STL.map((k) => s.lidos[k].exameId));
  for (const k of SLOTS_GLB) ver(`proveniencia_${k}`, s.lidos[k].exameId !== null && exStl.has(s.lidos[k].exameId), `${ROTULO_SLOT[k]} precisa derivar de um dos quatro STL deste manifesto (proveniência por vínculo de exame).`);
  if (s.lidos.glb2.valido) ver("glb2_camadas", s.lidos.glb2.camadas!.length >= p.glb2_camadas_minimas, `${s.lidos.glb2.camadas!.length} camada(s); mínimo ${p.glb2_camadas_minimas}.`);
  for (const k of SLOTS_GLB) if (s.lidos[k].valido) ver(`glb_sem_transformacao_${k}`, !s.lidos[k].temTransformacao, s.lidos[k].temTransformacao ? `${ROTULO_SLOT[k]} tem nós com matriz, translação, rotação ou escala: a posição não pode ser verificada no servidor.` : `${ROTULO_SLOT[k]}: sem transformação nos nós, posição verificável.`);

  const g = (k: SlotChave) => (s.lidos[k].valido && s.lidos[k].caixaMm ? s.lidos[k] : null);
  const [s1, s2, s3, s4] = [g("stl1"), g("stl2"), g("stl3"), g("stl4")];
  for (const [k, l] of [["stl3", s3], ["stl4", s4]] as const) {
    if (!l) { ver(`dimensao_${k}`, false, `Não medido: ${ROTULO_SLOT[k]} ausente ou inválido.`); ver(`normais_${k}`, false, `Não medido: ${ROTULO_SLOT[k]} ausente ou inválido.`); continue; }
    const maior = Math.max(...l.dimensoesMm!);
    ver(`dimensao_${k}`, maior >= p.dimensao_maior_eixo_minima_mm && maior <= p.dimensao_maior_eixo_maxima_mm, `Maior eixo de ${ROTULO_SLOT[k]}: ${fmt(maior)} mm (aceito de ${fmt(p.dimensao_maior_eixo_minima_mm)} a ${fmt(p.dimensao_maior_eixo_maxima_mm)} mm).`);
    ver(`normais_${k}`, l.volumeMm3! >= p.volume_minimo_mm3, `Volume com sinal de ${ROTULO_SLOT[k]}: ${fmt(l.volumeMm3!)} mm3 (mínimo ${fmt(p.volume_minimo_mm3)}); negativo = normais para dentro (peça invertida).`);
  }
  if (s3 && s4) {
    const d3 = s3.dimensoesMm!, d4 = s4.dimensoesMm!;
    const difEscala = Math.max(...[0, 1, 2].map((k) => Math.abs(d3[k]! - d4[k]!)));
    ver("escala_stl4_vs_stl3", difEscala <= p.tolerancia_escala_mm, `Maior diferença de dimensão entre STL3 e STL4: ${fmt(difEscala)} mm (limite ${fmt(p.tolerancia_escala_mm)}).`);
    const trocou = [[0, 1], [0, 2], [1, 2]].filter(([i, j]) => Math.abs(d3[i!]! - d3[j!]!) > p.tolerancia_escala_mm && Math.sign(d3[i!]! - d3[j!]!) !== Math.sign(d4[i!]! - d4[j!]!));
    ver("orientacao_stl4_vs_stl3", trocou.length === 0, trocou.length === 0 ? "A ordem dos eixos (qual é o maior e o menor) é a mesma no projeto e na peça." : `Eixos trocados entre projeto e peça (${trocou.map(([i, j]) => `${"XYZ"[i!]}/${"XYZ"[j!]}`).join(", ")}): a peça está girada.`);
    const c3 = centro(s3.caixaMm!), c4 = centro(s4.caixaMm!), dist = Math.hypot(c3[0] - c4[0], c3[1] - c4[1], c3[2] - c4[2]);
    ver("posicao_stl4_vs_stl3", dist <= p.tolerancia_posicao_mm, `Distância entre os centros de STL3 e STL4: ${fmt(dist)} mm (limite ${fmt(p.tolerancia_posicao_mm)}).`);
  } else for (const c of ["escala_stl4_vs_stl3", "orientacao_stl4_vs_stl3", "posicao_stl4_vs_stl3"]) ver(c, false, "Não medido: STL3 e STL4 precisam estar presentes e válidos.");
  for (const [k, l] of [["stl2", s2], ["stl3", s3], ["stl4", s4]] as const) {
    if (!s1 || !l) { ver(`na_arcada_${k}`, false, `Não medido: STL1 e ${ROTULO_SLOT[k]} precisam estar presentes e válidos.`); continue; }
    ver(`na_arcada_${k}`, dentroDaCaixa(centro(l.caixaMm!), s1.caixaMm!, p.tolerancia_arcada_mm), `${ROTULO_SLOT[k]}: centro ${dentroDaCaixa(centro(l.caixaMm!), s1.caixaMm!, p.tolerancia_arcada_mm) ? "dentro" : "FORA"} da caixa da arcada original (folga ${fmt(p.tolerancia_arcada_mm)} mm).`);
  }
  const [b1, b2] = [s.lidos.glb1, s.lidos.glb2];
  if (s1 && b1.valido && b1.caixaGlbMm) {
    const dif = Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(b1.caixaGlbMm!.min[k]! - s1.caixaMm!.min[k]!), Math.abs(b1.caixaGlbMm!.max[k]! - s1.caixaMm!.max[k]!)]));
    ver("glb1_vs_stl1", dif <= p.tolerancia_glb_mm, `Maior diferença de canto entre GLB1 e STL1: ${fmt(dif)} mm (limite ${fmt(p.tolerancia_glb_mm)}); diferença grande costuma ser unidade (metro x milímetro).`);
  } else ver("glb1_vs_stl1", false, "Não medido: STL1 e GLB1 precisam estar presentes e válidos.");
  if (s1 && b2.valido && b2.caixaGlbMm) ver("glb2_na_arcada", dentroDaCaixa(centro(b2.caixaGlbMm), s1.caixaMm!, p.tolerancia_arcada_mm), "Centro do GLB2 conferido contra a caixa do STL1.");
  else ver("glb2_na_arcada", false, "Não medido: STL1 e GLB2 precisam estar presentes e válidos.");

  const m = s.lidos.stl4.margem;
  if (!m) ver("margem_lente", false, "Não medida: STL4 ausente ou inválido.");
  else if (m.medidaMm === null) ver("margem_lente", false, `Não medida: ${m.motivo}.`);
  else if (m.amostrasBorda < p.margem_amostras_minimas) ver("margem_lente", false, `Não medida com segurança: ${m.amostrasBorda} amostras na borda (mínimo ${p.margem_amostras_minimas}).`);
  else ver("margem_lente", m.medidaMm >= p.margem_lente_minima_mm, `Margem medida pelo servidor no STL4 relido: ${fmt(m.medidaMm)} mm (mínimo ${fmt(p.margem_lente_minima_mm)}; ${m.amostrasBorda} amostras na borda, ${m.amostrasDescartadas} descartadas).`);

  if (s.peca.estado === "sem_ordem") ver("peca_ativa", false, "Esta ordem ainda não foi enviada ao laboratório: não existe peça ativa para conferir, então a saída fica bloqueada até a remessa.");
  else if (s.peca.estado === "ordem_ambigua") ver("peca_ativa", false, `A ordem ${s.ordemRef} foi enviada a ${s.peca.casos} laboratórios: sem uma única peça ativa para conferir. Use uma referência de ordem por laboratório.`);
  else if (s.peca.estado === "fora_da_ordem") ver("peca_ativa", false, `O dente ${s.fdi} não faz parte da ordem enviada (dentes da ordem: ${s.peca.fdisDaOrdem.join(", ")}).`);
  else ver("peca_ativa", s.lidos.stl4.sha256 === s.peca.sha256, s.lidos.stl4.sha256 === s.peca.sha256 ? `STL4 é a peça ATIVA do dente ${s.fdi} no laboratório (versão ${s.peca.versao}).` : `STL4 NÃO é a peça ativa do dente ${s.fdi} (a versão ativa no laboratório é a ${s.peca.versao}).`);

  for (const papel of PAPEIS_IA) {
    const x = s.papeis[papel];
    if (x.estado === "ausente") { ver(`papel_${papel}`, false, `IA de ${papel}: nenhuma execução registrada pelo servidor (provedor ausente ou não executado). Indicada como ausente.`); continue; }
    ver(`papel_${papel}`, x.saidaSha256 === x.gravadoSha256, x.saidaSha256 === x.gravadoSha256 ? `IA de ${papel}: saída ${x.saidaSha256.slice(0, 12)} conferida (provedor ${x.provedor}).` : `IA de ${papel}: o hash recalculado da saída não confere com o gravado.`);
    ver(`papel_duble_${papel}`, !x.duble || p.aceita_duble_homologacao === 1, x.duble ? (p.aceita_duble_homologacao === 1 ? `IA de ${papel}: resultado de DUBLÊ de teste aceito só porque a homologação sintética está ligada.` : `IA de ${papel}: o resultado veio de um dublê de teste (${x.provedor}), não de provedor real: não vale como evidência.`) : `IA de ${papel}: provedor real declarado.`);
    ver(`papel_fdi_${papel}`, x.fdis.length === 0 ? null : x.fdis.includes(s.fdi), x.fdis.length === 0 ? `IA de ${papel}: execução sem lista de dentes (não é por dente).` : `IA de ${papel}: dentes autorizados na execução ${x.fdis.join(", ")}; dente do manifesto ${s.fdi}.`);
  }
  return v;
}

const resumoSlot = (l: SlotLido) => ({
  id: l.id, exameId: l.exameId, nome: l.nome, tipo: l.tipo, sha256: l.sha256, bytes: l.bytes, valido: l.valido, motivo: l.motivo,
  triangulos: l.triangulos, caixaMm: l.caixaMm, dimensoesMm: l.dimensoesMm, volumeMm3: l.volumeMm3, camadas: l.camadas, caixaGlbMm: l.caixaGlbMm, margem: l.margem,
});
const conteudoSelado = (s: Estado) => ({
  clientId: s.clientId, ordemRef: s.ordemRef, fdi: s.fdi,
  slots: Object.fromEntries(SLOTS.map((k) => [k, { id: s.lidos[k].id, sha256: s.lidos[k].sha256 }])),
  papeis: Object.fromEntries(PAPEIS_IA.map((p) => [p, s.papeis[p].estado === "presente" ? { saidaSha256: (s.papeis[p] as any).saidaSha256, duble: (s.papeis[p] as any).duble, provedor: (s.papeis[p] as any).provedor } : null])),
  peca: s.peca.estado === "na_ordem" ? { versao: s.peca.versao, sha256: s.peca.sha256 } : s.peca.estado,
});

// ---------- montar e gravar o manifesto ----------
const CHAVES_CORPO = ["clientId", "ordemRef", "fdi", "slots"];
function entradaValida(b: unknown): Entrada {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new ErroOdonto(400, "Corpo inválido.");
  const o = b as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!CHAVES_CORPO.includes(k)) throw new ErroOdonto(400, `O campo "${k}" não existe no manifesto e foi recusado: o servidor calcula tudo; quem envia só aponta os arquivos.`);
  if (!inteiroPos(o.clientId)) throw new ErroOdonto(400, "Informe clientId.");
  if (typeof o.ordemRef !== "string" || !/^[A-Za-z0-9:_-]{3,80}$/.test(o.ordemRef)) throw new ErroOdonto(400, "ordemRef inválida (3 a 80 letras, números, dois-pontos, hífen ou sublinhado).");
  if (!fdiOk(o.fdi)) throw new ErroOdonto(400, "Dente (FDI) inválido.");
  const sl = o.slots;
  if (!sl || typeof sl !== "object" || Array.isArray(sl)) throw new ErroOdonto(400, "Informe os seis arquivos em slots.");
  const s = sl as Record<string, unknown>;
  for (const k of Object.keys(s)) if (!(SLOTS as readonly string[]).includes(k)) throw new ErroOdonto(400, `Posição desconhecida em slots: "${k}".`);
  for (const k of SLOTS) if (!inteiroPos(s[k])) throw new ErroOdonto(400, `Informe o arquivo da posição ${k} (${ROTULO_SLOT[k]}).`);
  return { clientId: o.clientId, ordemRef: o.ordemRef, fdi: o.fdi, slots: Object.fromEntries(SLOTS.map((k) => [k, s[k] as number])) as Record<SlotChave, number> };
}

export interface ManifestoLido {
  id: number; versao: number; clientId: number; ordemRef: string; fdi: number; slots: unknown; papeis: unknown; pecaVersao: number | null; pecaSha256: string | null;
  verificacoes: Verificacao[]; semBloqueios: boolean; seloSha256: string; criadoEm: string;
}
const mapear = (x: any): ManifestoLido => ({
  id: Number(x.id), versao: Number(x.versao), clientId: Number(x.client_id), ordemRef: String(x.ordem_ref), fdi: Number(x.fdi), slots: x.slots, papeis: x.papeis,
  pecaVersao: x.peca_versao === null ? null : Number(x.peca_versao), pecaSha256: (x.peca_sha256 ?? null) as string | null,
  verificacoes: x.verificacoes as Verificacao[], semBloqueios: Boolean(x.sem_bloqueios), seloSha256: String(x.selo_sha256), criadoEm: new Date(x.criado_em).toISOString(),
});
const erroUnico = (e: unknown): boolean => (e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505";

export async function montarManifesto(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, profissionalId: number | null, corpo: unknown): Promise<ManifestoLido & { repetido: boolean }> {
  const e = entradaValida(corpo);
  await exigirCliente(exec, empresaId, e.clientId);
  const s = await coletarEstado(exec, arm, empresaId, e);
  for (const k of SLOTS) if (s.lidos[k].erro === "nao_encontrado") throw new ErroOdonto(404, `${ROTULO_SLOT[k]}: arquivo não encontrado nesta clínica para este cliente.`);
  if (s.peca.estado === "fora_da_ordem") throw new ErroOdonto(400, `O dente ${e.fdi} não faz parte da ordem ${e.ordemRef} (dentes da ordem: ${s.peca.fdisDaOrdem.join(", ")}).`);
  const verificacoes = avaliar(s), selo = hashDe(conteudoSelado(s)), semBloqueios = verificacoes.every((x) => x.ok !== false);
  const ultimo = async () => (await exec(sql`SELECT * FROM odonto_manifestos WHERE empresa_id = ${empresaId} AND ordem_ref = ${e.ordemRef} AND fdi = ${e.fdi} ORDER BY versao DESC LIMIT 1`)).rows[0];
  // "Repetido" só vale se o selo E as verificações são iguais: mudou um parâmetro do banco, o registro novo nasce em nova versão (nunca devolve uma conclusão velha).
  const verCanonicas = jsonCanonico(verificacoes);
  const igual = (u: any) => u && String(u.selo_sha256) === selo && jsonCanonico(u.verificacoes) === verCanonicas;
  const antes = await ultimo(); if (igual(antes)) return { ...mapear(antes), repetido: true };
  const slots = Object.fromEntries(SLOTS.map((k) => [k, resumoSlot(s.lidos[k])]));
  const pecaV = s.peca.estado === "na_ordem" ? s.peca.versao : null, pecaH = s.peca.estado === "na_ordem" ? s.peca.sha256 : null;
  try {
    const r = await exec(sql`INSERT INTO odonto_manifestos (empresa_id, client_id, ordem_ref, fdi, versao, slots, papeis, peca_versao, peca_sha256, verificacoes, sem_bloqueios, selo_sha256, criado_por)
      SELECT ${empresaId}, ${e.clientId}, ${e.ordemRef}, ${e.fdi}, COALESCE(max(m.versao), 0) + 1, ${JSON.stringify(slots)}::jsonb, ${JSON.stringify(s.papeis)}::jsonb, ${pecaV}, ${pecaH}, ${JSON.stringify(verificacoes)}::jsonb, ${semBloqueios}, ${selo}, ${profissionalId}
      FROM (SELECT 1) u LEFT JOIN odonto_manifestos m ON m.empresa_id = ${empresaId} AND m.ordem_ref = ${e.ordemRef} AND m.fdi = ${e.fdi} RETURNING *`);
    return { ...mapear(r.rows[0]), repetido: false };
  } catch (erro) {
    if (!erroUnico(erro)) throw erro;
    const depois = await ultimo(); if (igual(depois)) return { ...mapear(depois), repetido: true };
    throw new ErroOdonto(409, "Outro manifesto deste dente foi gravado ao mesmo tempo. Tente de novo.");
  }
}

export async function lerManifesto(exec: Executor, empresaId: number, id: number): Promise<ManifestoLido> {
  const r = await exec(sql`SELECT * FROM odonto_manifestos WHERE id = ${id} AND empresa_id = ${empresaId} LIMIT 1`);
  if (!r.rows[0]) throw new ErroOdonto(404, "Manifesto não encontrado nesta clínica.");
  return mapear(r.rows[0]);
}

// ---------- SAÍDA: relê tudo e bloqueia a saída inteira se qualquer coisa divergir ----------
export interface Bloqueio { codigo: string; detalhe: string }
export interface ResultadoSaida { manifestoId: number; versao: number; fdiManifesto: number; fdiPedido: number; saidaPermitida: boolean; bloqueios: Bloqueio[]; verificacoes: Verificacao[]; diferencas: string[]; conferenciaId: number }

export async function conferirSaida(exec: Executor, arm: ArmazenamentoOdonto, empresaId: number, manifestoId: number, fdiPedido: unknown): Promise<ResultadoSaida> {
  if (!fdiOk(fdiPedido)) throw new ErroOdonto(400, "Informe o dente (fdi) que a saída pretende liberar.");
  const m = await lerManifesto(exec, empresaId, manifestoId);
  const bloqueios: Bloqueio[] = [], diferencas: string[] = [];
  if (fdiPedido !== m.fdi) bloqueios.push({ codigo: "fdi_diferente", detalhe: `A saída pede o dente ${fdiPedido}, mas este manifesto foi selado para o dente ${m.fdi}. Nada sai.` });
  const mais = await exec(sql`SELECT max(versao) AS v FROM odonto_manifestos WHERE empresa_id = ${empresaId} AND ordem_ref = ${m.ordemRef} AND fdi = ${m.fdi}`);
  if (Number(mais.rows[0].v) > m.versao) bloqueios.push({ codigo: "manifesto_obsoleto", detalhe: `Existe a versão ${Number(mais.rows[0].v)} deste manifesto; a versão ${m.versao} não pode mais liberar saída.` });
  const slotsGravados = m.slots as Record<SlotChave, { id: number; sha256: string | null }>;
  const entrada: Entrada = { clientId: m.clientId, ordemRef: m.ordemRef, fdi: m.fdi, slots: Object.fromEntries(SLOTS.map((k) => [k, slotsGravados[k].id])) as Record<SlotChave, number> };
  const atual = await coletarEstado(exec, arm, empresaId, entrada);
  const verificacoes = avaliar(atual);
  for (const x of verificacoes) if (x.ok === false) bloqueios.push({ codigo: x.codigo, detalhe: x.detalhe });
  for (const k of SLOTS) if (atual.lidos[k].sha256 !== slotsGravados[k].sha256) diferencas.push(`arquivo_trocado:${k} (selado ${String(slotsGravados[k].sha256).slice(0, 12)}, agora ${String(atual.lidos[k].sha256).slice(0, 12)})`);
  const papeisGravados = m.papeis as Record<PapelIA, PapelLido>;
  for (const p of PAPEIS_IA) {
    const antes = papeisGravados[p].estado === "presente" ? (papeisGravados[p] as any).saidaSha256 : null, agora = atual.papeis[p].estado === "presente" ? (atual.papeis[p] as any).saidaSha256 : null;
    if (antes !== agora) diferencas.push(`papel_mudou:${p}`);
  }
  const pecaAgora = atual.peca.estado === "na_ordem" ? atual.peca.versao : null;
  if (pecaAgora !== m.pecaVersao || (atual.peca.estado === "na_ordem" ? atual.peca.sha256 : null) !== m.pecaSha256) diferencas.push(`peca_mudou (versão selada ${m.pecaVersao ?? "nenhuma"}, ativa agora ${pecaAgora ?? "nenhuma"})`);
  if (hashDe(conteudoSelado(atual)) !== m.seloSha256) bloqueios.push({ codigo: "selo_divergente", detalhe: `O conteúdo atual não bate com o selo do manifesto: ${diferencas.join("; ") || "diferença não classificada"}. Gere um novo manifesto e confira de novo.` });
  const permitido = bloqueios.length === 0;
  const c = await exec(sql`INSERT INTO odonto_manifesto_conferencias (empresa_id, manifesto_id, fdi_pedido, permitido, bloqueios) VALUES (${empresaId}, ${m.id}, ${fdiPedido}, ${permitido}, ${JSON.stringify(bloqueios)}::jsonb) RETURNING id`);
  return { manifestoId: m.id, versao: m.versao, fdiManifesto: m.fdi, fdiPedido, saidaPermitida: permitido, bloqueios, verificacoes, diferencas, conferenciaId: Number(c.rows[0].id) };
}
