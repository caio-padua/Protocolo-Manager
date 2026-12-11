import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClinicaVisao } from "@/lib/visoes-plataforma";
import { filtrarClinicasDaVisao } from "@/lib/visoes-plataforma";

type Props = {
  clinicas: ClinicaVisao[];
  busca: string;
  clinicaFocoId: number | null;
  onClinica: (id: number | null) => void;
  onConfirmar?: () => void;
};

type NoEspecialidade = { chave: string; nome: string; clinicas: ClinicaVisao[] };
type NoCategoria = { slug: string; nome: string; diretas: ClinicaVisao[]; especialidades: NoEspecialidade[] };

const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9a24a]";
const marcado = "bg-[#c9a24a]/15 text-[#e8c46a] outline outline-1 outline-[#c9a24a]";

/** Agrupa as clínicas em categoria > especialidade > clínica (uma clínica pode aparecer em mais de um ramo). */
function montarArvore(clinicas: ClinicaVisao[]): NoCategoria[] {
  const categorias = new Map<string, NoCategoria>();
  for (const clinica of clinicas) {
    for (const categoria of clinica.categorias) {
      let no = categorias.get(categoria.slug);
      if (!no) {
        no = { slug: categoria.slug, nome: categoria.nome, diretas: [], especialidades: [] };
        categorias.set(categoria.slug, no);
      }
      if (categoria.especialidades.length === 0) {
        no.diretas.push(clinica);
        continue;
      }
      for (const especialidade of categoria.especialidades) {
        const chave = `${categoria.slug}:${especialidade.slug}`;
        let esp = no.especialidades.find((e) => e.chave === chave);
        if (!esp) {
          esp = { chave, nome: especialidade.nome, clinicas: [] };
          no.especialidades.push(esp);
        }
        esp.clinicas.push(clinica);
      }
    }
  }
  const porNome = (a: { nome: string }, b: { nome: string }) => a.nome.localeCompare(b.nome, "pt-BR");
  return [...categorias.values()]
    .map((c) => ({ ...c, especialidades: c.especialidades.sort(porNome) }))
    .sort(porNome);
}

function Ramo(p: { chave: string; nome: string; aberto: boolean; onAlternar: (chave: string) => void; children: ReactNode }) {
  return (
    <div role="treeitem" aria-expanded={p.aberto} aria-selected={false}>
      <button
        type="button"
        aria-expanded={p.aberto}
        onClick={() => p.onAlternar(p.chave)}
        className={`${foco} flex min-h-10 sm:min-h-8 w-full items-center gap-1.5 rounded-sm py-0.5 pl-1.5 pr-2 text-left text-[12.5px] text-[#e6ebf7] hover:bg-white/5`}
        data-testid={`arvore-ramo-${p.chave}`}
      >
        <span
          aria-hidden="true"
          className="flex h-[11px] w-[11px] shrink-0 items-center justify-center border border-[#7f8fb0] text-[10px] leading-none text-[#b9c4de]"
        >
          {p.aberto ? "−" : "+"}
        </span>
        <span className="truncate font-medium">{p.nome}</span>
      </button>
      {p.aberto && (
        <div role="group" className="ml-[10px] border-l border-dotted border-[#5d6f96] pl-2">
          {p.children}
        </div>
      )}
    </div>
  );
}

function Folha({ clinica, ativo, cursor, onClinica, onConfirmar }: { clinica: ClinicaVisao; ativo: boolean; cursor?: boolean; onClinica: (id: number | null) => void; onConfirmar?: () => void }) {
  return (
    <button
      type="button"
      role="treeitem"
      aria-selected={ativo}
      aria-pressed={ativo}
      onClick={() => onClinica(ativo ? null : clinica.id)}
      onDoubleClick={() => { onClinica(clinica.id); onConfirmar?.(); }}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); onClinica(clinica.id); onConfirmar?.(); }
      }}
      data-testid={`clinica-foco-${clinica.id}`}
      title={clinica.ativa ? clinica.nome : `${clinica.nome} — inativa (${clinica.status}), consulta somente`}
      className={`${foco} flex min-h-10 sm:min-h-8 w-full items-center gap-2 rounded-sm px-2 py-0.5 text-left text-[12.5px] hover:bg-white/5 ${
        ativo || cursor ? marcado : clinica.ativa ? "text-[#e6ebf7]" : "italic text-[#8fa0c4]"
      }`}
    >
      <span className="truncate">{clinica.nome}</span>
      {!clinica.ativa && <span className="shrink-0 text-[10px] not-italic">inativa · consulta</span>}
    </button>
  );
}

/** Seletor em árvore (estilo extrator de zip): + abre o ramo, − fecha, a busca abre sozinha o que combina. */
export function VitrineVisoes({ clinicas, busca, clinicaFocoId, onClinica, onConfirmar }: Props) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({ raiz: true });
  const raizRef = useRef<HTMLDivElement>(null);
  const buscando = busca.trim() !== "";

  // A árvore mostra SEMPRE todas as clínicas; a busca só abre o caminho até a primeira clínica achada.
  const arvore = useMemo(() => montarArvore(clinicas), [clinicas]);
  const destaqueId = useMemo(
    () => (buscando ? (filtrarClinicasDaVisao(clinicas, busca, null, null)[0]?.id ?? null) : null),
    [clinicas, busca, buscando],
  );
  const caminho = useMemo(() => {
    const chaves = new Set<string>();
    if (destaqueId === null) return chaves;
    chaves.add("raiz");
    for (const cat of arvore) {
      if (cat.diretas.some((c) => c.id === destaqueId)) { chaves.add(`cat:${cat.slug}`); break; }
      const esp = cat.especialidades.find((e) => e.clinicas.some((c) => c.id === destaqueId));
      if (esp) { chaves.add(`cat:${cat.slug}`); chaves.add(`esp:${esp.chave}`); break; }
    }
    return chaves;
  }, [arvore, destaqueId]);

  useEffect(() => { setAbertos({ raiz: true }); }, [busca]);
  useEffect(() => {
    if (destaqueId === null) return;
    raizRef.current?.querySelector(`[data-testid="clinica-foco-${destaqueId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [destaqueId, caminho]);

  const estaAberto = (chave: string) => (chave in abertos ? abertos[chave] : caminho.has(chave));
  const alternar = (chave: string) => setAbertos((atual) => ({ ...atual, [chave]: !estaAberto(chave) }));
  const todasAtivo = clinicaFocoId === null;

  return (
    <div ref={raizRef} role="tree" aria-label="Categorias, especialidades e clínicas" data-testid="vitrine-visoes" className="w-full">
      <Ramo chave="raiz" nome="CEO PAX" aberto={estaAberto("raiz")} onAlternar={alternar}>
        <button
          type="button"
          aria-pressed={todasAtivo}
          onClick={() => onClinica(null)}
          data-testid="clinica-foco-todas"
          className={`${foco} flex min-h-10 sm:min-h-8 w-full items-center rounded-sm px-2 py-0.5 text-left text-[12.5px] hover:bg-white/5 ${
            todasAtivo ? marcado : "text-[#e6ebf7]"
          }`}
        >
          Todas as clínicas
        </button>
        {arvore.map((categoria) => (
          <Ramo
            key={categoria.slug}
            chave={`cat:${categoria.slug}`}
            nome={categoria.nome}
            aberto={estaAberto(`cat:${categoria.slug}`)}
            onAlternar={alternar}
          >
            {categoria.especialidades.map((esp) => (
              <Ramo
                key={esp.chave}
                chave={`esp:${esp.chave}`}
                nome={esp.nome}
                aberto={estaAberto(`esp:${esp.chave}`)}
                onAlternar={alternar}
              >
                {esp.clinicas.map((c) => (
                  <Folha key={c.id} clinica={c} ativo={clinicaFocoId === c.id} cursor={destaqueId === c.id} onClinica={onClinica} onConfirmar={onConfirmar} />
                ))}
              </Ramo>
            ))}
            {categoria.diretas.map((c) => (
              <Folha key={c.id} clinica={c} ativo={clinicaFocoId === c.id} cursor={destaqueId === c.id} onClinica={onClinica} onConfirmar={onConfirmar} />
            ))}
          </Ramo>
        ))}
        {buscando && destaqueId === null && arvore.length > 0 && (
          <p className="px-2 py-1 text-xs text-[#8fa0c4]">Nenhuma clínica corresponde à busca.</p>
        )}
        {arvore.length === 0 && (
          <p className="px-2 py-1 text-xs text-[#8fa0c4]">
            Nenhuma clínica disponível para esta conta.
          </p>
        )}
      </Ramo>
    </div>
  );
}
