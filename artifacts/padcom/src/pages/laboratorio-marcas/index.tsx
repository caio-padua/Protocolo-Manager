// Laboratorio de marcas: o CEO digita o texto, escolhe CURSIVA ou ALFABETO DO SISTEMA e ve a marca renderizada.
// "PAX" e recortado da arte oficial de referencia; o complemento (Odonto, Fisio...) e desenhado aqui.
// PaxMed oficial NAO muda: este laboratorio so serve para as outras categorias.
import { useMemo, useState } from "react";
import referencia from "@/assets/brand/paxmed-logo-referencia.png";
import { MARCA_POR_CATEGORIA } from "@/lib/marca-categoria";

type Estilo = "cursiva" | "sistema";

// Recorte do "PAX" dentro da arte de referencia (1024x576): x 95..640, y 190..365.
const PAX = { x: 92, y: 188, w: 552, h: 180, total: 1024 };

const OURO = "linear-gradient(180deg,#fff1b8 0%,#e3c274 28%,#b98a3c 55%,#8a6428 72%,#e9cd86 100%)";

function PaxRecortado({ altura }: { altura: number }) {
  const s = altura / PAX.h;
  return (
    <div style={{ width: PAX.w * s, height: altura, overflow: "hidden", position: "relative", flex: "none" }} aria-label="PAX" role="img">
      <img src={referencia} alt="" draggable={false}
        style={{ position: "absolute", left: -PAX.x * s, top: -PAX.y * s, width: PAX.total * s, maxWidth: "none", mixBlendMode: "screen" }} />
    </div>
  );
}

function Complemento({ texto, estilo, altura }: { texto: string; estilo: Estilo; altura: number }) {
  const cursiva = estilo === "cursiva";
  const tamanho = cursiva ? altura * 0.95 : altura * 0.62;
  return (
    <span
      data-estilo={estilo}
      style={{
        fontFamily: cursiva ? "'Pinyon Script', 'Playfair Display', serif" : "'Michroma', 'Archivo', sans-serif",
        fontWeight: cursiva ? 400 : 700,
        fontSize: tamanho,
        lineHeight: 1,
        letterSpacing: cursiva ? "0.01em" : "0.06em",
        paddingRight: cursiva ? tamanho * 0.12 : 0,
        backgroundImage: OURO,
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        filter: "drop-shadow(0 1px 0 rgba(255,236,170,.55)) drop-shadow(0 2px 2px rgba(0,0,0,.75))",
        whiteSpace: "nowrap",
        alignSelf: cursiva ? "flex-end" : "center",
        marginBottom: cursiva ? altura * 0.04 : 0,
      }}
    >
      {texto}
    </span>
  );
}

function Marca({ texto, estilo, altura = 110 }: { texto: string; estilo: Estilo; altura?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "stretch", gap: altura * 0.12 }}>
      <PaxRecortado altura={altura} />
      <Complemento texto={texto} estilo={estilo} altura={altura} />
    </div>
  );
}

const SUGESTOES = [
  ["Odonto", "odontologia"], ["Fisio", "fisioterapia"], ["Nutri", "nutricao"], ["Fit", "educacao-fisica"],
  ["Estética", "biomedicina-estetica"], ["Psi", "psicologia"], ["Fono", "fonoaudiologia"], ["Enf", "enfermagem"],
  ["Farma", "farmacia"], ["TO", "terapia-ocupacional"], ["Vida", "terapias-integrativas"],
] as const;

export default function LaboratorioMarcas() {
  const [texto, setTexto] = useState("Odonto");
  const [estilo, setEstilo] = useState<Estilo>(new URLSearchParams(window.location.search).get("estilo") === "sistema" ? "sistema" : "cursiva");
  const limpo = useMemo(() => texto.trim().slice(0, 18), [texto]);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-wide">LABORATÓRIO DE MARCAS</h1>
        <p className="text-sm text-muted-foreground">Digite o complemento depois do PAX, escolha o estilo da letra e veja a marca renderizada. O PaxMed oficial não muda.</p>
      </div>

      <div className="panel-3d-sub p-4 grid gap-4 md:grid-cols-[1fr_auto] items-end">
        <label className="block">
          <span className="text-xs font-bold uppercase tracking-wider">Texto depois do PAX</span>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            maxLength={18}
            data-testid="lab-texto"
            className="mt-1 w-full rounded-[6px] border border-border bg-background px-3 py-2 text-lg"
            placeholder="Exemplo: Odonto"
          />
        </label>
        <div className="flex gap-2" role="group" aria-label="Estilo da letra">
          {([["cursiva", "CURSIVA"], ["sistema", "ALFABETO DO SISTEMA"]] as const).map(([v, r]) => (
            <button key={v} type="button" onClick={() => setEstilo(v)} aria-pressed={estilo === v} data-testid={`lab-${v}`}
              className={`px-4 py-2 rounded-[6px] text-sm font-bold ${estilo === v ? "bevel-3d" : "btn-3d-soft"}`}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <div data-testid="lab-resultado" className="rounded-[10px] flex items-center justify-center py-14 px-6 overflow-x-auto"
        style={{ background: "radial-gradient(ellipse at 50% 40%, #151a2e 0%, #05060c 75%)" }}>
        {limpo ? <Marca texto={limpo} estilo={estilo} altura={120} /> : <span className="text-muted-foreground">Digite um texto.</span>}
      </div>

      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider mb-2">Todas as categorias ({estilo === "cursiva" ? "cursiva" : "alfabeto do sistema"})</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {SUGESTOES.map(([t, slug]) => (
            <button key={slug} type="button" onClick={() => setTexto(t)} title={`Categoria: ${slug} (nome atual: ${MARCA_POR_CATEGORIA[slug]})`}
              className="rounded-[8px] py-6 px-4 flex items-center justify-center" style={{ background: "#07080f" }}>
              <Marca texto={t} estilo={estilo} altura={64} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
