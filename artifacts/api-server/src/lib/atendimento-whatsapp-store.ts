import { db, pool } from "@workspace/db";
import { sql } from "drizzle-orm";
import type { EntradaAtendimento, PlanoAtendimento } from "./atendimento-telegram";
import type { DepsOperacionaisWhatsapp, IntencaoWhatsapp } from "./atendimento-whatsapp";
import { carregarFrases, type ChaveFrase } from "./telegram-frases";
import { planejarAgendamentoCliente } from "./telegram-agendamento-store";
import { classificarIntencaoComIA, registrarPerguntaInedita } from "./atendimento-aprendizado-whatsapp";
import { consultarIntencaoGlobal } from "./base-global-intencoes";
import { consultarConhecimentoGlobal, promoverPerguntaParaGlobal } from "./global-conhecimento";
import { baseUrlFromEnv } from "./messaging/base-url.js";
import { brtISODate } from "./brt";
import { modeloTexto, renderTexto, type CategoriaOperacional } from "./comunicacao-padrao";
import { getNomeAssistenteAtendimento } from "./atendimento-ia-config";
import { lerConfigClinica, variaveisDaClinica } from "./atendimento-central-store";
import { renderizarVariaveis } from "./atendimento-deterministico";
import { menuDaClinica, montarMenuNumerado } from "./atendimento-acoes";
import { createHash } from "node:crypto";

/** Versão estável do menu: muda quando qualquer código, rótulo, ordem ou alias muda na curadoria. */
export function versaoDoMenu(acoes: Array<{ codigo: string; rotulo: string; ordem: number; aliases: string[] }>): string {
  return createHash("sha256").update(JSON.stringify(acoes.map((a) => [a.codigo, a.rotulo, a.ordem, a.aliases]))).digest("hex").slice(0, 12);
}

/** Frases sem categoria própria de modelo por clínica (texto vem da tela Frases do Assistente). */
const SEM_MODELO_DA_CLINICA = new Set(["resposta_quem_e_dr_caio", "resposta_preco_consulta", "continuidade_ajuda", "abertura_consulta_agendada", "abertura_protocolo_andamento", "abertura_paciente_antigo", "abertura_contato_novo", "atendimento_endereco", "atendimento_esclarecer", "atendimento_nao_reconhecida", "atendimento_abertura_livre"]);

/**
 * Agenda (calendário interno) NÃO é local. A sessão guarda o NOME da agenda em `unit`; o paciente só vê o
 * endereço físico vinculado a ela (locations, ou o endereço externo da própria agenda) com o nome oficial da clínica.
 * Tipo: agenda de medicina = consulta médica; enfermagem = aplicação/procedimento. Nome de agenda nunca sai.
 */
export async function resolverLocalFisicoDaAgenda(empresaId: number, nomeAgenda: string | null):
  Promise<{ endereco: string | null; atendimento: "consulta" | "aplicacao" }> {
  const emp = await db.execute(sql`SELECT nome,endereco,bairro,cidade,estado FROM empresas WHERE id=${empresaId}`);
  const em = emp.rows[0] as { nome?: string; endereco?: string | null; bairro?: string | null; cidade?: string | null; estado?: string | null } | undefined;
  const nomeClinica = (em?.nome ?? "").replace(/Padua/g, "Pádua").trim();
  const monta = (log: string | null | undefined, num: string | null | undefined, bairro: string | null | undefined, cidade: string | null | undefined, uf: string | null | undefined) => {
    const rua = [log?.trim(), num?.trim()].filter(Boolean).join(", ");
    const cid = [cidade?.trim(), uf?.trim()].filter(Boolean).join("/");
    const corpo = [rua, bairro?.trim(), cid].filter(Boolean).join(", ");
    return corpo ? [nomeClinica, corpo].filter(Boolean).join(" — ") : null;
  };
  const a = nomeAgenda?.trim()
    ? await db.execute(sql`SELECT r.kind,r.modality,r.external_logradouro,r.external_numero,r.external_bairro,r.external_cidade,r.external_uf,
        l.logradouro,l.numero,l.bairro,l.cidade,l.estado
        FROM agenda_resources r LEFT JOIN locations l ON l.id=r.location_id
        WHERE r.empresa_id=${empresaId} AND r.name=${nomeAgenda.trim()} LIMIT 1`)
    : { rows: [] as unknown[] };
  const r = a.rows[0] as Record<string, string | null> | undefined;
  if (!r) {
    // Sem agenda vinculada, mas o agendamento traz o nome da própria clínica: usa o endereço cadastrado da clínica.
    const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
    if (nomeAgenda?.trim() && nomeClinica && em?.endereco?.trim() && semAcento(nomeAgenda) === semAcento(nomeClinica)) {
      const cid = [em.cidade?.trim(), em.estado?.trim()].filter(Boolean).join("/");
      return { endereco: [nomeClinica, [em.endereco.trim(), em.bairro?.trim(), cid].filter(Boolean).join(", ")].join(" — "), atendimento: "consulta" };
    }
    return { endereco: null, atendimento: "consulta" };
  }
  const atendimento = r.kind === "enfermagem" ? "aplicacao" as const : "consulta" as const;
  let endereco = monta(r.logradouro, r.numero, r.bairro, r.cidade, r.estado)
    ?? monta(r.external_logradouro, r.external_numero, r.external_bairro, r.external_cidade, r.external_uf);
  // Agenda sem local cadastrado e de sede: usa o endereço da própria empresa. Nunca inventa para online/externa.
  if (!endereco && r.modality === "local" && em?.endereco?.trim()) {
    endereco = [nomeClinica, [em.endereco.trim(), em.bairro?.trim(), [em.cidade?.trim(), em.estado?.trim()].filter(Boolean).join("/")].filter(Boolean).join(", ")].filter(Boolean).join(" — ");
  }
  return { endereco, atendimento };
}

/** Interruptor por clínica do menu numerado. Sem registro = ligado (nada é apagado); só o valor "false" desliga. */
export const chaveMenuNumerado = (empresaId: number) => `atendimento.menu_numerado.ativo.${empresaId}`;
export async function menuNumeradoLigado(empresaId: number): Promise<boolean> {
  const r = await db.execute(sql`SELECT value FROM app_settings WHERE key=${chaveMenuNumerado(empresaId)}`);
  return (r.rows[0] as { value?: string } | undefined)?.value !== "false";
}

/** Somente leituras do cliente/clínica resolvidos pelo webhook; reserva exige revalidação adicional. */
export function depsOperacionaisWhatsapp(
  e: EntradaAtendimento, autorizarAcao?: () => Promise<boolean>,
): DepsOperacionaisWhatsapp {
  return {
    menuNumeradoAtivo: () => menuNumeradoLigado(e.empresaId),
    menuClinica: async () => {
      const m = await menuDaClinica(e.empresaId);
      return { acoes: m.acoes, versao: versaoDoMenu(m.acoes) };
    },
    menuEntregueVersao: async () => {
      const r = await pool.query(`SELECT i.plano_atendimento->'fonteOperacional'->'variaveis'->>'versao' AS versao
        FROM evolution_mensagens i
        WHERE i.empresa_id=$1 AND i.cliente_id=$2 AND i.contato=$3 AND i.direcao='entrada' AND i.id<>$4
          AND i.plano_atendimento->>'intencao'='menu' AND i.criado_em>NOW()-interval '30 minutes'
        ORDER BY i.id DESC LIMIT 1`, [e.empresaId, e.clienteId, e.chatId, e.inboxMessageId - 1_000_000_000_000]);
      return (r.rows[0]?.versao as string | undefined) ?? null;
    },
    menuAtivo: async () => {
      const r = await pool.query(`SELECT i.plano_atendimento->>'intencao' AS intencao,i.processamento,
          EXISTS(SELECT 1 FROM evolution_mensagens s WHERE s.empresa_id=i.empresa_id
            AND s.mensagem_origem_id=i.id AND s.contato=i.contato AND s.status IN ('entregue','lido')) AS entregue
        FROM evolution_mensagens i
        WHERE i.empresa_id=$1 AND i.cliente_id=$2 AND i.contato=$3 AND i.direcao='entrada'
          AND i.id<>$4 AND i.criado_em>NOW()-interval '30 minutes'
        ORDER BY i.id DESC LIMIT 1`, [e.empresaId,e.clienteId,e.chatId,e.inboxMessageId - 1_000_000_000_000]);
      return r.rows[0]?.intencao === "menu" && r.rows[0]?.processamento === "concluido" && r.rows[0]?.entregue === true;
    },
    curriculoDisponivel: async () => Boolean((await lerConfigClinica(e.empresaId)).curriculoMedico),
    frase: async (chave, vars) => {
      // Menu e respostas de texto fixo vêm SEMPRE da curadoria viva: se mudou depois do plano, a conferência de saída reprova.
      if (chave === "atendimento_menu_clinica") {
        const m = await menuDaClinica(e.empresaId);
        if (!m.acoes.length) throw new Error("menu_da_clinica_vazio");
        return montarMenuNumerado(m.acoes, "Como podemos ajudar?");
      }
      if (chave === "atendimento_acao_texto") {
        const a = (await menuDaClinica(e.empresaId)).acoes.find((x) => x.codigo === vars?.codigo);
        const t = (a?.parametros as { texto?: unknown } | undefined)?.texto;
        if (typeof t !== "string" || !t.trim()) throw new Error("acao_texto_indisponivel");
        return t.trim();
      }
      // Currículo do médico titular: texto cadastrado PELA clínica, com variáveis do próprio cadastro.
      if (chave === "resposta_quem_e_dr_caio") {
        const cfg = await lerConfigClinica(e.empresaId);
        if (!cfg.curriculoMedico) throw new Error("curriculo_nao_cadastrado");
        const r = renderizarVariaveis(cfg.curriculoMedico, await variaveisDaClinica(e.empresaId));
        if (r.faltando.length) throw new Error(`variavel_ausente:${r.faltando.join(",")}`);
        return r.texto;
      }
      // Modelo sobrescrito pela própria clínica prevalece; padrão continua
      // vindo da tela Frases do Assistente, sem congelar edições posteriores.
      const modelo = SEM_MODELO_DA_CLINICA.has(chave)
        ? { origem: "padrao" as const, texto: "" }
        : await modeloTexto(e.empresaId, chave as CategoriaOperacional);
      if (modelo.origem === "clinica") {
        const r = await db.execute(sql`SELECT nome FROM empresas WHERE id=${e.empresaId}`);
        const clinica = (r.rows[0] as {nome?:string}|undefined)?.nome;
        if (!clinica) throw new Error("clinica_nao_encontrada");
        const assistente = await getNomeAssistenteAtendimento(e.empresaId);
        if (!assistente && modelo.texto.includes("{assistente}")) throw new Error("assistente_nao_configurada");
        return renderTexto(modelo.texto,{...vars,nome:e.clienteNome,clinica,assistente:assistente ?? ""});
      }
      return (await carregarFrases())(chave as ChaveFrase, vars);
    },
    endereco: async () => {
      const r = await db.execute(sql`SELECT nome,endereco,bairro,cidade,estado,cep FROM empresas WHERE id=${e.empresaId}`);
      const x = r.rows[0] as {nome?:string|null;endereco?:string|null;bairro?:string|null;cidade?:string|null;estado?:string|null;cep?:string|null}|undefined;
      if (!x?.endereco?.trim()) return null;
      const cidade = [x.cidade?.trim(), x.estado?.trim()].filter(Boolean).join("/");
      // Uma informação por linha; o marcador de localização abre o bloco. Tudo vem do cadastro da empresa.
      const linhas = [x.nome?.trim(), x.endereco.trim(), x.bairro?.trim(), cidade, x.cep?.trim() ? `CEP ${x.cep.trim()}` : ""].filter(Boolean) as string[];
      return linhas.map((l, i) => (i === 0 ? `📍 ${l}` : l)).join("\n");
    },
    linkMarcacao: () => `${baseUrlFromEnv().replace(/\/$/, "")}/agendar`,
    statusSilencioso: async () => {
      const c = await db.execute(sql`SELECT name FROM clients WHERE id=${e.clienteId} AND empresa_id=${e.empresaId}`);
      const nome = (c.rows[0] as { name?: string } | undefined)?.name;
      if (!nome) return { tipo: "novo" as const };
      const f = await db.execute(sql`SELECT s.scheduled_date,s.scheduled_time,s.unit FROM sessions s
        WHERE s.empresa_id=${e.empresaId} AND s.client_id=${e.clienteId} AND s.status IN ('scheduled','confirmed')
          AND NOT s.agenda_archived AND s.scheduled_date>=${brtISODate()}
        ORDER BY s.scheduled_date,s.scheduled_time LIMIT 1`);
      const x = f.rows[0] as { scheduled_date: string; scheduled_time: string; unit?: string | null } | undefined;
      if (x) {
        const loc = await resolverLocalFisicoDaAgenda(e.empresaId, x.unit ?? null);
        return { tipo: "consulta" as const, nome, data: x.scheduled_date.split("-").reverse().join("/"), hora: x.scheduled_time.slice(0, 5), unidade: loc.endereco, atendimento: loc.atendimento };
      }
      const p = await db.execute(sql`SELECT 1 FROM protocols WHERE empresa_id=${e.empresaId} AND client_id=${e.clienteId} AND status IN ('active','validated') LIMIT 1`);
      return { tipo: p.rows.length ? "protocolo" as const : "antigo" as const, nome };
    },
    consultarRetorno: async () => {
      const r = await db.execute(sql`SELECT s.scheduled_date,s.scheduled_time FROM sessions s
        JOIN clients c ON c.id=s.client_id AND c.empresa_id=${e.empresaId}
        WHERE s.empresa_id=${e.empresaId} AND s.client_id=${e.clienteId} AND s.protocol_id IS NULL
          AND s.status IN ('scheduled','confirmed') AND NOT s.agenda_archived
          AND s.scheduled_date>=${brtISODate()}
        ORDER BY s.scheduled_date,s.scheduled_time LIMIT 5`);
      const dados = r.rows as {scheduled_date:string;scheduled_time:string}[];
      if (!dados.length) return null;
      return dados.map(x => `${x.scheduled_date.split("-").reverse().join("/")} às ${x.scheduled_time.slice(0,5)}`).join("\n");
    },
    classificarGlobal: e.simulacao ? undefined : async (texto) => {
      const aprendida = await consultarConhecimentoGlobal(e.empresaId, texto).catch(() => null);
      if (aprendida) {
        const m: Record<string, IntencaoWhatsapp> = { agendar: "agendar", retorno: "retorno", orcamento: "orcamento", documentos: "documentos", exames: "exames", endereco: "endereco", humano: "humano", menu: "menu" };
        const i = aprendida.intencao ? m[aprendida.intencao] : undefined;
        if (i) return i;
      }
      const g = await consultarIntencaoGlobal(e.empresaId, texto);
      const mapa: Record<string, IntencaoWhatsapp> = { "agendamento:marcar": "agendar", "agendamento:consultar": "retorno", "agendamento:remarcar": "agendar",
        "financeiro:orcamento": "orcamento", "receitas_exames:receitas": "documentos", "receitas_exames:exames": "exames", "receitas_exames:segunda_via": "documentos",
        "triagem_clinica:equipe": "humano", "recepcao:menu": "menu" };
      return g ? (mapa[`${g.tronco}:${g.ramo}`] ?? null) : null;
    },
    // IA só classifica (lista fechada) quando a clínica habilitou; padrão desligado e nunca em simulação.
    classificarIA: e.simulacao ? undefined : async (texto) => {
      if (!(await lerConfigClinica(e.empresaId)).iaClassificacaoHabilitada) return null;
      const r = await classificarIntencaoComIA(texto, e.empresaId, String(e.inboxMessageId));
      return r === "outra" ? null : r;
    },
    registrarInedita: async (texto, intencao, origem) => {
      if (e.simulacao) return;
      await registrarPerguntaInedita({ empresaId: e.empresaId, canal: e.canal ?? "whatsapp", texto, intencao, origemIntencao: origem });
      // Aprendizado entre clínicas: só com consentimento, anonimizado e sem dado clínico; falha aqui nunca afeta o atendimento.
      await promoverPerguntaParaGlobal({ empresaId: e.empresaId, pergunta: texto, por: "motor_automatico" }).catch(() => undefined);
    },
    agendar: async (texto) => {
      const ag = await planejarAgendamentoCliente({
        empresaId:e.empresaId,clienteId:e.clienteId,inboxMessageId:e.inboxMessageId,texto,
        canal:"whatsapp",somenteLeitura:Boolean(e.simulacao),semIA:true,autorizarAcao,
      });
      if (!ag.tratada) return null;
      return {
        resposta:ag.resposta,pausa:ag.pausa,alerta:ag.alerta,desfecho:"agendamento_conduzido",
        caminhoResolucao:ag.caminhoResolucao,orientacaoId:null,faqId:null,
        interpreteChamado:false,conferenteChamado:false,aprendizChamado:false,
      } satisfies PlanoAtendimento;
    },
  };
}
