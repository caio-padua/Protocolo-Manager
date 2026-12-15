// MEDALHAO DE VIDRO (CUPULA VALIDADA) — fonte UNICA do simbolo da marca.
// Decisao do CEO 23/06/2026 (IMG_5142/5143): moldura DOURADA fina + cupula de
// vidro perolado restrita ao ARO superior (mix-blend screen).
// O simbolo premium (aura+faixa+faisca) fica GRANDE, quase encostando na moldura.
// 14/12/2026 (Dr. Caio): tone="light" agora = PASTEL (miolo creme, ouro em mistura normal, o vidro
// continua por cima). O espresso antigo continua disponivel como tone="espresso".
// `tone` define o MIOLO: dark = navy (fundo escuro), espresso = espresso quente
// (marrom-cafe). Em AMBOS o miolo e ESCURO de proposito — o simbolo usa mix-blend
// screen e precisa de fundo escuro p/ o ouro saltar; por isso o tom claro usa
// espresso (que nao destoa do creme) em vez de champanhe puro (que apagaria o simbolo).
import "./PaxterSymbolGlass.css";
import type { CSSProperties } from "react";
import { PaxterSymbolPremium } from "./PaxterSymbolPremium";

type Tone = "dark" | "light" | "pastel" | "espresso";

interface PaxterSymbolGlassProps {
  /** Tamanho do simbolo (px). A moldura/raio escalam junto. */
  size?: number;
  /** Mantido por compatibilidade; o medalhao e sempre navy. */
  tone?: Tone;
  className?: string;
  /** Vidro plano: cantos quase retos (radius=4/2) em vez de arredondados.
   *  Elimina a impressao de vidro curvado nas bordas (CEP login). */
  sharp?: boolean;
  /** Folga EXTRA entre o simbolo e a moldura, como fracao do tamanho (0 = medalhao original). */
  respiro?: number;
}

export function PaxterSymbolGlass({ size = 64, tone = "dark", className = "", sharp = false, respiro = 0 }: PaxterSymbolGlassProps) {
  const outerR = sharp ? 4 : Math.max(9, Math.round(size * 0.3));
  const innerR = sharp ? 2 : Math.max(7, outerR - 2);
  const innerPad = Math.max(2, Math.round(size * (0.07 + respiro)));
  // Miolo: escuro = navy (CSS padrao). Claro = ESPRESSO quente (marrom-cafe):
  // tira o azul que destoa do creme, contrasta com o painel claro e mantem o
  // fundo escuro que o simbolo (mix-blend screen) precisa p/ o ouro saltar.
  const innerStyle: CSSProperties =
    tone === "pastel" || tone === "light"
      ? { borderRadius: innerR, padding: innerPad, background: "linear-gradient(180deg, #f8f2e3 0%, #eadfc4 100%)" }
      : tone === "espresso"
      ? { borderRadius: innerR, padding: innerPad, background: "linear-gradient(180deg, #2a2113 0%, #160f06 100%)" }
      : { borderRadius: innerR, padding: innerPad };
  return (
    <span
      className={`pax-medallion ${className}`}
      style={{ borderRadius: outerR, ["--pax-r" as keyof CSSProperties]: `${outerR}px` } as CSSProperties}
      aria-hidden="true"
    >
      <span className="pax-medallion-inner" style={innerStyle}>
        <PaxterSymbolPremium size={size} fundoClaro={tone === "pastel" || tone === "light"} />
      </span>
    </span>
  );
}

export default PaxterSymbolGlass;
