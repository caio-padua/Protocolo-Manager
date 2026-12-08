import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, PackageOpen, Plus, Pencil, Power } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { CatalogoAbas, CatalogoCategorias, CatalogoEditorCabecalho, CatalogoRegistro, CatalogoRodape, CatalogoSecao } from "./CatalogoLayout";
import { BarraGrupo } from "@/components/ui/barra-grupo";

export type OfertaInsumo = { fornecedorId: number; fornecedorNome: string; marca: string | null; custoUnitarioCentavos: number; custoEmbalagemCentavos: number; quantidadeEmbalagem: number; sintetico: boolean; fonte: string; dataReferencia: string };
export type Insumo = { id: number; categoria: string; subcategoria: string; nome: string; dimensao: string; cor: string; usoClinico: string; unidade: string;
  quantidadeEmbalagem: number; ativo: boolean; sintetico: boolean; origem: string; versao: number; marcas: string[]; ofertas: OfertaInsumo[] };

export const INSUMOS_KEY = ["insumos"] as const;
export const brlC = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const CHAVE = "substancias-painel-insumos-aberto";

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: collabAuthHeaders({ "Content-Type": "application/json" }) });
  const corpo = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((corpo as { error?: string }).error ?? "Não foi possível concluir a operação.");
  return corpo as T;
}
export const useInsumos = () => useQuery({ queryKey: INSUMOS_KEY, queryFn: () => api<{ insumos: Insumo[] }>("/api/insumos").then((x) => x.insumos) });
type Forn = { id: number; nome: string; ativo: boolean; forneceInsumos?: boolean | null };
const useFornecedores = () => useQuery({ queryKey: ["fornecedores-lista"], queryFn: () => api<Forn[]>("/api/fornecedores"), select: (dados) => dados.filter(f => f.forneceInsumos === true) });

const centavosDe = (t: string): number => { const n = Number(t.replace(/\./g, "").replace(",", ".")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const reaisDe = (c: number) => (c / 100).toFixed(2).replace(".", ",");

type Form = { id: number | null; versao: number; categoria: string; subcategoria: string; nome: string; dimensao: string; cor: string; usoClinico: string; unidade: string;
  quantidadeEmbalagem: string; marcas: string[]; ofertas: { fornecedorId: number | ""; marca: string; unit: string; embalagem: string }[] };
const ofertaVazia = () => ({ fornecedorId: "" as const, marca: "", unit: "", embalagem: "" });
const vazio: Form = { id: null, versao: 0, categoria: "", subcategoria: "", nome: "", dimensao: "", cor: "", usoClinico: "", unidade: "", quantidadeEmbalagem: "1", marcas: ["", "", "", ""], ofertas: [ofertaVazia(), ofertaVazia()] };
const doInsumo = (i: Insumo): Form => ({ id: i.id, versao: i.versao, categoria: i.categoria, subcategoria: i.subcategoria, nome: i.nome, dimensao: i.dimensao, cor: i.cor, usoClinico: i.usoClinico,
  unidade: i.unidade, quantidadeEmbalagem: String(i.quantidadeEmbalagem), marcas: [...i.marcas, "", "", "", ""].slice(0, 4),
  ofertas: i.ofertas.length ? i.ofertas.map((o) => ({ fornecedorId: o.fornecedorId, marca: o.marca ?? "", unit: reaisDe(o.custoUnitarioCentavos), embalagem: reaisDe(o.custoEmbalagemCentavos) })) : [ofertaVazia(), ofertaVazia()] });

/** O cadastro e a matriz compartilham a mesma edição e a mesma persistência. */
export function EditorInsumo({ insumo, categorias, onFechar }: { insumo: Insumo; categorias: string[]; onFechar: () => void }) {
  return <Formulario key={`${insumo.id}-${insumo.versao}`} inicial={doInsumo(insumo)} categorias={categorias} onFechar={onFechar} />;
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{rotulo}{children}</label>;
}
const entrada = "concave-3d min-h-10 px-3 text-sm font-medium normal-case tracking-normal text-foreground";

function Formulario({ inicial, categorias, onFechar }: { inicial: Form; categorias: string[]; onFechar: () => void }) {
  const qc = useQueryClient();
  const forn = useFornecedores();
  const [f, setF] = useState<Form>(inicial);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const alterarQuantidade = (valor: string) => setF((x) => {
    const quantidadeEmbalagem = valor.replace(/\D/g, "");
    const qtd = Number(quantidadeEmbalagem);
    return { ...x, quantidadeEmbalagem, ofertas: x.ofertas.map((o) => ({
      ...o, unit: o.embalagem && qtd > 0 ? reaisDe(Math.round(centavosDe(o.embalagem) / qtd)) : "",
    })) };
  });
  const alterarPreco = (indice: number, campo: "unit" | "embalagem", valor: string) => setF((x) => ({
    ...x, ofertas: x.ofertas.map((o, j) => {
      if (j !== indice) return o;
      const qtd = Number(x.quantidadeEmbalagem);
      return campo === "unit"
        ? { ...o, unit: valor, embalagem: valor && qtd > 0 ? reaisDe(centavosDe(valor) * qtd) : "" }
        : { ...o, embalagem: valor, unit: valor && qtd > 0 ? reaisDe(Math.round(centavosDe(valor) / qtd)) : "" };
    }),
  }));
  const marcasOk = f.marcas.map((m) => m.trim()).filter(Boolean);
  const salvar = useMutation({
    mutationFn: () => {
      const qtd = Number(f.quantidadeEmbalagem);
      const ofertas = f.ofertas.filter((o) => o.fornecedorId !== "" || o.unit || o.embalagem || o.marca);
      if (!Number.isSafeInteger(qtd) || qtd <= 0) throw new Error("Informe uma quantidade por embalagem maior que zero.");
      if (ofertas.some((o) => o.fornecedorId === "" || centavosDe(o.unit) <= 0 || centavosDe(o.embalagem) <= 0)) {
        throw new Error("Complete fornecedor, preço unitário e preço da embalagem de cada oferta; os preços devem ser maiores que zero.");
      }
      const corpo = { categoria: f.categoria, subcategoria: f.subcategoria, nome: f.nome, dimensao: f.dimensao, cor: f.cor, usoClinico: f.usoClinico, unidade: f.unidade,
        quantidadeEmbalagem: qtd, marcas: marcasOk,
        ofertas: ofertas.map((o) => ({ fornecedorId: o.fornecedorId, marca: o.marca || null, custoUnitarioCentavos: centavosDe(o.unit), custoEmbalagemCentavos: centavosDe(o.embalagem) })) };
      return f.id === null ? api("/api/insumos", { method: "POST", body: JSON.stringify(corpo) }) : api(`/api/insumos/${f.id}`, { method: "PUT", body: JSON.stringify({ ...corpo, versao: f.versao }) });
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: INSUMOS_KEY }); await qc.invalidateQueries({ queryKey: ["insumos-matriz"] }); onFechar(); },
  });
  return (
    <div className="catalogo-editor" data-testid="form-insumo">
      <CatalogoEditorCabecalho icon={PackageOpen} titulo={f.id === null ? "Novo insumo" : "Editar insumo"} descricao={f.nome || "Cadastro do material"} />
      <fieldset disabled={salvar.isPending} className="space-y-3 min-w-0">
      <CatalogoAbas>
      <CatalogoSecao icon={PackageOpen} titulo="Identificação" descricao="Nome, categoria, características e uso do material.">
      <div className="catalogo-grade grid grid-cols-2 gap-3">
        <Campo rotulo="Categoria"><input className={entrada} list="insumo-categorias" value={f.categoria} onChange={(e) => set("categoria", e.target.value)} data-testid="insumo-categoria" /></Campo>
        <Campo rotulo="Subcategoria"><input className={entrada} value={f.subcategoria} onChange={(e) => set("subcategoria", e.target.value)} /></Campo>
        <Campo rotulo="Nome do item"><input className={`${entrada} lg:col-span-2`} value={f.nome} onChange={(e) => set("nome", e.target.value)} data-testid="insumo-nome" /></Campo>
      </div>
      </CatalogoSecao>
      <CatalogoSecao icon={PackageOpen} grupo="apresentacao" titulo="Apresentação" descricao="Características físicas e quantidade contida na embalagem.">
      <div className="catalogo-grade grid grid-cols-2 gap-3">
        <Campo rotulo="Dimensão / volume"><input className={entrada} value={f.dimensao} onChange={(e) => set("dimensao", e.target.value)} /></Campo>
        <Campo rotulo="Cor"><input className={entrada} value={f.cor} onChange={(e) => set("cor", e.target.value)} /></Campo>
        <Campo rotulo="Unidade de compra"><input className={entrada} value={f.unidade} onChange={(e) => set("unidade", e.target.value)} placeholder="Cx c/ 100 un" /></Campo>
        <Campo rotulo="Quantidade por embalagem"><input className={entrada} inputMode="numeric" value={f.quantidadeEmbalagem} onChange={(e) => alterarQuantidade(e.target.value)} /></Campo>
      </div>
      </CatalogoSecao>
      <CatalogoSecao icon={PackageOpen} grupo="apresentacao" titulo="Marcas" descricao="Fabricante do produto, de uma a quatro marcas; não confundir com quem vende.">
        <div className="catalogo-grade grid grid-cols-2 gap-3">
          {f.marcas.map((m, k) => <Campo key={k} rotulo={`Marca ${k + 1}`}><input className={entrada} aria-label={`Marca ${k + 1}`} placeholder={`Marca ${k + 1}`} value={m} onChange={(e) => {
            const valor = e.target.value;
            setF((x) => ({ ...x, marcas: x.marcas.map((marca, j) => j === k ? valor : marca),
              ofertas: x.ofertas.map((o) => m.trim() && o.marca === m.trim() ? { ...o, marca: valor.trim() } : o) }));
          }} data-testid={`insumo-marca-${k + 1}`} /></Campo>)}
        </div>
      </CatalogoSecao>
      <CatalogoSecao icon={PackageOpen} grupo="informacoes" titulo="Uso clínico" descricao="Finalidade do material no atendimento.">
        <Campo rotulo="Uso clínico"><input className={entrada} value={f.usoClinico} onChange={(e) => set("usoClinico", e.target.value)} /></Campo>
      </CatalogoSecao>
      <CatalogoSecao icon={PackageOpen} grupo="fornecedores" titulo="Fornecedores e preços" descricao="Quem vende, marca ofertada e custos por unidade e por embalagem.">
        <div className="space-y-2">
          {f.ofertas.map((o, k) => (
            <div key={k} className="catalogo-grade concave-3d p-3 grid grid-cols-2 gap-3">
              <Campo rotulo={`Fornecedor ${k + 1}`}>
              <select className={entrada} value={o.fornecedorId} onChange={(e) => set("ofertas", f.ofertas.map((x, j) => (j === k ? { ...x, fornecedorId: e.target.value ? Number(e.target.value) : "" } : x)))} aria-label={`Fornecedor ${k + 1}`}>
                <option value="">Fornecedor {k + 1}</option>
                {(forn.data ?? []).filter((x) => x.ativo || x.id === o.fornecedorId).map((x) => <option key={x.id} value={x.id}>{x.nome}{x.ativo ? "" : " (inativo)"}</option>)}
              </select>
              {!!o.fornecedorId && forn.isSuccess && !forn.data?.some(x => x.id === o.fornecedorId) && <p role="alert" className="text-xs text-amber-700">O fornecedor desta oferta não está classificado como fornecedor de insumos; revise o vínculo no cadastro, sem apagar o histórico.</p>}
              </Campo>
              <Campo rotulo={`Marca ofertada ${k + 1}`}>
              <select className={entrada} value={o.marca} onChange={(e) => set("ofertas", f.ofertas.map((x, j) => (j === k ? { ...x, marca: e.target.value } : x)))} aria-label={`Marca ofertada ${k + 1}`}>
                <option value="">Marca ofertada</option>
                {marcasOk.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              </Campo>
              <Campo rotulo={`Preço unitário ${k + 1} (reais)`}><input className={entrada} inputMode="decimal" value={o.unit} onChange={(e) => alterarPreco(k, "unit", e.target.value)} aria-label={`Custo unitário ${k + 1}`} /></Campo>
              <Campo rotulo={`Preço da embalagem ${k + 1} (reais)`}><input className={entrada} inputMode="decimal" value={o.embalagem} onChange={(e) => alterarPreco(k, "embalagem", e.target.value)} aria-label={`Custo da embalagem ${k + 1}`} /></Campo>
            </div>
          ))}
          <button type="button" className="btn-3d-soft min-h-9 px-3 text-xs font-black uppercase tracking-widest" onClick={() => set("ofertas", [...f.ofertas, ofertaVazia()])}>Adicionar fornecedor</button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Embalagem ou quantidade alteradas recalculam o unitário; editar o unitário recalcula a embalagem. Valores arredondados em centavos.</p>
        {forn.isError && <p role="alert" className="text-sm text-amber-700">Não foi possível carregar os fornecedores. Reabra a edição para tentar novamente.</p>}
      </CatalogoSecao>
      </CatalogoAbas>
      {salvar.isError && <p role="alert" className="text-sm text-amber-700">{(salvar.error as Error).message}</p>}
      <CatalogoRodape>
        <button type="button" className="btn-3d-soft min-h-10 px-4 text-xs font-black uppercase tracking-widest" onClick={onFechar}>Cancelar</button>
        <button type="button" className="btn-3d min-h-10 px-4 text-xs font-black uppercase tracking-widest" disabled={salvar.isPending} onClick={() => salvar.mutate()} data-testid="insumo-salvar">Salvar insumo</button>
      </CatalogoRodape>
      <datalist id="insumo-categorias">{categorias.map((c) => <option key={c} value={c} />)}</datalist>
      </fieldset>
    </div>
  );
}

/** Painel horizontal (Minimizar/Maximizar) dentro de Substâncias: cadastro de insumos segmentados por categoria. */
export function InsumosPainel() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(() => { try { return localStorage.getItem(CHAVE) === "1"; } catch { return false; } });
  const [cat, setCat] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (form) editorRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [form]);
  const q = useInsumos();
  const alternar = () => { const p = !aberto; setAberto(p); try { localStorage.setItem(CHAVE, p ? "1" : "0"); } catch { /* sem armazenamento */ } };
  const ativo = useMutation({ mutationFn: (v: { id: number; ativo: boolean }) => api(`/api/insumos/${v.id}/ativo`, { method: "PATCH", body: JSON.stringify({ ativo: v.ativo }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: INSUMOS_KEY }) });
  const popular = useMutation({ mutationFn: () => api("/api/insumos/popular-catalogo", { method: "POST", body: "{}" }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: INSUMOS_KEY }); await qc.invalidateQueries({ queryKey: ["fornecedores-lista"] }); } });
  const todos = q.data ?? [];
  const categorias = useMemo(() => { const m = new Map<string, number>(); todos.forEach((i) => m.set(i.categoria, (m.get(i.categoria) ?? 0) + 1)); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR")); }, [todos]);
  const lista = useMemo(() => { const t = busca.trim().toLowerCase(); return todos.filter((i) => (!cat || i.categoria === cat) && (!t || `${i.nome} ${i.subcategoria} ${i.marcas.join(" ")} ${i.usoClinico}`.toLowerCase().includes(t))); }, [todos, cat, busca]);
  return (
    <section className="panel-3d overflow-hidden" data-testid="painel-insumos" aria-label="Insumos">
      <div className="flex items-center justify-between gap-3 p-3 sm:p-4">
        <BarraGrupo titulo="Insumos e materiais" aberto={aberto} onAlternar={alternar} testIdControle="button-toggle-painel-insumos" />
      </div>
        <div hidden={!aberto} className="border-t p-3 sm:p-4 space-y-3">
          <div className="catalogo-ferramentas">
            <button type="button" className="btn-3d inline-flex min-h-10 items-center gap-2 px-4 text-xs font-black uppercase tracking-widest" onClick={() => setForm(vazio)} data-testid="button-novo-insumo"><Plus className="h-4 w-4" /> Novo insumo</button>
            <input className="concave-3d min-h-11 min-w-0 w-full px-3 text-sm" placeholder="Buscar insumo, marca ou uso" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar insumo" />
            {todos.length === 0 && !q.isLoading && (
              <button type="button" className="btn-3d-soft min-h-10 px-4 text-xs font-black uppercase tracking-widest" disabled={popular.isPending} onClick={() => popular.mutate()}>Carregar catálogo de insumos</button>
            )}
          </div>
          {(popular.isError || q.isError) && <p role="alert" className="text-sm text-amber-700">{((popular.error ?? q.error) as Error).message}</p>}
          {form?.id === null && <div ref={editorRef} className="scroll-mt-4"><Formulario key="novo" inicial={form} categorias={categorias.map(([c]) => c)} onFechar={() => setForm(null)} /></div>}
          <CatalogoCategorias categorias={categorias.map(([c]) => c)} selecionada={cat} onEscolher={setCat} rotulo="Categorias de insumos" />
          <div className="space-y-4" data-testid="lista-insumos">
            {lista.map((i) => <CatalogoRegistro key={i.id} nome={i.nome} icon={PackageOpen} testId={`linha-insumo-${i.id}`}
              etiquetas={<><span className="concave-3d px-2 py-0.5">{i.categoria}</span><span>{i.subcategoria}</span>
                {!i.ativo && <span className="concave-3d px-2 py-0.5">Desativado</span>}</>}
              descricao={i.usoClinico}
              indicadores={[
                { rotulo: "Dimensão", valor: i.dimensao },
                { rotulo: "Cor", valor: i.cor },
                { rotulo: "Marcas", valor: i.marcas.join(" · ") },
                { rotulo: "Embalagem", valor: `${i.quantidadeEmbalagem} · ${i.unidade}` },
                { rotulo: "Fornecedores e preços", valor: i.ofertas.length ? i.ofertas.map((o) =>
                  <div key={o.fornecedorId} className="mb-1 flex min-w-0 flex-col">
                    <span className="font-semibold">{o.fornecedorNome}</span>
                    <span>Embalagem: {brlC(o.custoEmbalagemCentavos)} · unidade: {brlC(o.custoUnitarioCentavos)}</span>
                  </div>) : "—" },
              ]}
              acoes={<>
                <button type="button" className="btn-3d-soft" aria-label={`Editar ${i.nome}`} aria-expanded={form?.id === i.id}
                  onClick={() => form?.id === i.id ? editorRef.current?.scrollIntoView({ block: "start" }) : setForm(doInsumo(i))}>
                  Editar
                </button>
                <button type="button" className="btn-3d-soft" aria-label={i.ativo ? `Desativar ${i.nome}` : `Reativar ${i.nome}`} disabled={ativo.isPending}
                  onClick={() => ativo.mutate({ id: i.id, ativo: !i.ativo })}>{i.ativo ? "Desativar" : "Reativar"}</button>
              </>}>
              {form?.id === i.id && <div ref={editorRef} className="scroll-mt-4"><Formulario key={`${form.id}-${form.versao}`} inicial={form} categorias={categorias.map(([c]) => c)} onFechar={() => setForm(null)} /></div>}
            </CatalogoRegistro>)}
            {!lista.length && !q.isLoading && <p className="panel-3d-sub p-6 text-center text-sm text-muted-foreground">Nenhum insumo nesta seleção.</p>}
            {ativo.isError && <p role="alert" className="text-sm text-amber-700">{(ativo.error as Error).message}</p>}
          </div>
        </div>
    </section>
  );
}
