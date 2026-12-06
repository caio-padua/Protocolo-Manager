import { useEffect, useRef, useState } from "react";
import { brl } from "./componentes";

/** Texto de um valor em centavos para dentro de um campo digitável (ex.: "1234,50"). Exibição de valores usa sempre V. */
const campoDe = (c: number) => brl(c).replace(/[^\d,]/g, "");

/** Lê "1.234,50" ou "1234,5" como centavos inteiros; texto inválido volta null. */
export function centavosDe(txt: string): number | null {
  const t = txt.trim();
  if (!t || !/^[\d.,]+$/.test(t)) return null;
  const limpo = t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t;
  const n = Number(limpo);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

type Comum = { label: string; disabled?: boolean; w?: number };

/** Campo de dinheiro em reais, com vírgula; grava em centavos ao sair do campo ou apertar Enter. */
export function CampoDinheiro({ centavos, onCommit, label, disabled, w = 96 }: Comum & { centavos: number; onCommit: (c: number) => void }) {
  const [txt, setTxt] = useState(campoDe(centavos));
  const foco = useRef(false);
  useEffect(() => { if (!foco.current) setTxt(campoDe(centavos)); }, [centavos]);
  const confirmar = () => {
    const c = centavosDe(txt);
    if (c === null) { setTxt(campoDe(centavos)); return; }
    setTxt(campoDe(c));
    if (c !== centavos) onCommit(c);
  };
  return (
    <input className="mx-num" style={{ width: w }} value={txt} inputMode="decimal" aria-label={label} disabled={disabled}
      onFocus={(e) => { foco.current = true; e.currentTarget.select(); }}
      onBlur={() => { foco.current = false; confirmar(); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onChange={(e) => setTxt(e.target.value.replace(/[^\d,.]/g, ""))} />
  );
}

/** Campo de número inteiro (0 a 99999); só grava se for válido e diferente do atual. */
export function CampoInteiro({ valor, onCommit, label, disabled, w = 64 }: Comum & { valor: number; onCommit: (n: number) => boolean | void }) {
  const [txt, setTxt] = useState(String(valor));
  const foco = useRef(false);
  useEffect(() => { if (!foco.current) setTxt(String(valor)); }, [valor]);
  const confirmar = () => {
    const n = /^\d{1,5}$/.test(txt.trim()) ? Number(txt) : null;
    if (n === null) { setTxt(String(valor)); return; }
    if (n !== valor && onCommit(n) !== false) return;
    setTxt(String(valor));
  };
  return (
    <input className="mx-num" style={{ width: w }} value={txt} inputMode="numeric" aria-label={label} disabled={disabled}
      onFocus={(e) => { foco.current = true; e.currentTarget.select(); }}
      onBlur={() => { foco.current = false; confirmar(); }}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onChange={(e) => setTxt(e.target.value.replace(/\D/g, "").slice(0, 5))} />
  );
}
