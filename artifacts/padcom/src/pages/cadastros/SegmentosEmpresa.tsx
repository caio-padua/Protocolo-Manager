import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PlacaSecao } from "@/components/ui/placa-secao";
import { collabAuthHeaders } from "@/lib/collab-auth";

const apiBase = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;

export interface CatalogoSegmento { id: number; slug: string; nome: string; especialidades: { id: number; slug: string; nome: string }[] }
export interface ItemSegmento { segmentoId: number; especialidadeId: number | null }

/** Marcados por segmento: conjunto de especialidades (vazio = segmento sem especialidade). */
type Marcados = Record<number, number[]>;

const paraMarcados = (itens: ItemSegmento[]): Marcados => {
  const m: Marcados = {};
  for (const i of itens) { (m[i.segmentoId] ??= []); if (i.especialidadeId !== null) m[i.segmentoId].push(i.especialidadeId); }
  return m;
};
export const paraItens = (m: Marcados): ItemSegmento[] =>
  Object.entries(m).flatMap<ItemSegmento>(([seg, esps]) => esps.length
    ? esps.map((e) => ({ segmentoId: Number(seg), especialidadeId: e }))
    : [{ segmentoId: Number(seg), especialidadeId: null }]);

export async function gravarSegmentos(empresaId: number, itens: ItemSegmento[]): Promise<void> {
  const r = await fetch(`${apiBase}/empresas/${empresaId}/segmentos`, {
    method: "PUT", headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify({ segmentos: itens }),
  });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || "Não foi possível salvar os segmentos.");
}

/**
 * Segmento e especialidade da EMPRESA. Taxonomia separada da profissão e da especialização de cada colaborador
 * e do cargo de acesso: aqui nada muda cadastro de profissional. Uma empresa pode ter mais de um segmento.
 * As escolhas só valem depois de SALVAR EMPRESA (o pai recebe a lista em onAlterar).
 */
export function SegmentosEmpresa({ empresaId, desabilitado, onAlterar }: {
  empresaId: number | null; desabilitado: boolean; onAlterar: (itens: ItemSegmento[]) => void;
}) {
  const { data: catalogo = [], isError: catalogoFalhou } = useQuery<CatalogoSegmento[]>({
    queryKey: ["empresas-segmentos-catalogo"],
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/segmentos/catalogo`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("catalogo");
      return r.json();
    },
  });
  const { data: atuais, isError: atuaisFalhou } = useQuery<ItemSegmento[]>({
    queryKey: ["empresa-segmentos", empresaId],
    enabled: empresaId !== null,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresaId}/segmentos`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("segmentos");
      return r.json();
    },
  });
  const [marcados, setMarcados] = useState<Marcados>({});
  const carregou = useRef<number | null | "novo">(null);
  useEffect(() => {
    const chave = empresaId === null ? "novo" : empresaId;
    if (empresaId === null) { if (carregou.current !== "novo") { carregou.current = "novo"; setMarcados({}); } return; }
    if (atuais && carregou.current !== chave) { carregou.current = chave; setMarcados(paraMarcados(atuais)); }
  }, [empresaId, atuais]);

  const mudar = (m: Marcados) => { setMarcados(m); onAlterar(paraItens(m)); };
  const alternarSegmento = (id: number) => {
    const m = { ...marcados };
    if (id in m) delete m[id]; else m[id] = [];
    mudar(m);
  };
  const alternarEspecialidade = (seg: number, esp: number) => {
    const atual = marcados[seg] ?? [];
    mudar({ ...marcados, [seg]: atual.includes(esp) ? atual.filter((x) => x !== esp) : [...atual, esp] });
  };
  const escolhidos = useMemo(() => catalogo.filter((s) => s.id in marcados), [catalogo, marcados]);

  return (
    <section className="space-y-2" data-testid="segmentos-empresa">
      <PlacaSecao titulo="Segmentos e especialidades" dica="o que a empresa faz; pode ter mais de um segmento" />
      {(catalogoFalhou || atuaisFalhou) && (
        <p role="alert" className="text-[12px] font-bold text-destructive">Não foi possível carregar os segmentos. Nada foi alterado.</p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Segmentos">
        {catalogo.map((s) => (
          <button key={s.id} type="button" disabled={desabilitado} aria-pressed={s.id in marcados}
            data-testid={`segmento-${s.slug}`} onClick={() => alternarSegmento(s.id)}
            className="bevel-3d pax-escolha flex min-h-12 items-center px-3 py-1.5 text-left text-[10px] font-black uppercase leading-tight tracking-wide">
            {s.nome}
          </button>
        ))}
      </div>
      {escolhidos.map((s) => (
        <div key={s.id} className="concave-3d space-y-1.5 p-2.5" data-testid={`especialidades-${s.slug}`}>
          <p className="text-[10px] font-black uppercase tracking-widest">Especialidades de {s.nome}</p>
          {s.especialidades.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Nenhuma especialidade cadastrada para este segmento. A empresa fica só com o segmento.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {s.especialidades.map((e) => (
                <button key={e.id} type="button" disabled={desabilitado} aria-pressed={(marcados[s.id] ?? []).includes(e.id)}
                  data-testid={`especialidade-${s.slug}-${e.slug}`} onClick={() => alternarEspecialidade(s.id, e.id)}
                  className="bevel-3d pax-escolha px-3 py-1.5 text-[10px] font-black uppercase tracking-wide">
                  {e.nome}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <p className="text-[10px] text-muted-foreground">
        Vale depois de SALVAR EMPRESA. Não altera a profissão, a especialização nem o cargo de nenhum colaborador.
      </p>
    </section>
  );
}
