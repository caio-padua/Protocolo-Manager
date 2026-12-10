// Colaboradores × Clínicas: faixa de filtros recolhível + a lista principal agrupada por clínica e categoria.
// O escopo (quais clínicas e pessoas) vem do servidor, pela sessão; o filtro só esconde linhas já autorizadas.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Building2, ChevronDown, Filter, HelpCircle, Users, X } from "lucide-react";
import { PaxterClientSelector, type PaxterClientOption } from "@/components/PaxterClientSelector";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const TODAS = "todas";
const SEM_CATEGORIA = "__sem_categoria";
const CHAVE_FILTROS = "padcom_colaboradores_filtros";

export type Situacao = "todos" | "ativos" | "inativos";
/** Classificação OFICIAL da empresa (tabelas empresa_segmentos / segmentos_catalogo). Nada aqui é habilitação do colaborador. */
export interface CategoriaEmpresa { slug: string; nome: string; especialidades: { slug: string; nome: string }[] }
interface CatalogoCategoria { id: number; slug: string; nome: string; especialidades: { id: number; slug: string; nome: string }[] }
export interface ClinicaComColaboradores<P> {
  id: number; nome: string; status: string; ativa: boolean; total: number; ativos: number; profissionais: P[]; categorias?: CategoriaEmpresa[];
}
interface Resposta<P> { clinicas: ClinicaComColaboradores<P>[]; totalGlobalPessoas: number; escopo: "todas" | "propria"; catalogo?: CatalogoCategoria[] }
export interface GrupoCategoria<P> { category: string; label: string; items: P[] }

interface Filtros { aberta: boolean; clinica: string; categoria: string; especialidade: string; busca: string; situacao: Situacao }
const PADRAO: Filtros = { aberta: true, clinica: TODAS, categoria: TODAS, especialidade: TODAS, busca: "", situacao: "todos" };

function lerFiltros(): Filtros {
  try {
    const bruto = sessionStorage.getItem(CHAVE_FILTROS);
    if (!bruto) return PADRAO;
    const f = JSON.parse(bruto) as Partial<Filtros>;
    return {
      aberta: f.aberta !== false,
      clinica: typeof f.clinica === "string" ? f.clinica : TODAS,
      categoria: typeof f.categoria === "string" ? f.categoria : TODAS,
      especialidade: typeof f.especialidade === "string" ? f.especialidade : TODAS,
      busca: typeof f.busca === "string" ? f.busca : "",
      situacao: f.situacao === "ativos" || f.situacao === "inativos" ? f.situacao : "todos",
    };
  } catch { return PADRAO; }
}

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
type Minimo = { id: number; photoUrl?: unknown; name?: unknown; role?: unknown; areaName?: unknown; specialtyName?: unknown; active?: unknown };

/** Rótulo pequeno em cima do controle; o "?" explica de onde vêm os dados do filtro. */
function Campo({ rotulo, ajuda, children, span }: { rotulo: string; ajuda: string; children: ReactNode; span: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${span}`}>
      <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-[0.2em] text-muted-foreground" title={ajuda}>
        {rotulo}
        <HelpCircle className="h-3 w-3 opacity-60" aria-label={ajuda} />
      </span>
      {children}
    </div>
  );
}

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
  const clinicaEscolhidaBruta = !dados ? TODAS
    : filtros.clinica !== TODAS && dados.clinicas.some((c) => String(c.id) === filtros.clinica) ? filtros.clinica
    : todas || dados.clinicas.length === 0 ? TODAS : String(dados.clinicas[0].id);

  // ── Categoria > Especialidade da EMPRESA (classificação oficial). Filtra as clínicas; nunca a habilitação da pessoa. ──
  const catalogo = dados?.catalogo ?? [];
  const categoriasEmUso = useMemo(() => {
    const emUso = new Set<string>();
    for (const c of dados?.clinicas ?? []) for (const k of c.categorias ?? []) emUso.add(k.slug);
    return catalogo.filter((k) => emUso.has(k.slug));
  }, [dados, catalogo]);
  const haSemCategoria = (dados?.clinicas ?? []).some((c) => (c.categorias ?? []).length === 0);
  const categoriaEscolhida = filtros.categoria === TODAS || filtros.categoria === SEM_CATEGORIA || categoriasEmUso.some((k) => k.slug === filtros.categoria) ? filtros.categoria : TODAS;
  const especialidadesDaCategoria = useMemo(
    () => catalogo.find((k) => k.slug === categoriaEscolhida)?.especialidades ?? [], [catalogo, categoriaEscolhida]);
  const especialidadeEscolhida = especialidadesDaCategoria.some((e) => e.slug === filtros.especialidade) ? filtros.especialidade : TODAS;
  const passaTaxonomia = useCallback((c: ClinicaComColaboradores<P>): boolean => {
    const cats = c.categorias ?? [];
    if (categoriaEscolhida === TODAS) return true;
    if (categoriaEscolhida === SEM_CATEGORIA) return cats.length === 0;
    const k = cats.find((x) => x.slug === categoriaEscolhida);
    if (!k) return false;
    return especialidadeEscolhida === TODAS || k.especialidades.some((e) => e.slug === especialidadeEscolhida);
  }, [categoriaEscolhida, especialidadeEscolhida]);
  const clinicasDaTaxonomia = useMemo(() => (dados?.clinicas ?? []).filter(passaTaxonomia), [dados, passaTaxonomia]);
  const contaEspecialidade = (slug: string) => (dados?.clinicas ?? []).filter((c) => (c.categorias ?? []).some((k) => k.slug === categoriaEscolhida && k.especialidades.some((e) => e.slug === slug))).length;
  // Dropdown de clínicas: grupos por categoria REAL. Empresa multicategoria aparece em cada grupo; o resultado final não duplica (por id).
  const gruposClinica = useMemo(() => {
    const grupos: { chave: string; rotulo: string; clinicas: ClinicaComColaboradores<P>[] }[] = [];
    for (const k of catalogo) {
      const lista = clinicasDaTaxonomia.filter((c) => (c.categorias ?? []).some((x) => x.slug === k.slug));
      if (lista.length) grupos.push({ chave: k.slug, rotulo: k.nome, clinicas: lista });
    }
    const sem = clinicasDaTaxonomia.filter((c) => (c.categorias ?? []).length === 0);
    if (sem.length) grupos.push({ chave: SEM_CATEGORIA, rotulo: "Sem categoria cadastrada", clinicas: sem });
    return grupos;
  }, [catalogo, clinicasDaTaxonomia]);

  // Clínica escolhida que saiu da categoria/especialidade filtrada volta a "Todas".
  const clinicaEscolhida = clinicaEscolhidaBruta !== TODAS && !clinicasDaTaxonomia.some((c) => String(c.id) === clinicaEscolhidaBruta) ? TODAS : clinicaEscolhidaBruta;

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
    return clinicasDaTaxonomia
      .filter((c) => clinicaEscolhida === TODAS || String(c.id) === clinicaEscolhida)
      .map((c) => ({ ...c, filtrados: c.profissionais.filter(passa) }));
  }, [dados, clinicasDaTaxonomia, clinicaEscolhida, passa]);

  const filtrando = filtros.situacao !== "todos" || termo !== "";
  const buscando = termo !== "" || selecionado !== null;
  // Opções do seletor: pessoas únicas das clínicas autorizadas/escolhidas, com as clínicas onde aparecem.
  const opcoesBusca = useMemo<PaxterClientOption[]>(() => {
    const mapa = new Map<number, { p: P; clinicas: string[] }>();
    for (const c of clinicasDaTaxonomia) {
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
      photoUrl: typeof p.photoUrl === "string" && p.photoUrl ? `${BASE}${p.photoUrl}` : null,
      detail: [typeof p.role === "string" ? p.role : null, typeof p.specialtyName === "string" ? p.specialtyName : null, clinicas.join(" · ")].filter(Boolean).join(" · "),
    }));
  }, [clinicasDaTaxonomia, clinicaEscolhida, filtros.situacao]);
  const nomeSelecionado = opcoesBusca.find((o) => o.id === selecionado)?.name ?? null;
  const encontrados = useMemo(() => {
    const ids = new Set<number>();
    let clinicasComResultado = 0;
    for (const c of clinicasVisiveis) { if (c.filtrados.length) clinicasComResultado++; for (const p of c.filtrados) ids.add(p.id); }
    return { pessoas: ids.size, clinicas: clinicasComResultado };
  }, [clinicasVisiveis]);
  const temFiltro = filtros.clinica !== TODAS || filtros.categoria !== TODAS || filtros.especialidade !== TODAS || filtros.situacao !== "todos" || filtros.busca !== "" || selecionado !== null;
  const limparTudo = () => { setSelecionado(null); setFiltros((f) => ({ ...PADRAO, aberta: f.aberta })); setVersaoBusca((v) => v + 1); };
  const limparBusca = () => { setSelecionado(null); set({ busca: "" }); setVersaoBusca((v) => v + 1); };
  const resumo = [
    clinicaEscolhida === TODAS ? "Todas as clínicas" : dados?.clinicas.find((c) => String(c.id) === clinicaEscolhida)?.nome,
    categoriaEscolhida === TODAS ? null : `Categoria: ${categoriaEscolhida === SEM_CATEGORIA ? "Sem categoria" : catalogo.find((k) => k.slug === categoriaEscolhida)?.nome}`,
    especialidadeEscolhida === TODAS ? null : `Especialidade: ${especialidadesDaCategoria.find((e) => e.slug === especialidadeEscolhida)?.nome}`,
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

        <div id="faixa-filtros-colaboradores" hidden={!filtros.aberta} className="space-y-3">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-6" data-testid="grade-filtros">
            <Campo span="sm:col-span-3" rotulo="Colaborador" ajuda="Busca nas pessoas das clínicas já autorizadas pela sua sessão (nome, cargo, área, especialidade profissional e clínicas).">
              <div className="min-w-0" data-testid="filtro-busca-seletor">
                <PaxterClientSelector
                  key={versaoBusca}
                  variant="search"
                  hideInnerSearch
                  inputClassName="field-engraved h-10 text-foreground placeholder:text-muted-foreground"
                  clientes={opcoesBusca}
                  value={selecionado}
                  onChange={(id) => {
                    setSelecionado(id);
                    const o = opcoesBusca.find((x) => x.id === id);
                    set({ busca: o ? o.name : "" });
                  }}
                  onSearchChange={(t) => { setSelecionado(null); set({ busca: t }); }}
                  placeholder="Buscar colaborador"
                  searchPlaceholder="Digite parte do nome (sem acento ou maiúscula)…"
                  emptyLabel="Nenhum colaborador encontrado."
                />
              </div>
            </Campo>

            <Campo span="sm:col-span-3" rotulo="Clínica" ajuda="Empresas agrupadas pela categoria cadastrada na classificação oficial da empresa. Empresa com várias categorias aparece em cada uma; o resultado conta cada clínica uma vez.">
              <Select value={clinicaEscolhida} onValueChange={(v) => set({ clinica: v })} disabled={!dados || (!todas && dados.clinicas.length <= 1)}>
                <SelectTrigger className="field-engraved h-10" aria-label="Clínica" data-testid="filtro-clinica">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {todas && <SelectItem value={TODAS}>Todas as clínicas</SelectItem>}
                  {gruposClinica.map((g) => (
                    <SelectGroup key={g.chave} data-testid={`grupo-clinica-${g.chave}`}>
                      <SelectLabel className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{g.rotulo}</SelectLabel>
                      {g.clinicas.map((c) => (
                        <SelectItem key={`${g.chave}:${c.id}`} value={String(c.id)}>{c.nome}</SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo span="sm:col-span-2" rotulo="Categoria" ajuda="Categoria da EMPRESA (Medicina, Odontologia…), do cadastro oficial. Não é a profissão do colaborador nem o tipo de estabelecimento.">
              <Select value={categoriaEscolhida} onValueChange={(v) => set({ categoria: v, especialidade: TODAS })} disabled={!dados}>
                <SelectTrigger className="field-engraved h-10" aria-label="Categoria" data-testid="filtro-categoria">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas as categorias</SelectItem>
                  {categoriasEmUso.map((k) => <SelectItem key={k.slug} value={k.slug}>{k.nome}</SelectItem>)}
                  {haSemCategoria && <SelectItem value={SEM_CATEGORIA}>Sem categoria cadastrada</SelectItem>}
                </SelectContent>
              </Select>
            </Campo>

            <Campo span="sm:col-span-2" rotulo="Especialidade" ajuda="Especialidade da EMPRESA dentro da categoria escolhida. Não indica que o colaborador tenha essa habilitação.">
              <Select value={especialidadeEscolhida} onValueChange={(v) => set({ especialidade: v })} disabled={!dados || especialidadesDaCategoria.length === 0}>
                <SelectTrigger className="field-engraved h-10" aria-label="Especialidade" data-testid="filtro-especialidade">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={TODAS}>Todas as especialidades</SelectItem>
                  {especialidadesDaCategoria.map((e) => (
                    <SelectItem key={e.slug} value={e.slug}>{e.nome} ({contaEspecialidade(e.slug)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            <Campo span="sm:col-span-2" rotulo="Situação" ajuda="Estado do colaborador no cadastro: ativo ou inativo.">
              <div className="flex gap-1.5" role="group" aria-label="Situação" data-testid="filtro-situacao">
                {(["todos", "ativos", "inativos"] as const).map((x) => (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={filtros.situacao === x}
                    data-testid={`situacao-${x}`}
                    onClick={() => set({ situacao: x })}
                    className={`${filtros.situacao === x ? "btn-3d" : "btn-3d-soft"} h-10 flex-1 px-2 text-[10px] font-black uppercase tracking-widest`}
                  >
                    {x === "todos" ? "Todos" : x === "ativos" ? "Ativos" : "Inativos"}
                  </button>
                ))}
              </div>
            </Campo>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={limparTudo} disabled={!temFiltro} data-testid="filtros-limpar"
              className="btn-3d-soft inline-flex h-9 items-center gap-1 px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-40">
              <X className="h-3 w-3" /> Limpar filtros
            </button>
            {dados && todas && (
              <div className="concave-3d shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest" data-testid="total-global-pessoas">
                <Users className="mr-1 inline h-3 w-3" /> {dados.totalGlobalPessoas} pessoa{dados.totalGlobalPessoas === 1 ? "" : "s"} no total
              </div>
            )}
          </div>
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
