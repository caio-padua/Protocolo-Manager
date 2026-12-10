import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { collabAuthHeaders } from "@/lib/collab-auth";

const apiBase = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;

export interface EspecialidadeCatalogo { id: number; slug: string; nome: string; telaPlanejada: string | null; descricao: string | null }
export interface CatalogoSegmento {
  id: number; slug: string; nome: string; conselho: string | null; observacao: string | null; especialidades: EspecialidadeCatalogo[];
}
export interface ItemSegmento { segmentoId: number; especialidadeId: number | null }

/** Marcados por categoria: lista de especialidades (vazia = categoria sem especialidade escolhida). */
export type Marcados = Record<number, number[]>;

export const paraMarcados = (itens: ItemSegmento[]): Marcados => {
  const m: Marcados = {};
  for (const i of itens) { (m[i.segmentoId] ??= []); if (i.especialidadeId !== null) m[i.segmentoId].push(i.especialidadeId); }
  return m;
};
export const paraItens = (m: Marcados): ItemSegmento[] =>
  Object.entries(m).flatMap<ItemSegmento>(([seg, esps]) => esps.length
    ? esps.map((e) => ({ segmentoId: Number(seg), especialidadeId: e }))
    : [{ segmentoId: Number(seg), especialidadeId: null }]);

/** Compatibilidade com o antigo `empresas.area_atuacao` (conselho): valor antigo -> slug da categoria equivalente. */
export const AREA_LEGADA_PARA_CATEGORIA: Record<string, string> = {
  medicina: "medicina", odontologia: "odontologia", fisioterapia: "fisioterapia", nutricao: "nutricao", psicologia: "psicologia", enfermagem: "enfermagem",
};

export async function gravarSegmentos(empresaId: number, itens: ItemSegmento[]): Promise<void> {
  const r = await fetch(`${apiBase}/empresas/${empresaId}/segmentos`, {
    method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ segmentos: itens }),
  });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || "Não foi possível salvar as categorias.");
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const filtro = (valor: string, busca: string) => (semAcento(valor).includes(semAcento(busca)) ? 1 : 0);

interface OpcaoMulti { id: number; nome: string }

/** Dropdown pesquisável com seleção múltipla. As opções escolhidas aparecem como fichas em linha fixa ao lado. */
function MultiSeletor({ testid, rotulo, vazio, opcoes, marcados, desabilitado, onAlternar }: {
  testid: string; rotulo: string; vazio: string; opcoes: OpcaoMulti[]; marcados: number[]; desabilitado: boolean; onAlternar: (id: number) => void;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Popover open={aberto} onOpenChange={setAberto}>
        <PopoverTrigger asChild>
          <button type="button" disabled={desabilitado} data-testid={`${testid}-abrir`} aria-label={rotulo} aria-expanded={aberto}
            className="field-engraved flex h-9 w-60 max-w-full shrink-0 items-center justify-between gap-2 px-3 text-left text-[11px] font-bold uppercase tracking-wide">
            <span className="truncate">{marcados.length ? `${marcados.length} escolhida${marcados.length > 1 ? "s" : ""}` : vazio}</span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0" align="start" data-testid={`${testid}-lista`}>
          <Command filter={filtro}>
            <CommandInput placeholder="Pesquisar..." />
            <CommandList>
              <CommandEmpty>Nada encontrado.</CommandEmpty>
              <CommandGroup>
                {opcoes.map((o) => (
                  <CommandItem key={o.id} value={o.nome} onSelect={() => onAlternar(o.id)} data-testid={`${testid}-opcao-${o.id}`}>
                    <Check className={`mr-2 h-4 w-4 ${marcados.includes(o.id) ? "opacity-100" : "opacity-0"}`} />
                    {o.nome}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5" data-testid={`${testid}-fichas`}>
        {marcados.map((id) => {
          const o = opcoes.find((x) => x.id === id);
          return (
            <span key={id} className="bevel-3d inline-flex items-center gap-1 px-2 py-1 text-[10px] font-black uppercase tracking-wide">
              {o?.nome ?? id}
              {!desabilitado && (
                <button type="button" aria-label={`Remover ${o?.nome ?? id}`} onClick={() => onAlternar(id)}><X className="h-3 w-3" /></button>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * CATEGORIA (Medicina, Odontologia...) e, recuados à direita (L invertido), SEGMENTOS / ESPECIALIDADES da categoria.
 * Taxonomia da EMPRESA: não altera profissão, especialização nem cargo de nenhum colaborador, e o conselho exibido é só
 * referência da categoria (a habilitação é individual). Componente controlado: `escolha` null = nada mudou ainda.
 * Sem escolha salva e com `areaLegada`, mostra a categoria equivalente do cadastro antigo (só vira registro ao salvar).
 */
export function CategoriaEspecialidades({ empresaId, areaLegada, escolha, desabilitado, onEscolha }: {
  empresaId: number | null; areaLegada: string | null | undefined; escolha: ItemSegmento[] | null; desabilitado: boolean;
  onEscolha: (itens: ItemSegmento[]) => void;
}) {
  const { data: catalogo = [], isError: catalogoFalhou } = useQuery<CatalogoSegmento[]>({
    queryKey: ["empresas-segmentos-catalogo"], staleTime: 60_000,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/segmentos/catalogo`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("catalogo");
      return r.json();
    },
  });
  const { data: salvos, isError: salvosFalhou } = useQuery<ItemSegmento[]>({
    queryKey: ["empresa-segmentos", empresaId], enabled: empresaId !== null,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresaId}/segmentos`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("segmentos");
      return r.json();
    },
  });
  const [explica, setExplica] = useState<string | null>(null);

  const legado = useMemo(() => {
    const slug = areaLegada ? AREA_LEGADA_PARA_CATEGORIA[areaLegada] : undefined;
    const seg = slug ? catalogo.find((s) => s.slug === slug) : undefined;
    return seg ? [{ segmentoId: seg.id, especialidadeId: null as number | null }] : [];
  }, [areaLegada, catalogo]);
  const doLegado = escolha === null && (salvos?.length ?? 0) === 0 && legado.length > 0;
  const atual = escolha ?? (salvos && salvos.length ? salvos : legado);
  const marcados = useMemo(() => paraMarcados(atual), [atual]);
  const carregando = empresaId !== null && salvos === undefined && !salvosFalhou;

  const mudar = (m: Marcados) => onEscolha(paraItens(m));
  const alternarCategoria = (id: number) => {
    const m = { ...marcados };
    const seg = catalogo.find((s) => s.id === id);
    if (id in m) delete m[id]; else { m[id] = []; if (seg) setExplica(textoCategoria(seg)); }
    mudar(m);
  };
  const alternarEsp = (seg: CatalogoSegmento, espId: number) => {
    const lista = marcados[seg.id] ?? [];
    const sai = lista.includes(espId);
    mudar({ ...marcados, [seg.id]: sai ? lista.filter((x) => x !== espId) : [...lista, espId] });
    const e = seg.especialidades.find((x) => x.id === espId);
    if (e && !sai) setExplica(textoEspecialidade(seg, e));
  };
  const escolhidas = catalogo.filter((s) => s.id in marcados);

  return (
    <section className="space-y-2" data-testid="categoria-especialidades">
      {(catalogoFalhou || salvosFalhou) && (
        <p role="alert" className="text-[12px] font-bold text-destructive">Não foi possível carregar as categorias. Nada foi alterado.</p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="bevel-3d inline-flex h-8 w-full sm:w-52 shrink-0 items-center px-3 text-[10px] font-black uppercase tracking-widest">Categoria</span>
        <div className="min-w-0 flex-1">
          <MultiSeletor testid="categoria" rotulo="Categoria" vazio={carregando ? "Carregando..." : "Escolher categorias"}
            opcoes={catalogo.map((s) => ({ id: s.id, nome: s.nome }))} marcados={Object.keys(marcados).map(Number)}
            desabilitado={desabilitado || carregando} onAlternar={alternarCategoria} />
        </div>
      </div>
      {doLegado && (
        <p className="text-[11px] text-muted-foreground" data-testid="categoria-legado">
          Categoria sugerida pela área de atuação do cadastro antigo. Só vira registro se você alterar e salvar a empresa.
        </p>
      )}

      {escolhidas.length > 0 && (
        <div className="ml-6 space-y-2 border-b-2 border-l-2 border-[#b8892b]/60 pb-3 pl-4" data-testid="segmentos-especialidades-bloco">
          <p className="text-[10px] font-black uppercase tracking-widest">Segmentos / Especialidades</p>
          {escolhidas.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid={`especialidades-${s.slug}`}>
              <span className="w-full sm:w-48 shrink-0 truncate text-[11px] font-black uppercase" title={s.nome}>{s.nome}</span>
              <div className="min-w-0 flex-1">
                <MultiSeletor testid={`especialidade-${s.slug}`} rotulo={`Especialidades de ${s.nome}`}
                  vazio={s.especialidades.length ? "Escolher especialidades" : "Sem especialidades cadastradas"}
                  opcoes={s.especialidades.map((e) => ({ id: e.id, nome: e.nome }))} marcados={marcados[s.id] ?? []}
                  desabilitado={desabilitado || s.especialidades.length === 0} onAlternar={(id) => alternarEsp(s, id)} />
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="concave-3d flex min-h-14 items-center px-3 py-2 text-[12px] leading-snug" data-testid="categoria-explicacao" aria-live="polite">
        {explica ?? "Escolha uma categoria ou especialidade para ver a explicação aqui."}
      </p>
      <p className="text-[10px] text-muted-foreground">
        Vale depois de SALVAR EMPRESA. Não altera a profissão, a especialização nem o cargo de nenhum colaborador.
      </p>
    </section>
  );
}

function textoCategoria(s: CatalogoSegmento): string {
  const partes = [`${s.nome}.`];
  partes.push(s.conselho ? `Conselho de referência: ${s.conselho}; a habilitação de cada profissional é individual.` : "Registro profissional livre ou opcional.");
  if (s.observacao) partes.push(s.observacao);
  return partes.join(" ");
}
function textoEspecialidade(s: CatalogoSegmento, e: EspecialidadeCatalogo): string {
  const partes = [`${s.nome} › ${e.nome}.`];
  if (e.descricao) partes.push(e.descricao);
  if (e.telaPlanejada) partes.push(`Tela planejada: ${e.telaPlanejada} (planejamento; ainda não ativada).`);
  return partes.join(" ");
}
