// Liberação de UM arquivo odontológico a UM laboratório. Regras (decisão do Dr. Caio, 26/12/2026: "liberar ao dentista e/ou laboratório"):
//  - Arquivo que o CLIENTE enviou (origem 'paciente'): só o cliente libera ao laboratório; a clínica só pode revogar.
//  - Arquivo que a CLÍNICA produziu (origem 'clinica'): só a clínica libera; o cliente não mexe.
//  - Laboratório só recebe se tiver vínculo ATIVO com a clínica dona do arquivo. Revogar vale na hora (checado a CADA leitura, sem cache).
//  - Nada é apagado: o estado vira liberado=false e o histórico só se acrescenta (liberou / revogou / leu).
// Dentista: a liberação do cliente à clínica continua por categoria ("Quem vê o quê"); aqui é só o laboratório, arquivo a arquivo.
import { sql } from "drizzle-orm";
import { ErroOdonto, type ArmazenamentoOdonto, type Executor } from "./odonto-servico";
import { visivelParaEmpresa } from "../exames-cofre/visibilidade";

export type Quem = { tipo: "cliente"; clientId: number } | { tipo: "clinica"; clientId: number; empresaId: number };
export interface LaboratorioOpcao { empresaId: number; nome: string; liberado: boolean }
export interface ArquivoLiberavel {
  id: number; nome: string; rotulo: string; categoria: string; dataExame: string | null; origem: "paciente" | "clinica"; criadoEm: string;
  podeLiberar: boolean; podeRevogar: boolean; laboratorios: LaboratorioOpcao[];
}

// A clínica dona do arquivo ainda é "do" cliente: a de origem do cadastro ou um vínculo PaxCare ativo.
const clinicaLigadaAoCliente = (alias: string) => sql`(EXISTS (SELECT 1 FROM clients cl WHERE cl.id = ${sql.raw(alias)}.client_id AND cl.empresa_id = ${sql.raw(alias)}.empresa_id)
  OR EXISTS (SELECT 1 FROM paxcare_vinculos pv WHERE pv.client_id = ${sql.raw(alias)}.client_id AND pv.empresa_id = ${sql.raw(alias)}.empresa_id AND pv.status = 'ativo'))`;

const ROTULO_CATEGORIA: Record<string, string> = {
  scan: "Escaneamento", panoramic: "Radiografia panorâmica", periapical: "Radiografia periapical", bitewing: "Radiografia interproximal",
  cephalometric: "Telerradiografia", cbct: "Tomografia", photo: "Fotografia clínica", unclassified: "Outro odontológico",
};
const rotuloDe = (x: { categoria: string; titulo: string | null; nome_arquivo: string }): string =>
  x.categoria === "photo" && x.titulo ? `Foto: ${x.titulo}` : (ROTULO_CATEGORIA[x.categoria] ?? x.nome_arquivo);

export async function laboratoriosDaClinica(exec: Executor, clinicaId: number): Promise<Array<{ empresaId: number; nome: string }>> {
  const r = await exec(sql`SELECT e.id, e.nome FROM protetico_clinica_vinculos v JOIN empresas e ON e.id = v.laboratorio_empresa_id
    WHERE v.clinica_empresa_id = ${clinicaId} AND v.ativo ORDER BY e.nome`);
  return r.rows.map((x) => ({ empresaId: Number(x.id), nome: String(x.nome) }));
}

export async function listarParaLiberar(exec: Executor, q: Quem): Promise<{ arquivos: ArquivoLiberavel[] }> {
  const filtro = q.tipo === "cliente"
    ? sql`x.origem = 'paciente' AND ${clinicaLigadaAoCliente("x")}`
    : sql`x.empresa_id = ${q.empresaId} AND ${visivelParaEmpresa("x", q.empresaId)}`;
  const r = await exec(sql`SELECT x.id, x.empresa_id, x.categoria, x.titulo, x.nome_arquivo, x.data_exame, x.origem, x.created_at::text AS criado_em
    FROM odonto_exames x WHERE x.client_id = ${q.clientId} AND x.area = 'odontologia' AND ${filtro}
    ORDER BY x.created_at DESC, x.id DESC LIMIT 200`);
  const clinicas = [...new Set(r.rows.map((x) => Number(x.empresa_id)))];
  const labsPorClinica = new Map<number, Array<{ empresaId: number; nome: string }>>();
  for (const c of clinicas) labsPorClinica.set(c, await laboratoriosDaClinica(exec, c));
  const ids = r.rows.map((x) => Number(x.id));
  const estado = ids.length === 0 ? { rows: [] as any[] } : await exec(sql`SELECT exame_id, laboratorio_empresa_id FROM odonto_exame_lab_liberacao WHERE liberado AND exame_id IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  const ativos = new Set(estado.rows.map((e) => `${e.exame_id}:${e.laboratorio_empresa_id}`));
  return { arquivos: r.rows.map((x) => {
    const origem = x.origem === "paciente" ? "paciente" : "clinica";
    const labs = (labsPorClinica.get(Number(x.empresa_id)) ?? []).map((l) => ({ ...l, liberado: ativos.has(`${x.id}:${l.empresaId}`) }));
    return {
      id: Number(x.id), nome: String(x.nome_arquivo), rotulo: rotuloDe(x as any), categoria: String(x.categoria), dataExame: x.data_exame ?? null, origem, criadoEm: String(x.criado_em),
      podeLiberar: q.tipo === "cliente" ? origem === "paciente" : origem === "clinica", podeRevogar: true, laboratorios: labs,
    } satisfies ArquivoLiberavel;
  }) };
}

export async function definirLiberacaoLab(exec: Executor, q: Quem, exameId: number, laboratorioId: number, liberado: boolean): Promise<{ mudou: boolean; liberado: boolean }> {
  if (!Number.isSafeInteger(exameId) || exameId <= 0 || !Number.isSafeInteger(laboratorioId) || laboratorioId <= 0) throw new ErroOdonto(400, "Arquivo ou laboratório inválido.");
  // Retirar a liberação é sempre possível ao dono do dado, mesmo que o vínculo com a clínica já tenha acabado.
  const filtro = q.tipo === "cliente"
    ? (liberado ? clinicaLigadaAoCliente("x") : sql`TRUE`)
    : sql`x.empresa_id = ${q.empresaId} AND ${visivelParaEmpresa("x", q.empresaId)}`;
  const e = (await exec(sql`SELECT x.id, x.client_id, x.empresa_id, x.origem FROM odonto_exames x WHERE x.id = ${exameId} AND x.client_id = ${q.clientId} AND x.area = 'odontologia' AND ${filtro} LIMIT 1`)).rows[0];
  if (!e) throw new ErroOdonto(404, "Arquivo não encontrado.");
  if (liberado) {
    if (q.tipo === "cliente" && e.origem !== "paciente") throw new ErroOdonto(403, "Este arquivo foi produzido pela clínica: só a clínica libera ao laboratório.");
    if (q.tipo === "clinica" && e.origem !== "clinica") throw new ErroOdonto(403, "Este arquivo foi enviado pelo cliente: só ele libera ao laboratório. A clínica pode apenas retirar a liberação.");
    const v = await exec(sql`SELECT 1 FROM protetico_clinica_vinculos WHERE laboratorio_empresa_id = ${laboratorioId} AND clinica_empresa_id = ${Number(e.empresa_id)} AND ativo`);
    if (v.rows.length === 0) throw new ErroOdonto(409, "Este laboratório não está vinculado à clínica dona do arquivo.");
  }
  const atual = (await exec(sql`SELECT liberado FROM odonto_exame_lab_liberacao WHERE exame_id = ${exameId} AND laboratorio_empresa_id = ${laboratorioId}`)).rows[0];
  if ((atual?.liberado ?? false) === liberado) return { mudou: false, liberado };
  const por = q.tipo === "cliente" ? "cliente" : "clinica";
  // Estado e histórico na MESMA instrução: não existe liberação sem registro de quem a fez.
  await exec(sql`WITH up AS (
      INSERT INTO odonto_exame_lab_liberacao (exame_id, client_id, clinica_empresa_id, laboratorio_empresa_id, liberado, por)
      VALUES (${exameId}, ${q.clientId}, ${Number(e.empresa_id)}, ${laboratorioId}, ${liberado}, ${por})
      ON CONFLICT (exame_id, laboratorio_empresa_id) DO UPDATE SET liberado = EXCLUDED.liberado, por = EXCLUDED.por, atualizado_em = now() RETURNING 1)
    INSERT INTO odonto_exame_lab_historico (exame_id, client_id, clinica_empresa_id, laboratorio_empresa_id, acao, por)
    SELECT ${exameId}, ${q.clientId}, ${Number(e.empresa_id)}, ${laboratorioId}, ${liberado ? "liberou" : "revogou"}, ${por} FROM up`);
  return { mudou: true, liberado };
}

// ---------- lado do laboratório ----------
// Condição única, usada na lista E na leitura: liberação ligada + vínculo laboratório×clínica ativo + clínica ainda ligada ao cliente.
const liberadoAoLab = (labId: number) => sql`l.liberado AND l.laboratorio_empresa_id = ${labId}
  AND EXISTS (SELECT 1 FROM protetico_clinica_vinculos v WHERE v.laboratorio_empresa_id = l.laboratorio_empresa_id AND v.clinica_empresa_id = x.empresa_id AND v.ativo)
  AND ${clinicaLigadaAoCliente("x")}`;

export async function listarLiberadosAoLaboratorio(exec: Executor, labId: number) {
  const r = await exec(sql`SELECT x.id, x.client_id, x.categoria, x.titulo, x.nome_arquivo, x.data_exame, x.bytes, c.nome AS clinica_nome, l.atualizado_em::text AS liberado_em
    FROM odonto_exame_lab_liberacao l JOIN odonto_exames x ON x.id = l.exame_id JOIN empresas c ON c.id = x.empresa_id
    WHERE ${liberadoAoLab(labId)} ORDER BY l.atualizado_em DESC, x.id DESC LIMIT 300`);
  return r.rows.map((x) => ({ id: Number(x.id), clienteRef: `Cliente nº ${x.client_id}`, clinicaNome: String(x.clinica_nome), rotulo: rotuloDe(x as any), nome: String(x.nome_arquivo), dataExame: x.data_exame ?? null, bytes: Number(x.bytes), liberadoEm: String(x.liberado_em) }));
}

export async function lerArquivoParaLaboratorio(exec: Executor, arm: ArmazenamentoOdonto, labId: number, exameId: number): Promise<{ bytes: Buffer; nome: string }> {
  const r = await exec(sql`SELECT x.id, x.client_id, x.empresa_id, x.storage_path, x.nome_arquivo FROM odonto_exame_lab_liberacao l JOIN odonto_exames x ON x.id = l.exame_id
    WHERE x.id = ${exameId} AND ${liberadoAoLab(labId)} LIMIT 1`);
  const x = r.rows[0];
  if (!x) throw new ErroOdonto(404, "Arquivo não encontrado ou não liberado para este laboratório."); // nunca revela se existe
  await exec(sql`INSERT INTO odonto_exame_lab_historico (exame_id, client_id, clinica_empresa_id, laboratorio_empresa_id, acao, por) VALUES (${Number(x.id)}, ${Number(x.client_id)}, ${Number(x.empresa_id)}, ${labId}, 'leu', 'laboratorio')`);
  return { bytes: await arm.ler(String(x.storage_path)), nome: String(x.nome_arquivo) };
}
