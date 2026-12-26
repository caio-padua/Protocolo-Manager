// PAXODONTO · REFERENCIA DAS DECISOES (tres depoimentos, caderno humano, revisao por impressao digital)
import { createHash } from "node:crypto";
import type { Origem } from "./regua";

export type Rotulo = 0 | number;                       // 0 sem resposta · 1 gengiva · FDI dente · 100+FDI cervical
export interface VotoC { gengiva: number; dente: number; cervical: number; vistasDeFrente: number }
export interface DepoG { rotulo: Rotulo; confiante: boolean; distFronteiraMm: number; fdiVizinho?: number }
export interface Evento {
  id: number; papel: "dentista" | "protetico" | "tecnico" | "paciente"; tipo: "confirmar" | "rejeitar" | "reatribuir" | "destravar";
  triangulos: number[]; rotulo: Rotulo; stlSha256: string;
}
export interface Regra { versao: string; fracaoForte: number; fracaoCervical: number; votosMinCervical: number; vistasMin: number; pertoMm: number }
export interface Decisao { rotulo: Rotulo; origem: Origem; contraAsDuas?: boolean }

/** A camada H nunca e gravada como verdade: e sempre relida do caderno (so acrescenta; desfazer e um evento novo). */
export function camadaHumana(caderno: Evento[], stlSha256: string, n: number): (Rotulo | null)[] {
  const h: (Rotulo | null)[] = new Array<Rotulo | null>(n).fill(null);
  for (const e of [...caderno].sort((a, b) => a.id - b.id)) {
    if (e.stlSha256 !== stlSha256) continue;           // STL diferente nao herda marcacao
    for (const t of e.triangulos) if (t >= 0 && t < n) h[t] = e.tipo === "destravar" ? null : e.rotulo;
  }
  return h;
}
/** Soma comutativa: a ordem das vistas nao muda o resultado. */
export function somarVistas(vistas: VotoC[][], n: number): VotoC[] {
  const s: VotoC[] = Array.from({ length: n }, () => ({ gengiva: 0, dente: 0, cervical: 0, vistasDeFrente: 0 }));
  for (const v of vistas) v.forEach((x, i) => { s[i].gengiva += x.gengiva; s[i].dente += x.dente; s[i].cervical += x.cervical; s[i].vistasDeFrente += x.vistasDeFrente; });
  return s;
}
/** A coloracao diz so o TECIDO. O numero do dente nunca vem dela: vem de G (contagem ao longo do arco). */
function tecidoForte(c: VotoC | undefined, r: Regra): "gengiva" | "dente" | "cervical" | null {
  if (!c || c.vistasDeFrente < r.vistasMin) return null;
  const total = c.gengiva + c.dente + c.cervical; if (total <= 0) return null;
  if (c.gengiva / total >= r.fracaoForte) return "gengiva";
  if ((c.dente + c.cervical) / total >= r.fracaoForte) return c.cervical / total >= r.fracaoCervical && c.cervical >= r.votosMinCervical ? "cervical" : "dente";
  return null;
}
const tecidoDe = (rot: Rotulo): "gengiva" | "dente" | "cervical" | null => (rot === 1 ? "gengiva" : rot > 100 ? "cervical" : rot >= 11 ? "dente" : null);
const fdiDe = (rot: Rotulo): number => (rot > 100 ? rot - 100 : rot >= 11 ? rot : 0);

export function resolver(h: (Rotulo | null)[], c: (VotoC | undefined)[], g: (DepoG | undefined)[], legado: (Rotulo | undefined)[], r: Regra): Decisao[] {
  return h.map((hum, i) => {
    const forte = tecidoForte(c[i], r); const geo = g[i]; const tg = geo && geo.rotulo !== 0 ? tecidoDe(geo.rotulo) : null;
    if (hum !== null) {                                                                             // 1
      const contra = forte !== null && tg !== null && forte !== tecidoDe(hum) && tg !== tecidoDe(hum);
      return contra ? { rotulo: hum, origem: "HUMANO", contraAsDuas: true } : { rotulo: hum, origem: "HUMANO" };
    }
    if (forte !== null && geo && tg !== null) {
      const mesmoLado = (forte === "gengiva") === (tg === "gengiva");
      const fdi = fdiDe(geo.rotulo);
      if (mesmoLado) return { rotulo: forte === "gengiva" ? 1 : forte === "cervical" ? 100 + fdi : fdi, origem: "ACORDO" };   // 2
      if (geo.distFronteiraMm <= r.pertoMm) {                                                       // 3: a linha anda ate o sulco
        if (forte === "gengiva") return { rotulo: 1, origem: "COLORACAO" };
        const viz = geo.fdiVizinho ?? 0;                  // o numero vem do dente vizinho segundo G, nunca da coloracao
        if (viz >= 11) return { rotulo: forte === "cervical" ? 100 + viz : viz, origem: "COLORACAO" };
        return { rotulo: 0, origem: "INCERTO" };          // sem vizinho conhecido: pergunta, nao palpite
      }
      return { rotulo: 0, origem: "INCERTO" };                                                      // 4
    }
    if (forte !== null) {                                 // 3b: coloracao forte e a geometria nao opinou neste triangulo
      if (forte === "gengiva") return { rotulo: 1, origem: "COLORACAO" };
      const viz = geo?.fdiVizinho ?? 0;
      if (viz >= 11) return { rotulo: forte === "cervical" ? 100 + viz : viz, origem: "COLORACAO" };
      return { rotulo: 0, origem: "INCERTO" };            // e dente, mas ninguem sabe qual: pergunta
    }
    if (geo && tg !== null && geo.confiante) return { rotulo: geo.rotulo, origem: "GEOMETRIA" };   // 5
    const l = legado[i]; if (l !== undefined && l !== 0) return { rotulo: l, origem: "LEGADO" };    // 6
    return { rotulo: 0, origem: "INCERTO" };                                                        // 7
  });
}
/** Impressao digital do CONTEUDO. Mesma entrada, mesma revisao; nunca texto livre. */
export function revisaoId(stlSha256: string, caderno: Evento[], votos: VotoC[], versaoSeparador: string, regra: Regra): string {
  const corpo = JSON.stringify({ stlSha256, caderno: [...caderno].sort((a, b) => a.id - b.id), votos, versaoSeparador, regra });
  return createHash("sha256").update(corpo).digest("hex");
}
