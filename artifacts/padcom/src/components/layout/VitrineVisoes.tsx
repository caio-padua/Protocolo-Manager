import { useMemo, useState, type ReactNode } from "react";
import type { ClinicaVisao } from "@/lib/visoes-plataforma";
import { filtrarClinicasDaVisao } from "@/lib/visoes-plataforma";

type Props = {
  clinicas: ClinicaVisao[];
  busca: string;
  clinicaFocoId: number | null;
  onClinica: (id: number | null) => void;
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

function Folha({ clinica, ativo, onClinica }: { clinica: ClinicaVisao; ativo: boolean; onClinica: (id: number | null) => void }) {
  return (
    <button
      type="button"
      role="treeitem"
      aria-selected={ativo}
      aria-pressed={ativo}
      onClick={() => onClinica(ativo ? null : clinica.id)}
      data-testid={`clinica-foco-${clinica.id}`}
      title={clinica.ativa ? clinica.nome : `${clinica.nome} — inativa (${clinica.status}), consulta somente`}
      className={`${foco} flex min-h-10 sm:min-h-8 w-full items-center gap-2 rounded-sm px-2 py-0.5 text-left text-[12.5px] hover:bg-white/5 ${
        ativo ? marcado : clinica.ativa ? "text-[#e6ebf7]" : "italic text-[#8fa0c4]"
      }`}
    >
      <span className="truncate">{clinica.nome}</span>
      {!clinica.ativa && <span className="shrink-0 text-[10px] not-italic">inativa · consulta</span>}
    </button>
  );
}

/** Seletor em árvore (estilo extrator de zip): + abre o ramo, − fecha, a busca abre sozinha o que combina. */
export function VitrineVisoes({ clinicas, busca, clinicaFocoId, onClinica }: Props) {
  const [abertos, setAbertos] = useState<Record<string, boolean>>({ raiz: true });
  const buscando = busca.trim() !== "";

  const visiveis = useMemo(
    () => (buscando ? filtrarClinicasDaVisao(clinicas, busca, null, null) : clinicas),
    [clinicas, busca, buscando],
  );
  const arvore = useMemo(() => montarArvore(visiveis), [visiveis]);

  const estaAberto = (chave: string) => buscando || !!abertos[chave];
  const alternar = (chave: string) => setAbertos((atual) => ({ ...atual, [chave]: !atual[chave] }));
  const todasAtivo = clinicaFocoId === null;

  return (
    <section
      className="concave-3d min-w-0 space-y-2 p-3"
      aria-labelledby="visoes-vitrine-titulo"
      data-testid="vitrine-visoes"
    >
      <h2 id="visoes-vitrine-titulo" className="bevel-3d inline-flex px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">
        Visão das empresas
      </h2>
      <p className="text-[11px] text-muted-foreground">
        Clique no + para abrir um ramo e no − para fechar. Ao digitar na busca, a árvore abre sozinha.
      </p>

      <div
        role="tree"
        aria-label="Categorias, especialidades e clínicas"
        className="max-h-[18rem] w-full max-w-md overflow-y-auto rounded-md border border-[#2c4170] bg-[#14284b] p-1.5"
      >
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
                    <Folha key={c.id} clinica={c} ativo={clinicaFocoId === c.id} onClinica={onClinica} />
                  ))}
                </Ramo>
              ))}
              {categoria.diretas.map((c) => (
                <Folha key={c.id} clinica={c} ativo={clinicaFocoId === c.id} onClinica={onClinica} />
              ))}
            </Ramo>
          ))}
          {arvore.length === 0 && (
            <p className="px-2 py-1 text-xs text-[#8fa0c4]">
              {clinicas.length === 0 ? "Nenhuma clínica disponível para esta conta." : "Nenhuma clínica corresponde à busca."}
            </p>
          )}
        </Ramo>
      </div>
    </section>
  );
}
