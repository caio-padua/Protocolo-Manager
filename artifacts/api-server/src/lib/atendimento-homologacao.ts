/**
 * Orquestrador de homologação REAL da Central de Atendimento.
 * Duas identidades reais e já autorizadas: WhatsApp (Evolution) e Telegram. Cada clique em "Próxima rodada"
 * envia a pergunta N ao WhatsApp e a pergunta N+1 ao Telegram, nesta ordem. O envio é uma INSTRUÇÃO do canal
 * institucional pedindo que a pessoa digite a pergunta: o sistema nunca finge ser o cliente. A resposta do motor só
 * aparece se a mensagem do cliente realmente entrar pelo webhook autorizado. Envio sem prova do provedor NÃO vira "enviado".
 */
import { sql, type SQL } from "drizzle-orm";
import { db } from "@workspace/db";
import { enviarTextoEvolution, contatoAutorizado, lerConfig, mascararContato } from "./evolution";
import { telefoneCanonico } from "./whatsapp-seguranca";
import { sendTelegram } from "./telegram";
import { escaparHtmlTelegram } from "./orientacao-texto";
import { getSetting } from "./secure-settings";
import { listarCatalogo, descreverSelecao, substanciasUtilizadas } from "./atendimento-catalogo-documental";
import { casarOrientacao, type OrientacaoCadastrada } from "./atendimento-deterministico";
import { normalizar } from "./atendimento-telegram";
import { identificadorProvedor } from "./cam-identificador-provedor";

interface Exec { execute(q: SQL): Promise<{ rows: unknown[] }> }
export type Canal = "whatsapp" | "telegram";
export type TipoCaso = "documento" | "orientacao" | "substancias" | "misto";

export async function migrarHomologacao(exec: Exec): Promise<void> {
  // Evidência guarda só ponteiro para a mensagem original (o texto vive no registro do canal), nunca uma cópia.
  await exec.execute(sql`ALTER TABLE IF EXISTS homologacao_execucoes ADD COLUMN IF NOT EXISTS saida_ref TEXT`);
  // Referência única da entrada correlacionada ao caso exato (tg:<id> ou ev:<id>), para auditoria.
  await exec.execute(sql`ALTER TABLE IF EXISTS homologacao_execucoes ADD COLUMN IF NOT EXISTS entrada_ref TEXT`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS homologacao_casos (
    id BIGSERIAL PRIMARY KEY, ordem INTEGER NOT NULL, codigo TEXT NOT NULL UNIQUE, titulo TEXT NOT NULL, texto TEXT NOT NULL,
    tipo TEXT NOT NULL CHECK (tipo IN ('documento','orientacao','substancias','misto')),
    assunto TEXT, ativo BOOLEAN NOT NULL DEFAULT TRUE)`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS homologacao_participantes (
    empresa_id INTEGER NOT NULL, canal TEXT NOT NULL CHECK (canal IN ('whatsapp','telegram')), cliente_id INTEGER NOT NULL,
    descoberto_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (empresa_id, canal))`);
  await exec.execute(sql`CREATE TABLE IF NOT EXISTS homologacao_execucoes (
    id BIGSERIAL PRIMARY KEY, empresa_id INTEGER NOT NULL, rodada INTEGER NOT NULL, caso_id BIGINT NOT NULL REFERENCES homologacao_casos(id),
    canal TEXT NOT NULL, cliente_id INTEGER NOT NULL, destino_mascarado TEXT, texto_caso TEXT NOT NULL,
    despachado_em TIMESTAMPTZ, status_envio TEXT NOT NULL DEFAULT 'pendente', erro_envio TEXT, provider_id TEXT,
    resposta_esperada TEXT NOT NULL DEFAULT '', entrada_ref TEXT, saida_ref TEXT, entrada_em TIMESTAMPTZ, resposta_real TEXT, resposta_real_em TIMESTAMPTZ,
    status_provedor_resposta TEXT, status_final TEXT NOT NULL DEFAULT 'aguardando_envio', motivo TEXT,
    criado_por INTEGER, criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE (empresa_id, canal, caso_id, rodada))`);
  const n = (await exec.execute(sql`SELECT COUNT(*)::int AS n FROM homologacao_casos`)).rows[0] as { n: number };
  if (n.n === 0) {
    const casos: Array<[number, string, string, string, TipoCaso, string | null]> = [
      [1, "segunda_via_formula", "Segunda via da última fórmula", "Preciso da segunda via da minha última fórmula", "documento", null],
      [2, "protocolo_penultimo", "Protocolo penúltimo", "Pode me mandar meu penúltimo protocolo?", "documento", null],
      [3, "nota_fiscal", "Nota fiscal", "Preciso da nota fiscal do meu último pagamento", "documento", null],
      [4, "substancias", "Substâncias utilizadas", "Quais substâncias eu já utilizei?", "substancias", null],
      [5, "retorno", "Retorno", "Como faço para marcar meu retorno?", "orientacao", "retorno"],
      [6, "endereco", "Endereço", "Qual o endereço da clínica?", "orientacao", "endereco"],
      [7, "pedido_misto", "Pedido misto", "Quero a segunda via da última fórmula e saber o endereço da clínica", "misto", "endereco"],
    ];
    for (const [ordem, codigo, titulo, texto, tipo, assunto] of casos) {
      await exec.execute(sql`INSERT INTO homologacao_casos (ordem,codigo,titulo,texto,tipo,assunto) VALUES (${ordem},${codigo},${titulo},${texto},${tipo},${assunto}) ON CONFLICT DO NOTHING`);
    }
  }
}

let pronto: Promise<void> | null = null;
export async function garantirCasosExtras(exec: Exec): Promise<void> {
  for (const [ordem, codigo, titulo, texto] of [[8, "treino", "Ficha de treino", "Quero minha ficha de treino"], [9, "plano_alimentar", "Plano alimentar", "Preciso do meu plano alimentar"]] as Array<[number, string, string, string]>) {
    await exec.execute(sql`INSERT INTO homologacao_casos (ordem,codigo,titulo,texto,tipo,assunto) VALUES (${ordem},${codigo},${titulo},${texto},'documento',NULL) ON CONFLICT DO NOTHING`);
  }
}

/**
 * Correlação estrita: a mensagem do participante só pertence ao caso se CONTIVER o texto do caso
 * (comparação sem acento, caixa ou pontuação). A primeira mensagem aleatória depois do disparo NUNCA conta.
 */
export function entradaCorrespondeAoCaso(textoCaso: string, textoEntrada: string | null | undefined): boolean {
  const caso = normalizar(textoCaso), ent = normalizar(textoEntrada ?? "");
  return caso.length > 0 && ent.includes(caso);
}

export const garantirHomologacao = () => (pronto ??= migrarHomologacao(db).then(() => garantirCasosExtras(db)).catch((e) => { pronto = null; throw e; }));

const semAcento = (s: string) => normalizar(s);

/** Descobre os vínculos no cadastro pelo nome. Exige UM único cliente ativo da clínica; nunca inventa contato. */
export async function descobrirParticipante(empresaId: number, canal: Canal, nomeParcial: string): Promise<{ ok: true; clienteId: number; nome: string } | { ok: false; erro: string }> {
  await garantirHomologacao();
  const termo = semAcento(nomeParcial).split(" ").filter(Boolean);
  if (!termo.length) return { ok: false, erro: "nome_vazio" };
  const r = await db.execute(sql`SELECT id,name,phone,telegram_chat_id FROM clients WHERE empresa_id=${empresaId} AND status='active' AND deleted_at IS NULL`);
  const achados = (r.rows as Array<{ id: number; name: string; phone: string | null; telegram_chat_id: string | null }>)
    .filter((c) => termo.every((t) => semAcento(c.name).split(" ").includes(t)));
  if (achados.length !== 1) return { ok: false, erro: achados.length ? "nome_ambiguo" : "cliente_nao_encontrado" };
  const c = achados[0];
  if (canal === "telegram" && !c.telegram_chat_id) return { ok: false, erro: "sem_chat_telegram_vinculado" };
  if (canal === "whatsapp") {
    const v = await db.execute(sql`SELECT telefone FROM evolution_vinculos_cliente WHERE empresa_id=${empresaId} AND cliente_id=${c.id}`);
    if (!(v.rows[0] as { telefone?: string } | undefined)?.telefone && !telefoneCanonico(c.phone)) return { ok: false, erro: "sem_telefone_whatsapp_vinculado" };
  }
  await db.execute(sql`INSERT INTO homologacao_participantes (empresa_id,canal,cliente_id) VALUES (${empresaId},${canal},${c.id})
    ON CONFLICT (empresa_id,canal) DO UPDATE SET cliente_id=EXCLUDED.cliente_id, descoberto_em=NOW()`);
  return { ok: true, clienteId: c.id, nome: c.name };
}

interface Destino { clienteId: number; nome: string; locationId: number; destino: string | null; erro: string | null }

/** Destino real e autorizado do participante no canal. Qualquer dúvida = sem destino e motivo explícito. */
export async function resolverDestino(empresaId: number, canal: Canal): Promise<Destino | { erro: string }> {
  await garantirHomologacao();
  const p = await db.execute(sql`SELECT cliente_id FROM homologacao_participantes WHERE empresa_id=${empresaId} AND canal=${canal}`);
  const clienteId = Number((p.rows[0] as { cliente_id?: number } | undefined)?.cliente_id);
  if (!clienteId) return { erro: "participante_nao_descoberto" };
  const c = await db.execute(sql`SELECT c.name,c.location_id,c.phone,c.telegram_chat_id,v.telefone FROM clients c
    LEFT JOIN evolution_vinculos_cliente v ON v.empresa_id=c.empresa_id AND v.cliente_id=c.id
    WHERE c.id=${clienteId} AND c.empresa_id=${empresaId} AND c.status='active' AND c.deleted_at IS NULL`);
  const x = c.rows[0] as { name: string; location_id: number; phone: string | null; telegram_chat_id: string | null; telefone: string | null } | undefined;
  if (!x) return { erro: "cliente_inativo_ou_inexistente" };
  if (canal === "telegram") {
    if (!x.telegram_chat_id) return { erro: "sem_chat_telegram_vinculado" };
    let permitidos: unknown = [];
    try { permitidos = JSON.parse((await getSetting("atendimento.ia.permitidos")) ?? "[]"); } catch { permitidos = []; }
    if (!Array.isArray(permitidos) || !permitidos.includes(clienteId)) return { erro: "cliente_fora_da_lista_autorizada_do_atendimento" };
    return { clienteId, nome: x.name, locationId: x.location_id, destino: x.telegram_chat_id, erro: null };
  }
  const destino = x.telefone ?? telefoneCanonico(x.phone);
  if (!destino) return { erro: "sem_telefone_whatsapp_vinculado" };
  if (!contatoAutorizado(destino)) return { erro: "contato_nao_autorizado_na_homologacao" };
  if (!(await lerConfig(empresaId))) return { erro: "evolution_nao_configurada" };
  return { clienteId, nome: x.name, locationId: x.location_id, destino, erro: null };
}

/** Resposta esperada, calculada do catálogo e das orientações aprovadas da clínica. Nada digitado à mão. */
export async function respostaEsperada(empresaId: number, d: { clienteId: number; locationId: number }, caso: { tipo: TipoCaso; texto: string; assunto: string | null }): Promise<string> {
  const partes: string[] = [];
  if (caso.tipo === "documento" || caso.tipo === "misto") {
    const cat = await listarCatalogo({ clienteId: d.clienteId, empresaId, locationId: d.locationId });
    partes.push(descreverSelecao(cat, caso.texto).descricao);
  }
  if (caso.tipo === "substancias") {
    const s = await substanciasUtilizadas(d.clienteId, empresaId);
    // Só referência à fonte (prontuário): a lista de substâncias NÃO é copiada para o registro da homologação.
    partes.push(s.length ? `${s.length} substância(s) distinta(s) nas prescrições emitidas do prontuário (fonte: prescription_items); a resposta deve listá-las a partir da fonte.` : "Nenhuma prescrição emitida com substâncias. Esperado: encaminhar para a equipe.");
  }
  if (caso.tipo === "orientacao" || caso.tipo === "misto") {
    const r = await db.execute(sql`SELECT id,tema,perguntas_exemplo,aliases,resposta,assunto,prioridade FROM orientacoes_aprovadas WHERE empresa_id=${empresaId} AND status='aprovada'`);
    type L = { id: number; tema: string; perguntas_exemplo: string; aliases: string[] | null; resposta: string; assunto: string | null; prioridade: number };
    const lista: OrientacaoCadastrada[] = (r.rows as L[]).map((o) => ({ id: Number(o.id), tema: o.tema, resposta: o.resposta, perguntasExemplo: o.perguntas_exemplo,
      exemplos: o.perguntas_exemplo.split(/[,|\n]/).map((t) => t.trim()).filter(Boolean), aliases: o.aliases ?? [], assunto: o.assunto, prioridade: o.prioridade }));
    const alvo = caso.assunto ? lista.filter((o) => o.assunto === caso.assunto) : lista;
    const m = casarOrientacao(caso.tipo === "misto" ? (caso.assunto ?? caso.texto) : caso.texto, alvo.length ? alvo : lista);
    partes.push(m.tipo === "achou" ? `Orientação aprovada ${m.orientacao.id} (${m.regra}): ${m.orientacao.resposta}` : "Nenhuma orientação aprovada casa. Esperado: encaminhar para a equipe.");
  }
  return partes.join(" | ");
}

export function textoInstrucao(canal: Canal, numero: number, textoCaso: string): string {
  return `Homologação da Central, pergunta ${numero}. Por favor, envie agora, neste mesmo chat, exatamente esta mensagem:\n\n${textoCaso}\n\nDepois aguarde a resposta do atendimento. Esta é uma mensagem de teste combinada com a equipe.`;
}

async function enviar(empresaId: number, canal: Canal, dest: Destino, texto: string, usuarioId: number | null) {
  if (canal === "whatsapp") {
    const r = await enviarTextoEvolution(empresaId, dest.destino!, texto, "homologacao_central", usuarioId);
    return { aceito: r.accepted, erro: r.accepted ? null : (r.error ?? "falha"), providerId: r.providerId ?? null };
  }
  const r = await sendTelegram(dest.destino!, escaparHtmlTelegram(texto), { disableWebPagePreview: true });
  // Mock (sem token) nunca conta como enviado.
  const aceito = r.sent && !r.mock && Boolean(r.messageId);
  return { aceito, erro: aceito ? null : (r.mock ? "telegram_sem_token_modo_simulado" : (r.error ?? "falha")), providerId: r.messageId ? String(r.messageId) : null };
}

/** Um clique: pergunta N no WhatsApp e N+1 no Telegram, em sequência. Só avança com novo clique. */
export async function proximaRodada(empresaId: number, usuarioId: number | null) {
  await garantirHomologacao();
  const { presencaAtiva } = await import("./homologacao-supervisor");
  if (!usuarioId || !await presencaAtiva(empresaId)) {
    return { fim: false as const, rodada: null, aguardandoSupervisor: true as const, resultados: [] };
  }
  const { preflightRodada1 } = await import("./homologacao-preflight");
  if ((await preflightRodada1(empresaId)).decisao !== "GO") {
    return { fim: false as const, rodada: null, aguardandoVerificacoes: true as const, resultados: [] };
  }
  // Cada canal só recebe a próxima pergunta depois que a resposta anterior foi APROVADA (ou liberada de forma explícita). Nunca por tempo.
  const { canaisLivres } = await import("./homologacao-supervisor");
  const livres = await canaisLivres(empresaId);
  if (livres.length === 0) return { fim: false as const, rodada: null, aguardandoAprovacao: true as const, resultados: [] };
  const ult = (await db.execute(sql`SELECT COALESCE(MAX(rodada),0)::int AS r FROM homologacao_execucoes WHERE empresa_id=${empresaId}`)).rows[0] as { r: number };
  // Casos ainda sem envio comprovado pelo provedor; envio que falhou é repetido no próximo clique.
  const casos = (await db.execute(sql`SELECT k.id,k.ordem,k.titulo,k.texto,k.tipo,k.assunto FROM homologacao_casos k
    WHERE k.ativo AND NOT EXISTS (SELECT 1 FROM homologacao_execucoes e WHERE e.empresa_id=${empresaId} AND e.caso_id=k.id AND e.despachado_em IS NOT NULL)
    ORDER BY k.ordem LIMIT ${livres.length}`)).rows as Array<{ id: number; ordem: number; titulo: string; texto: string; tipo: TipoCaso; assunto: string | null }>;
  if (casos.length === 0) return { fim: true as const, resultados: [] };
  const rodada = ult.r + 1;
  const resultados: Array<{ canal: Canal; casoId: number; statusEnvio: string; erro: string | null }> = [];
  const canais: Canal[] = livres;
  for (let i = 0; i < canais.length; i++) {
    const caso = casos[i];
    if (!caso) break;
    const canal = canais[i];
    const dest = await resolverDestino(empresaId, canal);
    if ("erro" in dest && !("clienteId" in dest)) {
      const p = await db.execute(sql`SELECT cliente_id FROM homologacao_participantes WHERE empresa_id=${empresaId} AND canal=${canal}`);
      const cid = Number((p.rows[0] as { cliente_id?: number } | undefined)?.cliente_id ?? 0);
      if (cid) {
        await db.execute(sql`INSERT INTO homologacao_execucoes (empresa_id,rodada,caso_id,canal,cliente_id,texto_caso,status_envio,erro_envio,status_final,motivo,criado_por)
          VALUES (${empresaId},${rodada},${caso.id},${canal},${cid},${caso.texto},'nao_enviado',${dest.erro},'nao_enviado',${dest.erro},${usuarioId}) ON CONFLICT DO NOTHING`);
      }
      resultados.push({ canal, casoId: caso.id, statusEnvio: "nao_enviado", erro: dest.erro });
      continue;
    }
    const d = dest as Destino;
    const { decidirControle } = await import("./atendimento-controle");
    const controle = await decidirControle({ empresaId, canal, clienteId: d.clienteId });
    if (controle.acao === "bloqueado") {
      resultados.push({ canal, casoId: caso.id, statusEnvio: "bloqueado", erro: controle.motivo ?? "canal_bloqueado" });
      continue;
    }
    const esperado = await respostaEsperada(empresaId, d, caso).catch((e) => `erro_ao_calcular: ${(e as Error).message}`);
    const ins = await db.execute(sql`INSERT INTO homologacao_execucoes (empresa_id,rodada,caso_id,canal,cliente_id,destino_mascarado,texto_caso,resposta_esperada,criado_por)
      VALUES (${empresaId},${rodada},${caso.id},${canal},${d.clienteId},${canal === "whatsapp" ? mascararContato(d.destino!) : `chat …${d.destino!.slice(-3)}`},${caso.texto},${esperado},${usuarioId})
      ON CONFLICT DO NOTHING RETURNING id`);
    const id = Number((ins.rows[0] as { id?: number } | undefined)?.id);
    if (!id) { resultados.push({ canal, casoId: caso.id, statusEnvio: "ja_existente", erro: null }); continue; }
    let env: { aceito: boolean; erro: string | null; providerId: string | null };
    try { env = await enviar(empresaId, canal, d, textoInstrucao(canal, caso.ordem, caso.texto), usuarioId); }
    catch (e) { env = { aceito: false, erro: `excecao:${(e as Error).name}`, providerId: null }; }
    await db.execute(sql`UPDATE homologacao_execucoes SET despachado_em=CASE WHEN ${env.aceito} THEN NOW() ELSE NULL END,
      status_envio=${env.aceito ? "aceito_pelo_provedor" : "falha"},erro_envio=${env.erro},provider_id=${env.providerId},
      status_final=${env.aceito ? "aguardando_cliente" : "nao_enviado"},motivo=${env.erro} WHERE id=${id}`);
    resultados.push({ canal, casoId: caso.id, statusEnvio: env.aceito ? "aceito_pelo_provedor" : "falha", erro: env.erro });
  }
  return { fim: false as const, rodada, resultados };
}

/** Lê evidências reais: entrada do cliente pelo webhook e saída do motor, com status do provedor. */
export async function atualizarEvidencias(empresaId: number): Promise<void> {
  await garantirHomologacao();
  const r = await db.execute(sql`SELECT e.id,e.canal,e.cliente_id,e.despachado_em,e.texto_caso FROM homologacao_execucoes e
    WHERE e.empresa_id=${empresaId} AND e.status_final IN ('aguardando_cliente','aguardando_motor','falha_envio_resposta','resposta_incerta','saida_ambigua') AND e.despachado_em IS NOT NULL`);
  for (const x of r.rows as Array<{ id: number; canal: Canal; cliente_id: number; despachado_em: string; texto_caso: string }>) {
    if (x.canal === "telegram") {
      const cands = (await db.execute(sql`SELECT id,texto,recebida_em FROM telegram_inbox_messages WHERE empresa_id=${empresaId} AND cliente_id=${x.cliente_id}
        AND direcao='entrada' AND recebida_em>${x.despachado_em} ORDER BY id LIMIT 30`)).rows as Array<{ id: number; texto: string; recebida_em: string }>;
      const ent = cands.find((c) => entradaCorrespondeAoCaso(x.texto_caso, c.texto));
      if (!ent) continue;
      // A referência da saída e o identificador real vêm da MESMA reserva de envio.
      // Histórico sem essa prova permanece pendente; não inferir por proximidade de horário.
      const { buscarSaidaTelegramCorrelacionada } = await import("./homologacao-evidencia-telegram");
      const sai = await buscarSaidaTelegramCorrelacionada(db, { empresaId, clienteId: x.cliente_id, entradaId: Number(ent.id) });
      const est = (await db.execute(sql`SELECT estado,desfecho FROM telegram_atendimento_respostas WHERE inbox_message_id=${ent.id}`)).rows[0] as { estado?: string; desfecho?: string } | undefined;
      const provedorOk = !!sai;
      await db.execute(sql`UPDATE homologacao_execucoes SET entrada_em=${ent.recebida_em},entrada_ref=${`tg:${ent.id}`},saida_ref=${provedorOk ? `tg:${sai!.id}` : null},resposta_real_em=${provedorOk ? sai!.recebida_em : null},
        status_provedor_resposta=${sai?.estado ?? est?.estado ?? null},motivo=${est?.desfecho ?? est?.estado ?? null},
        status_final=${provedorOk ? "respondido" : "aguardando_motor"} WHERE id=${x.id}`);
    } else {
      const v = (await db.execute(sql`SELECT telefone FROM evolution_vinculos_cliente WHERE empresa_id=${empresaId} AND cliente_id=${x.cliente_id}`)).rows[0] as { telefone?: string } | undefined;
      if (!v?.telefone) continue;
      const cands = (await db.execute(sql`SELECT id,corpo,criado_em FROM evolution_mensagens WHERE empresa_id=${empresaId} AND cliente_id=${x.cliente_id} AND contato=${v.telefone}
        AND direcao='entrada' AND criado_em>${x.despachado_em} ORDER BY id LIMIT 30`)).rows as Array<{ id: number; corpo: string; criado_em: string }>;
      const ent = cands.find((c) => entradaCorrespondeAoCaso(x.texto_caso, c.corpo));
      if (!ent) continue;
      const tentativas = await (await import("./homologacao-evidencia-whatsapp")).listarTentativasWhatsappCorrelacionadas(db,
        {empresaId,clienteId:x.cliente_id,entradaId:Number(ent.id)});
      const ambigua=tentativas.length>1;
      const sai=tentativas.length===1?tentativas[0]:undefined;
      const ok = sai && identificadorProvedor({providerId:sai.provider_id},"whatsapp") && ["aceito", "enviado", "entregue", "lido"].includes(sai.estado);
      const resultado=ambigua?"saida_ambigua":!sai?"aguardando_motor":ok?"respondido":
        ["falha","erro"].includes(sai.estado)?"falha_envio_resposta":"resposta_incerta";
      await db.execute(sql`UPDATE homologacao_execucoes SET entrada_em=${ent.criado_em},entrada_ref=${`ev:${ent.id}`},saida_ref=${sai ? `ev:${sai.id}` : null},resposta_real_em=${sai?.recebida_em ?? null},
        status_provedor_resposta=${sai?.estado ?? null},motivo=${ambigua?"mais_de_uma_saida_para_a_mesma_entrada":sai?.erro ?? sai?.desfecho_atendimento ?? null},
        status_final=${resultado} WHERE id=${x.id}`);
    }
  }
}

export async function painel(empresaId: number) {
  await (await import("./homologacao-supervisor")).garantirSupervisor();
  await atualizarEvidencias(empresaId);
  const participantes = (await db.execute(sql`SELECT p.canal,p.cliente_id,c.name FROM homologacao_participantes p JOIN clients c ON c.id=p.cliente_id
    AND c.empresa_id=p.empresa_id AND c.status='active' AND c.deleted_at IS NULL WHERE p.empresa_id=${empresaId}`)).rows;
  const execucoes = (await db.execute(sql`SELECT e.*,k.codigo,k.titulo FROM homologacao_execucoes e JOIN homologacao_casos k ON k.id=e.caso_id
    WHERE e.empresa_id=${empresaId} ORDER BY e.rodada DESC,e.id DESC LIMIT 100`)).rows;
  const total = Number(((await db.execute(sql`SELECT COUNT(*)::int AS n FROM homologacao_casos WHERE ativo`)).rows[0] as { n: number }).n);
  // O texto da resposta é lido ao vivo da mensagem original (sem cópia no registro da homologação).
  const comTexto = [];
  for (const e of execucoes as Array<Record<string, unknown>>) {
    let resposta_real: string | null = null;
    let providerIdResposta: string | null = null;
    let statusAtualProvedor: string | null = null;
    const ref = typeof e.saida_ref === "string" ? e.saida_ref : "";
    const id = Number(ref.split(":")[1]);
    if (id) {
      const q = ref.startsWith("tg:")
        ? await db.execute(sql`SELECT texto AS t FROM telegram_inbox_messages WHERE id=${id} AND empresa_id=${empresaId} AND cliente_id=${e.cliente_id}`)
        : await db.execute(sql`SELECT corpo AS t,provider_id,status FROM evolution_mensagens WHERE id=${id} AND empresa_id=${empresaId} AND cliente_id=${e.cliente_id}`);
      resposta_real = (q.rows[0] as { t?: string } | undefined)?.t ?? null;
      if (ref.startsWith("tg:")) {
        const entradaId = Number(String(e.entrada_ref ?? "").split(":")[1]);
        if (entradaId) {
          const { buscarSaidaTelegramCorrelacionada } = await import("./homologacao-evidencia-telegram");
          const evidencia = await buscarSaidaTelegramCorrelacionada(db, { empresaId, clienteId: Number(e.cliente_id), entradaId });
          if (evidencia?.id == id) { providerIdResposta = evidencia.provider_id; statusAtualProvedor = evidencia.estado; }
        }
      } else {
        const dado = q.rows[0] as { provider_id?: string; status?: string } | undefined;
        providerIdResposta = dado?.provider_id ?? null;
        statusAtualProvedor = dado?.status ?? null;
      }
    }
    comTexto.push({ ...e, resposta_real, providerIdResposta,
      status_provedor_resposta: statusAtualProvedor ?? e.status_provedor_resposta });
  }
  return { participantes, execucoes: comTexto, totalCasos: total };
}
