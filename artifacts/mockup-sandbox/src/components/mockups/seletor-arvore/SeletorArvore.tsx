import { useMemo, useState } from "react";

type No = { id: string; nome: string; filhos?: No[] };

const ARVORE: No = {
  id: "ceo",
  nome: "CEO PAX",
  filhos: [
    {
      id: "med",
      nome: "Medicina",
      filhos: [
        { id: "padua", nome: "Pádua" },
        { id: "lemos", nome: "Lemos" },
        { id: "paduzzi", nome: "Paduzzi" },
      ],
    },
    {
      id: "odo",
      nome: "Odontologia",
      filhos: [
        { id: "odo1", nome: "Clínica Eleven" },
        { id: "odo2", nome: "Sorriso Pleno" },
      ],
    },
    { id: "fisio", nome: "Fisioterapia", filhos: [{ id: "fis1", nome: "Movimento Vital" }] },
    { id: "outros", nome: "Outros serviços", filhos: [{ id: "out1", nome: "Estética Aura" }] },
  ],
};

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function casa(no: No, q: string): boolean {
  return norm(no.nome).includes(q) || !!no.filhos?.some((f) => casa(f, q));
}

export function SeletorArvore() {
  const [busca, setBusca] = useState("");
  const [abertos, setAbertos] = useState<Record<string, boolean>>({ ceo: true, med: true });
  const [sel, setSel] = useState("padua");
  const q = norm(busca.trim());

  const visiveis = useMemo(() => q, [q]);

  function Linha({ no, nivel }: { no: No; nivel: number }) {
    if (visiveis && !casa(no, visiveis)) return null;
    const temFilhos = !!no.filhos?.length;
    const aberto = visiveis ? true : !!abertos[no.id];
    const ativo = sel === no.id;
    return (
      <div>
        <div
          className="flex items-center gap-1.5 py-[3px] pr-2 cursor-pointer rounded-sm"
          style={{
            paddingLeft: 8 + nivel * 18,
            background: ativo ? "rgba(201,162,74,0.14)" : undefined,
            outline: ativo ? "1px solid #c9a24a" : undefined,
          }}
          onClick={() => (temFilhos ? setAbertos((a) => ({ ...a, [no.id]: !a[no.id] })) : setSel(no.id))}
        >
          <span
            className="w-[11px] h-[11px] shrink-0 flex items-center justify-center text-[10px] leading-none"
            style={{
              border: temFilhos ? "1px solid #7f8fb0" : "none",
              color: "#b9c4de",
            }}
          >
            {temFilhos ? (aberto ? "−" : "+") : ""}
          </span>
          <span className="text-[12.5px]" style={{ color: ativo ? "#e8c46a" : "#e6ebf7" }}>
            {no.nome}
          </span>
        </div>
        {temFilhos && aberto && (
          <div style={{ marginLeft: 13 + nivel * 18, borderLeft: "1px dotted #5d6f96" }}>
            {no.filhos!.map((f) => (
              <Linha key={f.id} no={f} nivel={0} />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-start justify-center p-8" style={{ background: "#f6f3ec" }}>
      <div className="w-[280px] rounded-md p-3 shadow-lg" style={{ background: "#14284b" }}>
        <div
          className="flex items-center gap-2 rounded-md px-2.5 py-1.5 mb-1"
          style={{ background: "#0f2040", border: "1px solid #2c4170" }}
        >
          <span style={{ color: "#8fa0c4" }}>⌕</span>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Digite para buscar empresa"
            className="bg-transparent outline-none text-[12.5px] w-full"
            style={{ color: "#fff" }}
          />
        </div>
        <div className="rounded-sm py-1 overflow-y-auto" style={{ maxHeight: 260, background: "#14284b", borderTop: "1px solid #2c4170" }}>
          <Linha no={ARVORE} nivel={0} />
        </div>
        <div className="text-[10.5px] mt-2 px-1" style={{ color: "#8fa0c4" }}>
          Selecionada: {sel}
        </div>
      </div>
    </div>
  );
}
