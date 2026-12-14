import { PAXTER_SITE_URL } from "@/lib/brand";
import { PaxterSymbolGlass } from "./paxter-fx/PaxterSymbolGlass";
import { PaxterLockup } from "./paxter-fx/PaxterLockup";
import { PaxterHeadlineArt } from "./paxter-fx/PaxterHeadlineArt";
import { nomeMarcaTextual, arteDaCategoria } from "@/lib/marca-categoria";
import { useMarcaRuntime } from "@/lib/use-marca-categoria";
import { PaxterRasterGlow } from "./paxter-fx/PaxterRasterGlow";

/** Arte oficial por categoria (fonte Pax + cursiva, mesma luz viva do PAXMED). Categorias sem arte usam o texto dourado. */
function ArteCategoria({ arte, nome, width }: { arte: { face: string; limpa: string }; nome: string; width: number }) {
  return (
    <PaxterRasterGlow facePng={arte.face} faceCleanPng={arte.limpa} width={width} tone="dark" cycleDelay={900} alt={`${nome} — Clinical Intelligence System`} />
  );
}

interface PaxterLogoProps {
  className?: string;
  /** "sm" = barra superior mobile (horizontal). "md" = topo da sidebar (vertical). */
  size?: "sm" | "md";
  /** Sidebar recolhida: mostra so o simbolo. */
  collapsed?: boolean;
  /** Logo vira link para o site institucional. */
  href?: string;
  /** Categoria da empresa logada (slug). Define o nome da marca; sem ela, PaxMed. */
  categoria?: string | null;
}

/** Nome da marca em texto dourado 3D (provisorio ate existir a arte oficial da categoria). */
function MarcaTexto({ nome, width, className = "" }: { nome: string; width: number; className?: string }) {
  return (
    <div
      role="img"
      aria-label={`${nome} — Clinical Intelligence System`}
      data-marca-categoria={nome}
      className={`flex flex-col items-center ${className}`}
      style={{ width }}
    >
      <span
        style={{
          fontFamily: "'EB Garamond', serif",
          fontWeight: 800,
          fontSize: Math.round(width / (nome.length * 0.62)),
          letterSpacing: "0.14em",
          lineHeight: 1.1,
          background: "linear-gradient(180deg,#f3df9e 0%,#c2a05a 52%,#8a6b2c 100%)",
          WebkitBackgroundClip: "text",
          backgroundClip: "text",
          color: "transparent",
          filter: "drop-shadow(0 1px 1px rgba(0,0,0,.55))",
        }}
      >
        {nome}
      </span>
      <span style={{ fontFamily: "Inter, sans-serif", fontSize: 9, letterSpacing: "0.22em", color: "#c2a05a", marginTop: 4, textTransform: "uppercase" }}>
        Clinical Intelligence System
      </span>
    </div>
  );
}

// Logo PAXTER — conjunto da marca (simbolo de vidro + nome + frase) com a luz viva,
// servido pela FONTE UNICA PaxterLockup. A luz desce do simbolo para o nome+frase.
const WORD_W = 190; // largura da palavra no topo da barra (+8% sobre 176)

export function PaxterLogo({
  className = "",
  size = "md",
  collapsed = false,
  href,
  categoria,
}: PaxterLogoProps) {
  let inner: React.ReactNode;
  const marcaTexto = nomeMarcaTextual(categoria);
  const viva = useMarcaRuntime(categoria);
  const arteMarca = viva ?? arteDaCategoria(categoria);
  const nomeMarca = viva ? `PAX ${viva.complemento}` : marcaTexto ?? "PAX";

  if (size === "md") {
    // Topo da sidebar: um único conjunto. Recolhido: só o símbolo. Ao expandir, a palavra só aparece
    // DEPOIS que a barra terminou de alargar (300 ms); ao recolher, some na hora. Nunca sobrepõe.
    inner = (
      <div className={`flex flex-col items-center ${className}`}>
        <PaxterSymbolGlass size={collapsed ? 46 : 60} tone="dark" />
        <div
          aria-hidden={collapsed}
          style={{
            width: WORD_W,
            maxHeight: collapsed ? 0 : 90,
            marginTop: collapsed ? 0 : 12,
            opacity: collapsed ? 0 : 1,
            overflow: "hidden",
            pointerEvents: collapsed ? "none" : undefined,
            transition: collapsed
              ? "opacity 120ms ease-out, max-height 300ms ease-in-out, margin-top 300ms ease-in-out"
              : "opacity 260ms ease-out 300ms, max-height 300ms ease-in-out, margin-top 300ms ease-in-out",
          }}
        >
          {arteMarca ? <ArteCategoria arte={arteMarca} nome={nomeMarca} width={WORD_W} /> : marcaTexto ? <MarcaTexto nome={marcaTexto} width={WORD_W} /> : <PaxterHeadlineArt width={WORD_W} tone="dark" cycleDelay={900} />}
        </div>
      </div>
    );
  } else if (size === "sm") {
    // Barra superior mobile: conjunto completo (simbolo + nome + frase), compacto.
    inner = marcaTexto || arteMarca ? (
      <div className={`flex items-center gap-3 ${className}`}>
        <PaxterSymbolGlass size={40} tone="dark" />
        {arteMarca ? <ArteCategoria arte={arteMarca} nome={nomeMarca} width={150} /> : <MarcaTexto nome={marcaTexto!} width={150} />}
      </div>
    ) : (
      <PaxterLockup
        orientation="horizontal"
        symbolPx={40}
        wordWidth={132}
        showTagline
        className={className}
      />
    );
  }

  if (href) {
    return (
      <a
        href={href || PAXTER_SITE_URL}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="PAXTER — site institucional"
        className="inline-flex transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c2a05a]/70 rounded-[8px]"
      >
        {inner}
      </a>
    );
  }

  return inner;
}
