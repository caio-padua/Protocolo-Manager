import { useCallback, useEffect, useRef, useState } from "react";
import type { ComponentType } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export type AbaItem = {
  value: string;
  label: string;
  Icon: ComponentType<{ className?: string }>;
  disabled?: boolean;
};

/**
 * Barra de abas em UMA linha, sempre com a mesma altura (ativa ou nao).
 * Setas levam para um lado e para o outro; tambem desliza com o dedo, o mousepad ou a roda do mouse.
 * Sem barra de rolagem visivel.
 */
export function AbasRolaveis({ abas, ativa, onChange, testidPrefixo }: { abas: AbaItem[]; ativa: string; onChange: (v: string) => void; testidPrefixo?: string }) {
  const lista = useRef<HTMLDivElement>(null);
  const [esq, setEsq] = useState(false);
  const [dir, setDir] = useState(false);

  const medir = useCallback(() => {
    const el = lista.current;
    if (!el) return;
    setEsq(el.scrollLeft > 2);
    setDir(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    const el = lista.current;
    if (!el) return;
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [medir, abas.length]);

  // A aba ativa sempre fica a vista
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>('[aria-selected="true"]')
      ?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  }, [ativa]);

  const rolar = (sentido: -1 | 1) => {
    const el = lista.current;
    if (el) el.scrollBy({ left: sentido * Math.max(160, el.clientWidth * 0.6), behavior: "smooth" });
  };

  const seta = "concave-3d flex h-[4.25rem] w-8 shrink-0 items-center justify-center text-primary transition-opacity";

  return (
    <div className="panel-3d-sub flex items-center gap-1.5 p-2" style={{ borderRadius: 12 }}>
      <button type="button" aria-label="Abas anteriores" tabIndex={esq ? 0 : -1} onClick={() => rolar(-1)}
        className={`${seta} ${esq ? "" : "pointer-events-none opacity-25"}`}>
        <ChevronLeft className="h-4 w-4" />
      </button>
      <div className="relative min-w-0 flex-1">
        <div
          ref={lista}
          role="tablist"
          onScroll={medir}
          className="flex gap-2 overflow-x-auto overscroll-x-contain py-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ touchAction: "pan-x" }}
        >
          {abas.map(({ value, label, Icon, disabled }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={ativa === value}
              disabled={disabled}
              title={label}
              data-testid={testidPrefixo ? `${testidPrefixo}-${value}` : undefined}
              onClick={() => !disabled && onChange(value)}
              className={`${ativa === value ? "bevel-3d text-primary" : "concave-3d text-muted-foreground/70"} flex h-[4.25rem] w-[7.5rem] shrink-0 flex-col items-center justify-center gap-1.5 px-2 text-center text-[10px] font-black uppercase leading-tight tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-30`}
              style={{ borderRadius: 12 }}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="line-clamp-2 break-words">{label}</span>
            </button>
          ))}
        </div>
        {/* Sombras nas pontas avisam que há mais abas escondidas, sem trilho de rolagem aparente */}
        <div aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-[#f6f1e4] to-transparent transition-opacity ${esq ? "opacity-100" : "opacity-0"}`} />
        <div aria-hidden className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#f6f1e4] to-transparent transition-opacity ${dir ? "opacity-100" : "opacity-0"}`} />
      </div>
      <button type="button" aria-label="Próximas abas" tabIndex={dir ? 0 : -1} onClick={() => rolar(1)}
        className={`${seta} ${dir ? "" : "pointer-events-none opacity-25"}`}>
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}
