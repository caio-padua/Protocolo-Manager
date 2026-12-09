// Estado da Central PAXMKT, decidido SÓ a partir do que o servidor respondeu. Falha fechada:
// qualquer coisa fora do esperado vira "erro" (nunca "liberado").
export const MODULOS_PAXMKT = [
  { id: "paxtraffic", nome: "PAXTRAFFIC", funcao: "Tráfego e anúncios" },
  { id: "paxlead", nome: "PAXLEAD", funcao: "Captação de interessados" },
  { id: "paxcrm", nome: "PAXCRM", funcao: "Relacionamento comercial" },
  { id: "paxbrand", nome: "PAXBRAND", funcao: "Marca e identidade" },
] as const;

export type ModuloEntrada = { id: string; nome: string; contratado: boolean; estado: string };
export type EstadoCentral =
  | { tipo: "carregando" }
  | { tipo: "erro"; mensagem: string }
  | { tipo: "bloqueado" }
  | { tipo: "liberado"; modulos: { id: string; nome: string; funcao: string; contratado: boolean }[] };

type Resp = { status: number; json: unknown };
const MSG_ERRO = "Não foi possível confirmar a licença do PAXMKT. O acesso permanece bloqueado.";

/** licenca = resposta de GET /paxmkt/licenca; entrada = resposta de GET /paxmkt/entrada (só consultada se contratado). */
export function decidirCentral(licenca: Resp | null, entrada: Resp | null): EstadoCentral {
  if (!licenca || licenca.status !== 200) return { tipo: "erro", mensagem: MSG_ERRO };
  const l = licenca.json as { contratado?: unknown } | null;
  if (!l || typeof l.contratado !== "boolean") return { tipo: "erro", mensagem: MSG_ERRO };
  if (!l.contratado) return { tipo: "bloqueado" };
  if (!entrada || entrada.status !== 200) {
    // Licença some entre as duas chamadas (revogada na hora): o servidor responde 403 e a tela volta a bloquear.
    if (entrada?.status === 403) return { tipo: "bloqueado" };
    return { tipo: "erro", mensagem: MSG_ERRO };
  }
  const e = entrada.json as { produto?: unknown; submodulos?: unknown } | null;
  if (!e || e.produto !== "PAXMKT" || !Array.isArray(e.submodulos)) return { tipo: "erro", mensagem: MSG_ERRO };
  const lista = e.submodulos as ModuloEntrada[];
  return {
    tipo: "liberado",
    modulos: MODULOS_PAXMKT.map((m) => ({ ...m, contratado: lista.some((s) => s.id === m.id && s.contratado === true) })),
  };
}
