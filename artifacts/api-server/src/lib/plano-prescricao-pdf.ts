/**
 * Documento (PDF) das prescrições de dieta e de treino, gerado de forma DETERMINÍSTICA a partir da prescrição gravada
 * (sem IA redigindo). A prescrição continua sendo a fonte única; o PDF emitido é guardado no armazenamento privado
 * e referenciado por tabela de emissão, para a Central localizar e reenviar o documento existente.
 *
 * Importante: este PDF NÃO é assinado digitalmente. Só entra no catálogo da Central o que foi emitido de uma
 * prescrição com status "ativa" (rascunho nunca entra).
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { ObjectStorageService } from "./objectStorage";
import { embedPadesSignature } from "./pdf-signer";
import { brtISODate, brtDisplayDate } from "./brt";
import { ensureDietaPlanosTable } from "./dieta-planos-storage";
import type { DocumentoSelecionavel } from "./clinical-document-selection";

export type TipoPlano = "plano_alimentar" | "treino";

export interface ItemPlano extends DocumentoSelecionavel {
  documentType: TipoPlano;
  origem: "pdf_arquivado";
  prescricaoId: number;
  pdfStorageKey: string;
}

const storage = new ObjectStorageService();
let pronto: Promise<void> | null = null;

/** Migração aditiva: tabela de emissão do treino e vínculo da emissão de dieta com a prescrição. Nada é alterado ou apagado. */
export function garantirTabelasPlanos(): Promise<void> {
  return (pronto ??= (async () => {
    // A tabela de dieta precisa existir antes das colunas de assinatura (a ordem de inicialização não é garantida).
    await ensureDietaPlanosTable();
    await db.execute(sql`CREATE TABLE IF NOT EXISTS treino_planos_emitidos (
      id SERIAL PRIMARY KEY, cliente_id INTEGER NOT NULL, empresa_id INTEGER NOT NULL, location_id INTEGER,
      prescricao_id INTEGER NOT NULL, professional_id INTEGER, pdf_storage_key TEXT, pdf_bytes INTEGER,
      emitido_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (prescricao_id))`);
    await db.execute(sql`ALTER TABLE IF EXISTS dieta_planos_emitidos ADD COLUMN IF NOT EXISTS prescricao_id INTEGER`);
    for (const t of ["dieta_planos_emitidos", "treino_planos_emitidos"]) {
      await db.execute(sql.raw(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS assinatura_status TEXT NOT NULL DEFAULT 'not_signed'`));
      await db.execute(sql.raw(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS assinado_em TIMESTAMPTZ`));
      await db.execute(sql.raw(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS assinado_por INTEGER`));
    }
  })().catch((e) => { pronto = null; throw e; }));
}

function quebrar(texto: string, fonte: PDFFont, tam: number, largura: number): string[] {
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of texto.split(/\s+/)) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (fonte.widthOfTextAtSize(teste, tam) > largura && atual) { linhas.push(atual); atual = palavra; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

async function montarPdf(titulo: string, subtitulo: string, secoes: Array<{ cabecalho: string; linhas: string[] }>, rodape: string): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const fonte = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const L = 595, A = 842, M = 48;
  let page = pdf.addPage([L, A]);
  let y = A - M;
  const garantir = (h: number) => { if (y - h < M + 24) { page = pdf.addPage([L, A]); y = A - M; } };
  const texto = (t: string, f: PDFFont, tam: number, cor = rgb(0.1, 0.12, 0.2)) => {
    for (const ln of quebrar(t, f, tam, L - 2 * M)) { garantir(tam + 4); page.drawText(ln, { x: M, y, size: tam, font: f, color: cor }); y -= tam + 4; }
  };
  texto(titulo, negrito, 18, rgb(0.05, 0.12, 0.3));
  texto(subtitulo, fonte, 10, rgb(0.3, 0.3, 0.3));
  y -= 8;
  for (const s of secoes) {
    garantir(30); y -= 6; texto(s.cabecalho, negrito, 12, rgb(0.55, 0.42, 0.1));
    for (const l of s.linhas) texto(l, fonte, 10);
  }
  y -= 10; texto(rodape, fonte, 8, rgb(0.4, 0.4, 0.4));
  return Buffer.from(await pdf.save());
}

const ROT_REFEICAO: Record<string, string> = { cafe_manha: "Café da manhã", lanche_manha: "Lanche da manhã", almoco: "Almoço", lanche_tarde: "Lanche da tarde", jantar: "Jantar", ceia: "Ceia" };

interface Emissao { id: number; reutilizada: boolean }

/** Emite o PDF de uma prescrição ATIVA já gravada. Idempotente por prescrição (nunca duplica a emissão). */
export async function emitirPlanoDaPrescricao(tipo: TipoPlano, prescricaoId: number): Promise<Emissao> {
  await garantirTabelasPlanos();
  const tab = tipo === "treino" ? "treino_prescricao" : "dieta_prescricao";
  const pr = (await db.execute(sql.raw(`SELECT * FROM ${tab} WHERE id=${Number(prescricaoId)}`))).rows[0] as Record<string, unknown> | undefined;
  if (!pr) throw new Error("prescricao_inexistente");
  if (pr.status !== "ativa") throw new Error("prescricao_nao_ativa");
  const clienteId = Number(pr.client_id), empresaId = Number(pr.empresa_id), profId = pr.professional_id ? Number(pr.professional_id) : null;
  if (!empresaId) throw new Error("prescricao_sem_clinica");
  const cli = (await db.execute(sql`SELECT name,location_id,empresa_id FROM clients WHERE id=${clienteId} AND deleted_at IS NULL`)).rows[0] as { name: string; location_id: number; empresa_id: number } | undefined;
  if (!cli || cli.empresa_id !== empresaId) throw new Error("cliente_fora_da_clinica");
  const prof = profId ? (await db.execute(sql`SELECT name FROM professionals WHERE id=${profId}`)).rows[0] as { name: string } | undefined : undefined;

  const jaTab = tipo === "treino" ? "treino_planos_emitidos" : "dieta_planos_emitidos";
  const ja = (await db.execute(sql.raw(`SELECT id FROM ${jaTab} WHERE prescricao_id=${Number(prescricaoId)} AND pdf_storage_key IS NOT NULL LIMIT 1`))).rows[0] as { id: number } | undefined;
  if (ja) return { id: ja.id, reutilizada: true };

  let pdf: Buffer;
  const rodape = `Documento gerado a partir da prescrição nº ${prescricaoId} em ${brtDisplayDate()}.${prof ? ` Profissional: ${prof.name}.` : ""} ${String(pr.observacao ?? "")}`.trim();
  if (tipo === "treino") {
    const itens = (await db.execute(sql`SELECT dia_treino,ordem,exercicio_nome,series,repeticoes,carga_kg,descanso_seg,observacao FROM treino_prescricao_item WHERE prescricao_id=${prescricaoId} ORDER BY dia_treino,ordem`)).rows as Array<Record<string, unknown>>;
    const dias = [...new Set(itens.map((i) => String(i.dia_treino)))];
    pdf = await montarPdf("Ficha de treino", `${cli.name} | Objetivo: ${pr.objetivo ?? "não informado"} | Divisão: ${pr.divisao ?? "não informada"} | ${pr.frequencia_semanal ?? "?"} vez(es) por semana`,
      dias.map((d) => ({ cabecalho: `Treino ${d}`, linhas: itens.filter((i) => String(i.dia_treino) === d).map((i) =>
        `${i.ordem ?? ""}. ${i.exercicio_nome ?? "Exercício"}: ${i.series ?? "?"} séries x ${i.repeticoes ?? "?"} repetições${i.carga_kg ? `, carga ${i.carga_kg} kg` : ""}${i.descanso_seg ? `, descanso ${i.descanso_seg} s` : ""}${i.observacao ? ` (${i.observacao})` : ""}`) })), rodape);
  } else {
    const itens = (await db.execute(sql`SELECT refeicao,horario,ordem,alimento_nome,quantidade_g,observacao FROM dieta_prescricao_item WHERE prescricao_id=${prescricaoId} ORDER BY ordem,id`)).rows as Array<Record<string, unknown>>;
    const refs = [...new Set(itens.map((i) => String(i.refeicao)))];
    pdf = await montarPdf("Plano alimentar", `${cli.name} | Objetivo: ${pr.objetivo ?? "não informado"} | Estilo: ${pr.estilo_alimentar ?? "não informado"}${pr.calorias_alvo ? ` | Meta: ${pr.calorias_alvo} kcal/dia` : ""}`,
      refs.map((r) => { const it = itens.filter((i) => String(i.refeicao) === r); const h = it.find((i) => i.horario)?.horario;
        return { cabecalho: `${ROT_REFEICAO[r] ?? r}${h ? ` (${h})` : ""}`, linhas: it.map((i) => `${i.alimento_nome}: ${i.quantidade_g ?? "?"} g${i.observacao ? ` (${i.observacao})` : ""}`) }; }), rodape);
  }

  const ins = tipo === "treino"
    ? await db.execute(sql`INSERT INTO treino_planos_emitidos (cliente_id,empresa_id,location_id,prescricao_id,professional_id,pdf_bytes) VALUES (${clienteId},${empresaId},${cli.location_id},${prescricaoId},${profId},${pdf.length}) ON CONFLICT (prescricao_id) DO UPDATE SET pdf_bytes=EXCLUDED.pdf_bytes RETURNING id`)
    : await db.execute(sql`INSERT INTO dieta_planos_emitidos (cliente_id,empresa_id,location_id,prescricao_id,professional_id,nome_paciente,objetivo,estrategia,calorias_alvo,pdf_bytes,email_status)
        VALUES (${clienteId},${empresaId},${cli.location_id},${prescricaoId},${profId},${cli.name},${(pr.objetivo as string) ?? null},${(pr.estilo_alimentar as string) ?? null},${(pr.calorias_alvo as number) ?? null},${pdf.length},'not_sent') RETURNING id`);
  const id = Number((ins.rows[0] as { id: number }).id);
  const chave = await storage.savePrivateObject(`${tipo === "treino" ? "treino-planos" : "dieta-planos"}/${id}.pdf`, pdf, "application/pdf");
  await db.execute(sql.raw(`UPDATE ${jaTab} SET pdf_storage_key='${chave.replace(/'/g, "''")}' WHERE id=${id}`));
  return { id, reutilizada: false };
}

/** Planos (dieta e treino) emitidos do cliente: só ASSINADOS digitalmente, com PDF arquivado e clínica/unidade conferidas. */
export async function listarPlanosEmitidos(p: { clienteId: number; empresaId: number; locationId: number }): Promise<ItemPlano[]> {
  await garantirTabelasPlanos();
  const [d, t] = await Promise.all([
    db.execute(sql`SELECT id,prescricao_id,pdf_storage_key,emitido_em FROM dieta_planos_emitidos WHERE cliente_id=${p.clienteId} AND empresa_id=${p.empresaId}
      AND location_id=${p.locationId} AND prescricao_id IS NOT NULL AND pdf_storage_key IS NOT NULL AND assinatura_status='signed' ORDER BY emitido_em DESC,id DESC LIMIT 50`),
    db.execute(sql`SELECT id,prescricao_id,pdf_storage_key,emitido_em FROM treino_planos_emitidos WHERE cliente_id=${p.clienteId} AND empresa_id=${p.empresaId}
      AND location_id=${p.locationId} AND pdf_storage_key IS NOT NULL AND assinatura_status='signed' ORDER BY emitido_em DESC,id DESC LIMIT 50`),
  ]);
  const mk = (rows: unknown[], tipo: TipoPlano): ItemPlano[] => (rows as Array<{ id: number; prescricao_id: number; pdf_storage_key: string; emitido_em: Date | string }>).map((x) => ({
    documentType: tipo, documentId: Number(x.id), label: tipo === "treino" ? "Ficha de treino" : "Plano alimentar",
    issuedAt: brtISODate(new Date(x.emitido_em)), origem: "pdf_arquivado" as const, prescricaoId: Number(x.prescricao_id), pdfStorageKey: x.pdf_storage_key }));
  return [...mk(d.rows, "plano_alimentar"), ...mk(t.rows, "treino")];
}

/** Lê o PDF arquivado e confirma que é um PDF íntegro antes de qualquer envio. */
export async function lerPdfPlano(item: ItemPlano): Promise<Buffer> {
  const b = await storage.readPrivateObject(item.pdfStorageKey);
  if (!b.length || b.subarray(0, 5).toString("ascii") !== "%PDF-") throw new Error("pdf_invalido");
  return b;
}

/** Assina o PDF com o certificado ativo no contexto (do médico logado; nunca o global). Falha alta, nunca devolve sem assinar. */
export async function assinarPdfBytes(pdf: Buffer, nome: string, motivo: string): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  const out = await embedPadesSignature(doc, { name: nome, reason: motivo, location: "Brasil" });
  return Buffer.from(out);
}

/** Assina o PDF já emitido do plano e marca como assinado. Deve rodar dentro do certificado do médico autenticado. */
export async function assinarPlanoEmitido(tipo: TipoPlano, prescricaoId: number, empresaId: number, professionalId: number): Promise<{ id: number; jaAssinado: boolean }> {
  await garantirTabelasPlanos();
  const tab = tipo === "treino" ? "treino_planos_emitidos" : "dieta_planos_emitidos";
  const r = (await db.execute(sql.raw(`SELECT id,pdf_storage_key,assinatura_status,professional_id FROM ${tab} WHERE prescricao_id=${Number(prescricaoId)} AND empresa_id=${Number(empresaId)} AND pdf_storage_key IS NOT NULL ORDER BY id DESC LIMIT 1`))).rows[0] as { id: number; pdf_storage_key: string; assinatura_status: string; professional_id: number | null } | undefined;
  if (!r) throw new Error("plano_nao_emitido");
  if (r.assinatura_status === "signed") return { id: r.id, jaAssinado: true };
  if (r.professional_id !== professionalId) throw new Error("profissional_diferente_do_emissor");
  const nome = ((await db.execute(sql`SELECT name FROM professionals WHERE id=${professionalId}`)).rows[0] as { name: string }).name;
  const original = await storage.readPrivateObject(r.pdf_storage_key);
  const assinado = await assinarPdfBytes(original, nome, tipo === "treino" ? "Assinatura digital da ficha de treino" : "Assinatura digital do plano alimentar");
  await storage.savePrivateObject(r.pdf_storage_key, assinado, "application/pdf");
  await db.execute(sql.raw(`UPDATE ${tab} SET assinatura_status='signed',assinado_em=NOW(),assinado_por=${Number(professionalId)},pdf_bytes=${assinado.length} WHERE id=${r.id}`));
  return { id: r.id, jaAssinado: false };
}
