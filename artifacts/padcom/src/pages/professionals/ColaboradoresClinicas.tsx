// Colaboradores × Clínicas: faixa de filtros recolhível + a lista principal agrupada por clínica e categoria.
// O escopo (quais clínicas e pessoas) vem do servidor, pela sessão; o filtro só esconde linhas já autorizadas.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Building2, ChevronDown, Filter, Users, X } from "lucide-react";
import { PaxterClientSelector, type PaxterClientOption } from "@/components/PaxterClientSelector";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const TODAS = "todas";
const CHAVE_FILTROS = "padcom_colaboradores_filtros";

export type Situacao = "todos" | "ativos" | "inativos";
export interface ClinicaComColaboradores<P> {
  id: number; nome: string; status: string; ativa: boolean; total: number; ativos: number; profissionais: P[];
}
interface Resposta<P> { clinicas: ClinicaComColaboradores<P>[]; totalGlobalPessoas: number; escopo: "todas" | "propria" }
export interface GrupoCategoria<P> { category: string; label: string; items: P[] }

interface Filtros { aberta: boolean; clinica: string; busca: string; situacao: Situacao }
const PADRAO: Filtros = { aberta: true, clinica: TODAS, busca: "", situacao: "todos" };

function lerFiltros(): Filtros {
  try {
    const bruto = sessionStorage.getItem(CHAVE_FILTROS);
    if (!bruto) return PADRAO;
    const f = JSON.parse(bruto) as Partial<Filtros>;
    return {
      aberta: f.aberta !== false,
      clinica: typeof f.clinica === "string" ? f.clinica : TODAS,
      busca: typeof f.busca === "string" ? f.busca : "",
      situacao: f.situacao === "ativos" || f.situacao === "inativos" ? f.situacao : "todos",
    };
  } catch { return PADRAO; }
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
type Minimo = { id: number; name?: unknown; role?: unknown; areaName?: unknown; specialtyName?: unknown; active?: unknown };

interface Props<P extends Minimo> {
  /** Muda quando a lista precisa ser relida (depois de salvar um cadastro). */
  chave: number;
  agrupar: (itens: P[]) => GrupoCategoria<P>[];
  renderCartao: (pro: P, clinica: { id: number; nome: string }) => ReactNode;
}

export default function ColaboradoresClinicas<P extends Minimo>({ chave, agrupar, renderCartao }: Props<P>) {
  const [filtros, setFiltros] = useState<Filtros>(lerFiltros);
  const [dados, setDados] = useState<Resposta<P> | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  // Painéis e subpainéis que o usuário abriu/fechou à mão; o resto segue o padrão.
  const [selecionado, setSelecionado] = useState<number | null>(null);
  const [versaoBusca, setVersaoBusca] = useState(0);
  const [clinicasAbertas, setClinicasAbertas] = useState<Record<number, boolean>>({});
  const [subFechados, setSubFechados] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try { sessionStorage.setItem(CHAVE_FILTROS, JSON.stringify(filtros)); } catch { /* sem armazenamento: segue sem persistir */ }
  }, [filtros]);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const token = getCollabToken();
      const r = await fetch(`${BASE}/api/professionals/por-clinica`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: "no-store",
      });
      if (!r.ok) {
        const corpo = await r.json().catch(() => null) as { error?: string } | null;
        throw new Error(corpo?.error ?? "Não foi possível carregar os colaboradores.");
      }
      setDados(await r.json() as Resposta<P>);
      setErro(null);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível carregar os colaboradores.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(); }, [carregar, chave]);

  const set = (parte: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parte }));
  const todas = dados?.escopo === "todas";
  // Clínica escolhida que não existe mais (ou que a sessão não enxerga) volta a "Todas".
  const clinicaEscolhida = !dados ? TODAS
    : filtros.clinica !== TODAS && dados.clinicas.some((c) => String(c.id) === filtros.clinica) ? filtros.clinica
    : todas || dados.clinicas.length === 0 ? TODAS : String(dados.clinicas[0].id);

  const termo = semAcento(filtros.busca.trim());
  const passa = useCallback((p: P): boolean => {
    const ativo = p.active !== false;
    if (filtros.situacao === "ativos" && !ativo) return false;
    if (filtros.situacao === "inativos" && ativo) return false;
    if (selecionado !== null) return p.id === selecionado;
    if (!termo) return true;
    return semAcento([p.name, p.role, p.areaName, p.specialtyName].filter((v): v is string => typeof v === "string" && v !== "").join(" ")).includes(termo);
  }, [filtros.situacao, termo, selecionado]);

  const clinicasVisiveis = useMemo(() => {
    if (!dados) return [];
    return dados.clinicas
      .filter((c) => clinicaEscolhida === TODAS || String(c.id) === clinicaEscolhida)
      .map((c) => ({ ...c, filtrados: c.profissionais.filter(passa) }));
  }, [dados, clinicaEscolhida, passa]);

  const filtrando = filtros.situacao !== "todos" || termo !== "";
  const buscando = termo !== "" || selecionado !== null;
  // Opções do seletor: pessoas únicas das clínicas autorizadas/escolhidas, com as clínicas onde aparecem.
  const opcoesBusca = useMemo<PaxterClientOption[]>(() => {
    const mapa = new Map<number, { p: P; clinicas: string[] }>();
    for (const c of dados?.clinicas ?? []) {
      if (clinicaEscolhida !== TODAS && String(c.id) !== clinicaEscolhida) continue;
      for (const p of c.profissionais) {
        if (filtros.situacao === "ativos" && p.active === false) continue;
        if (filtros.situacao === "inativos" && p.active !== false) continue;
        const e = mapa.get(p.id) ?? { p, clinicas: [] };
        e.clinicas.push(c.nome);
        mapa.set(p.id, e);
      }
    }
    return [...mapa.values()].map(({ p, clinicas }) => ({
      id: p.id,
      name: String(p.name ?? ""),
      detail: [typeof p.role === "string" ? p.role : null, typeof p.specialtyName === "string" ? p.specialtyName : null, clinicas.join(" · ")].filter(Boolean).join(" · "),
    }));
  }, [dados, clinicaEscolhida, filtros.situacao]);
  const nomeSelecionado = opcoesBusca.find((o) => o.id === selecionado)?.name ?? null;
  const encontrados = useMemo(() => {
    const ids = new Set<number>();
    let clinicasComResultado = 0;
    for (const c of clinicasVisiveis) { if (c.filtrados.length) clinicasComResultado++; for (const p of c.filtrados) ids.add(p.id); }
    return { pessoas: ids.size, clinicas: clinicasComResultado };
  }, [clinicasVisiveis]);
  const limparBusca = () => { setSelecionado(null); set({ busca: "" }); setVersaoBusca((v) => v + 1); };
  const resumo = [
    clinicaEscolhida === TODAS ? "Todas as clínicas" : dados?.clinicas.find((c) => String(c.id) === clinicaEscolhida)?.nome,
    filtros.situacao === "todos" ? null : filtros.situacao === "ativos" ? "Ativos" : "Inativos",
    nomeSelecionado ? `Colaborador: ${nomeSelecionado}` : termo ? `Busca: ${filtros.busca.trim()}` : null,
  ].filter(Boolean).join(" · ");

  const clinicaAberta = (id: number): boolean =>
    clinicasAbertas[id] ?? (buscando || clinicaEscolhida !== TODAS || (dados?.clinicas.length ?? 0) === 1);

  return (
    <section className="space-y-4" data-testid="colaboradores-clinicas" aria-label="Colaboradores por clínica">
      {/* ─── Faixa de filtros: horizontal, recolhível, quebra em linhas no celular ─── */}
      <div className="panel-3d-sub relative p-3 pt-5" data-testid="filtros-colaboradores">
        <button
          type="button"
          onClick={() => set({ aberta: !filtros.aberta })}
          aria-expanded={filtros.aberta}
          aria-controls="faixa-filtros-colaboradores"
          data-testid="filtros-toggle"
          className="bevel-3d absolute -top-3 left-4 inline-flex items-center gap-2 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest"
        >
          <Filter className="h-3 w-3 text-primary" /> Filtros
          <ChevronDown className={`h-3 w-3 transition-transform ${filtros.aberta ? "rotate-180" : ""}`} />
        </button>

        {!filtros.aberta && (
          <p className="truncate pl-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground" data-testid="filtros-resumo">
            {resumo || "Sem filtros"}
          </p>
        )}

        <div id="faixa-filtros-colaboradores" hidden={!filtros.aberta} className="flex flex-wrap items-center gap-2">
          <div className="w-full min-w-0 sm:w-64">
            <Select value={clinicaEscolhida} onValueChange={(v) => set({ clinica: v })} disabled={!dados || (!todas && dados.clinicas.length <= 1)}>
              <SelectTrigger className="field-engraved" aria-label="Clínica" data-testid="filtro-clinica">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {todas && <SelectItem value={TODAS}>Todas as clínicas</SelectItem>}
                {(dados?.clinicas ?? []).map((c) => (
                  <SelectItem key={c.id} value={String(c.id)}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="w-full min-w-0 sm:min-w-[14rem] sm:flex-1" data-testid="filtro-busca-seletor">
            <PaxterClientSelector
              key={versaoBusca}
              variant="search"
              hideInnerSearch
              inputClassName="field-engraved text-foreground placeholder:text-muted-foreground"
              clientes={opcoesBusca}
              value={selecionado}
              onChange={(id) => {
                setSelecionado(id);
                const o = opcoesBusca.find((x) => x.id === id);
                set({ busca: o ? o.name : "" });
              }}
              onSearchChange={(t) => { setSelecionado(null); set({ busca: t }); }}
              placeholder="Buscar colaborador por nome, cargo ou clínica"
              searchPlaceholder="Digite parte do nome (sem acento ou maiúscula)…"
              emptyLabel="Nenhum colaborador encontrado."
            />
          </div>

          <div className="flex w-full min-w-0 gap-1.5 sm:w-auto" role="group" aria-label="Situação" data-testid="filtro-situacao">
            {(["todos", "ativos", "inativos"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={filtros.situacao === s}
                data-testid={`situacao-${s}`}
                onClick={() => set({ situacao: s })}
                className={`${filtros.situacao === s ? "btn-3d" : "btn-3d-soft"} flex-1 px-3 py-2 text-[10px] font-black uppercase tracking-widest sm:flex-none`}
              >
                {s === "todos" ? "Todos" : s === "ativos" ? "Ativos" : "Inativos"}
              </button>
            ))}
          </div>

          {dados && todas && (
            <div className="concave-3d shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest" data-testid="total-global-pessoas">
              <Users className="mr-1 inline h-3 w-3" /> {dados.totalGlobalPessoas} pessoa{dados.totalGlobalPessoas === 1 ? "" : "s"} no total
            </div>
          )}
        </div>
      </div>

      {carregando && !dados && <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Carregando...</p>}
      {erro && (
        <div className="concave-3d flex flex-wrap items-center justify-between gap-3 px-3 py-3" role="alert" data-testid="colaboradores-erro">
          <p className="text-[11px] font-bold text-red-600">{erro}</p>
          <button type="button" className="btn-3d px-3 py-1.5 text-[10px] font-black uppercase" onClick={() => void carregar()}>
            Tentar novamente
          </button>
        </div>
      )}

      {dados && buscando && (
        <div className="concave-3d flex flex-wrap items-center justify-between gap-3 px-3 py-2" role="status" data-testid="resultado-busca">
          <p className="text-[11px] font-bold uppercase tracking-widest">
            {encontrados.pessoas === 0
              ? `Nenhum colaborador encontrado para "${nomeSelecionado ?? filtros.busca.trim()}".`
              : `${encontrados.pessoas} ${encontrados.pessoas === 1 ? "colaborador encontrado" : "colaboradores encontrados"} em ${encontrados.clinicas} ${encontrados.clinicas === 1 ? "clínica" : "clínicas"} — "${nomeSelecionado ?? filtros.busca.trim()}"`}
          </p>
          <button type="button" className="btn-3d-soft inline-flex items-center gap-1 px-3 py-1 text-[10px] font-black uppercase tracking-widest" onClick={limparBusca} data-testid="busca-limpar">
            <X className="h-3 w-3" /> Limpar busca
          </button>
        </div>
      )}
      {/* ─── Lista principal: um painel por clínica, subpainéis por categoria ─── */}
      {dados && clinicasVisiveis.length === 0 && (
        <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Nenhuma clínica encontrada.</p>
      )}
      <div className="space-y-4">
        {clinicasVisiveis.map((c) => {
          const aberta = clinicaAberta(c.id);
          const grupos = agrupar(c.filtrados);
          return (
            <div key={c.id} className="bevel-3d" data-testid={`painel-clinica-${c.id}`}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left"
                aria-expanded={aberta}
                data-testid={`painel-clinica-${c.id}-toggle`}
                onClick={() => setClinicasAbertas((m) => ({ ...m, [c.id]: !aberta }))}
              >
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate text-[11px] font-black uppercase tracking-[0.18em]">{c.nome}</span>
                <span className="shrink-0 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{c.status}</span>
                <span className="concave-3d shrink-0 px-2 py-0.5 text-[10px] font-black tabular-nums" data-testid={`contagem-${c.id}`}>
                  {filtrando ? `${c.filtrados.length} de ${c.total}` : c.total} {c.total === 1 && !filtrando ? "pessoa" : "pessoas"}
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${aberta ? "rotate-180" : ""}`} />
              </button>

              {aberta && (
                <div className="space-y-4 px-4 pb-4">
                  {c.filtrados.length === 0 && (
                    <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground" data-testid={`vazia-${c.id}`}>
                      {c.total === 0 ? "Nenhum colaborador vinculado a esta clínica." : buscando ? `Nenhum resultado nesta clínica para "${nomeSelecionado ?? filtros.busca.trim()}".` : "Nenhum colaborador com estes filtros."}
                    </p>
                  )}
                  {grupos.map(({ category, label, items }) => {
                    const chaveSub = `${c.id}:${category}`;
                    const subAberto = !subFechados[chaveSub];
                    return (
                      <div key={category} className="panel-3d-sub space-y-3 p-3" data-testid={`subpainel-${c.id}-${category}`}>
                        <button
                          type="button"
                          className="flex w-full items-center gap-3 text-left"
                          aria-expanded={subAberto}
                          data-testid={`subpainel-${c.id}-${category}-toggle`}
                          onClick={() => setSubFechados((m) => ({ ...m, [chaveSub]: subAberto }))}
                        >
                          <span className="text-[10px] font-black uppercase tracking-[0.22em] text-foreground">{label}</span>
                          <span className="concave-3d px-2 py-0.5 text-[9px] font-black tabular-nums text-muted-foreground">{items.length}</span>
                          <ChevronDown className={`ml-auto h-3.5 w-3.5 transition-transform ${subAberto ? "rotate-180" : ""}`} />
                        </button>
                        {subAberto && (
                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                            {items.map((p) => (
                              <div key={p.id} data-testid={`cartao-${c.id}-${p.id}`}>{renderCartao(p, { id: c.id, nome: c.nome })}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
