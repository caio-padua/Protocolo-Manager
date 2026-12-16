// Porta única do envio do cliente ao cofre: escolha válida + selo do servidor + termo assinado.
import { validarEscolha, type AreaCofre, type TipoCofre } from "./catalogo";
import { lerSelo, regraEfetiva, type Selo } from "./rigor";

export type Liberado = { ok: true; area: AreaCofre; tipo: TipoCofre; selo: Selo } | { ok: false; status: number; error: string };

export async function exigirEnvioConferido(o: { clientId: number; empresaId: number; area: unknown; natureza: unknown; tipo: unknown; selo: unknown; grupo: unknown }): Promise<Liberado> {
  const e = validarEscolha(o.area, o.natureza, o.tipo);
  if ("erro" in e) return { ok: false, status: e.status, error: e.erro };
  if (e.area.id === "odontologia" && e.tipo.natureza === "exame") return { ok: false, status: 400, error: "Exame odontológico segue a trilha própria (radiografia, tomografia, escaneamento, fotografia)." };
  const selo = typeof o.selo === "string" ? lerSelo(o.selo) : null;
  if (!selo || selo.clientId !== o.clientId || selo.perfil !== e.area.perfil || typeof o.grupo !== "string" || selo.grupo !== o.grupo) {
    return { ok: false, status: 403, error: "Conferência ausente, vencida ou de outro envio. Confira o arquivo de novo." };
  }
  const regra = await regraEfetiva(e.area.perfil, o.empresaId);
  if (selo.rigor !== regra.rigor) return { ok: false, status: 409, error: "O nível de conferência mudou. Confira o arquivo de novo." };
  if (regra.rigor !== "nome" && selo.status !== "confirmado") return { ok: false, status: 422, error: "Identidade não confirmada no nível de conferência vigente. Arquivo não gravado." };
  if (selo.consentimentoId === 0) return { ok: false, status: 422, error: "Falta a assinatura do termo de responsabilidade." };
  return { ok: true, area: e.area, tipo: e.tipo, selo };
}
