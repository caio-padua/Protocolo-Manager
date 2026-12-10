import type { ReactNode } from "react";
import type { CategoriaVisao, ClinicaVisao } from "@/lib/visoes-plataforma";

type EspecialidadeLinha = { slug: string; nome: string; categoriaSlug: string };

type Props = {
  categorias: CategoriaVisao[];
  categoriaSlug: string | null;
  onCategoria: (slug: string | null) => void;
  especialidades: EspecialidadeLinha[];
  especialidadeKey: string | null;
  onEspecialidade: (categoriaSlug: string, key: string | null) => void;
  clinicasAtivas: ClinicaVisao[];
  clinicasInativas: ClinicaVisao[];
  clinicaFocoId: number | null;
  onClinica: (id: number | null) => void;
  mostrarClinicas: boolean;
  totalCategoriasCadastradas: number;
  totalClinicasCadastradas: number;
};

const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";
const retangulo =
  "visoes-opcao relative min-h-10 shrink-0 px-3 py-1.5 text-left text-xs transition-[transform,box-shadow] duration-150 " +
  "hover:z-10 hover:-translate-y-0.5 hover:shadow-lg focus-visible:z-10 motion-reduce:transition-none motion-reduce:hover:translate-y-0";
const marcado = "concave-3d ring-2 ring-accent";
const solto = "bevel-3d";

/** Linha horizontal de retângulos: rola de lado no notebook e quebra linha no celular. */
function Linha({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap gap-2 py-1.5 xl:flex-nowrap xl:overflow-x-auto xl:px-1">
      {children}
    </div>
  );
}

/** Nível mais fundo do organograma, ligado ao pai por uma "chave" lateral. */
function Ramo({ children }: { children: ReactNode }) {
  return <div className="ml-4 border-l-2 border-accent/60 pl-3 sm:ml-6">{children}</div>;
}

/** Subtela interna (vitrine) com fundo simples: organograma horizontal categoria > especialidade > clínica. */
export function VitrineVisoes(p: Props) {
  const categoria = p.categorias.find((c) => c.slug === p.categoriaSlug) ?? null;
  return (
    <section
      className="concave-3d min-w-0 space-y-1 p-3"
      aria-labelledby="visoes-vitrine-titulo"
      data-testid="vitrine-visoes"
    >
      <h2 id="visoes-vitrine-titulo" className="bevel-3d inline-flex px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">
        Visão das empresas
      </h2>
      <p className="text-[11px] text-muted-foreground">
        Clique em um retângulo para abrir o que há embaixo; clique de novo para fechar.
      </p>

      <Linha rotulo="Categorias">
        {p.categorias.map((c) => {
          const aberta = p.categoriaSlug === c.slug;
          return (
            <button
              key={c.slug}
              type="button"
              aria-pressed={aberta}
              aria-expanded={aberta}
              onClick={() => p.onCategoria(aberta ? null : c.slug)}
              className={`${foco} ${retangulo} ${aberta ? marcado : solto}`}
            >
              {c.nome}
            </button>
          );
        })}
        {p.categorias.length === 0 && (
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {p.totalCategoriasCadastradas === 0 ? "Nenhuma categoria cadastrada." : "Nenhuma categoria corresponde à busca."}
          </p>
        )}
      </Linha>

      {categoria && p.especialidades.length > 0 && (
        <Ramo>
          <Linha rotulo={`Especialidades de ${categoria.nome}`}>
            {p.especialidades.map((e) => {
              const key = `${e.categoriaSlug}:${e.slug}`;
              const aberta = p.especialidadeKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={aberta}
                  aria-expanded={aberta}
                  onClick={() => p.onEspecialidade(e.categoriaSlug, aberta ? null : key)}
                  className={`${foco} ${retangulo} ${aberta ? marcado : solto}`}
                >
                  {e.nome}
                </button>
              );
            })}
          </Linha>
        </Ramo>
      )}

      {p.mostrarClinicas ? (
        <Ramo>
          <Ramo>
            <Linha rotulo="Clínicas de referência">
              <button
                type="button"
                aria-pressed={p.clinicaFocoId === null}
                onClick={() => p.onClinica(null)}
                className={`${foco} ${retangulo} ${p.clinicaFocoId === null ? marcado : solto}`}
                data-testid="clinica-foco-todas"
              >
                Todas as clínicas
              </button>
              {p.clinicasAtivas.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={p.clinicaFocoId === c.id}
                  onClick={() => p.onClinica(p.clinicaFocoId === c.id ? null : c.id)}
                  className={`${foco} ${retangulo} ${p.clinicaFocoId === c.id ? marcado : solto}`}
                  data-testid={`clinica-foco-${c.id}`}
                >
                  <span className="block max-w-[16rem] truncate">{c.nome}</span>
                  <span className="block text-[10px] opacity-70">Ativa</span>
                </button>
              ))}
              {p.clinicasInativas.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={p.clinicaFocoId === c.id}
                  onClick={() => p.onClinica(p.clinicaFocoId === c.id ? null : c.id)}
                  className={`${foco} ${retangulo} border-dashed ${p.clinicaFocoId === c.id ? marcado : `${solto} text-muted-foreground`}`}
                  data-testid={`clinica-foco-${c.id}`}
                >
                  <span className="block max-w-[16rem] truncate">{c.nome}</span>
                  <span className="block text-[10px]">Inativa · {c.status} · consulta somente</span>
                </button>
              ))}
              {p.clinicasAtivas.length === 0 && p.clinicasInativas.length === 0 && (
                <p className="px-2 py-1 text-xs text-muted-foreground">
                  {p.totalClinicasCadastradas === 0 ? "Nenhuma clínica disponível para esta conta." : "Nenhuma clínica corresponde aos filtros."}
                </p>
              )}
            </Linha>
          </Ramo>
        </Ramo>
      ) : (
        <p className="px-1 pt-1 text-xs text-muted-foreground">Escolha uma categoria, ou digite na busca, para ver as clínicas.</p>
      )}
    </section>
  );
}
