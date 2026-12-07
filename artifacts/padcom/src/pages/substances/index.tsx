import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useListSubstances, getListSubstancesQueryKey } from "@workspace/api-client-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Beaker, AlertTriangle, Clock, Syringe, Star, ChevronDown, ChevronUp,
  Heart, Brain, Zap, Moon, Dumbbell, Shield, Sparkles, Leaf, Eye, FlaskRound, Info,
  Pencil, Search, Activity, Plus, Power,
} from "lucide-react";
import {
  BODY_SYSTEM_LABELS, getProcedureLabel, getProcedureColor, getCategoryStyle,
  BodySystemBar, BlendComposition, parseComposicao, CategoryMetersShowcase,
} from "./shared";
import { SubstanceEditForm } from "./SubstanceEditForm";
import { FornecedoresPainel } from "./FornecedoresPainel";
import { InsumosPainel } from "./InsumosPainel";
import { SubstanciaNova } from "./SubstanciaNova";
import { ValoresPorFornecedor, useMatrizCompleta } from "./ValoresPorFornecedor";
import { Valor } from "@/components/numeral/Numeral";
import { CatalogoCategorias, CatalogoRegistro } from "./CatalogoLayout";
import { BarraGrupo } from "@/components/ui/barra-grupo";

function BenefitItem({ icon: Icon, label, value, color }: {
  icon: typeof Heart;
  label: string;
  value: string | null | undefined;
  color: string;
}) {
  if (!value) return null;
  return (
    <div className={`panel-3d-sub p-3 border-l-4 ${color} transition-all hover:scale-[1.01]`}>
      <div className="flex items-center gap-2 mb-1">
        <Icon className="h-4 w-4" />
        <span className="text-[10px] font-black uppercase tracking-widest">{label}</span>
      </div>
      <p className="text-xs leading-relaxed opacity-90">{value}</p>
    </div>
  );
}

export default function Substances() {
  const { data: substances, isLoading } = useListSubstances();
  const matriz = useMatrizCompleta();
  // Menor, médio e maior custo por ampola entre todas as ofertas de fornecedores da substância (somente leitura).
  const faixaCusto = (substanciaId: number): { menor: number; medio: number; maior: number } | null => {
    const custos = (matriz.data?.linhas ?? []).filter((l) => l.substanciaId === substanciaId)
      .flatMap((l) => l.celulas.map((c) => c.custoUnitarioCentavos)).filter((c) => c > 0);
    if (!custos.length) return null;
    return { menor: Math.min(...custos), medio: Math.round(custos.reduce((a, c) => a + c, 0) / custos.length), maior: Math.max(...custos) };
  };
  const [expanded, setExpanded] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [filtroCategoria, setFiltroCategoria] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const cardRefs = useRef<Record<number, HTMLElement | null>>({});
  const qc = useQueryClient();
  const [criando, setCriando] = useState(false);
  const [mostrarInativas, setMostrarInativas] = useState(false);
  const [confirmandoId, setConfirmandoId] = useState<number | null>(null);
  const [salvandoAtivo, setSalvandoAtivo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [painelAberto, setPainelAberto] = useState(() => {
    try { return localStorage.getItem("substancias-painel-catalogo-aberto") !== "0"; } catch { return true; }
  });
  const alternarPainel = () => setPainelAberto((atual) => {
    try { localStorage.setItem("substancias-painel-catalogo-aberto", atual ? "0" : "1"); } catch { /* sem armazenamento */ }
    return !atual;
  });

  // Desativar = disponivel:false (nunca apaga; a Matriz e os seletores já respeitam).
  const alternarAtiva = async (substance: any) => {
    const proxima = substance.disponivel === false;
    setSalvandoAtivo(true);
    setAviso(null);
    try {
      const r = await fetch(`/api/substances/${substance.id}`, {
        method: "PATCH",
        headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ disponivel: proxima }),
      });
      if (!r.ok) {
        throw new Error(r.status === 403 ? "Seu acesso não permite alterar substâncias." : r.status === 401 ? "Entre novamente para alterar." : "Não foi possível alterar a situação da substância.");
      }
      await qc.invalidateQueries({ queryKey: getListSubstancesQueryKey() });
      setAviso(proxima ? "Substância reativada." : "Substância desativada. Todos os dados foram preservados.");
      setConfirmandoId(null);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Não foi possível alterar a situação da substância.");
    } finally {
      setSalvandoAtivo(false);
    }
  };

  // Gaveta vertical: abrir edicao fecha os detalhes (e vice-versa); so um por vez.
  // Ao abrir, rola a tela ate o card em edicao.
  const openEdit = (substance: any) => {
    setExpanded(null);
    setEditingId(substance.id);
      requestAnimationFrame(() =>
        (cardRefs.current[substance.id]?.querySelector('[data-testid="form-substancia"]') ?? cardRefs.current[substance.id])?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
  };
  const toggleDetails = (substance: any) => {
    setEditingId(null);
    setExpanded((cur) => (cur === substance.id ? null : substance.id));
  };

  const q = query.trim().toLowerCase();
  const inativas = (substances ?? []).filter((s: any) => s.disponivel === false).length;
  const categoriasLista = [...new Set((substances ?? []).map((s) => s.categoryType || s.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const filtered = (substances ?? []).filter((s: any) => {
    if (!mostrarInativas && s.disponivel === false) return false;
    if (filtroCategoria !== null && (s.categoryType || s.category) !== filtroCategoria) return false;
    if (!q) return true;
    return [s.name, s.category, s.categoryType, s.composicao]
      .filter(Boolean)
      .some((v: string) => v.toLowerCase().includes(q));
  });

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight uppercase">Substâncias, Insumos e Fornecedores — Cadastro</h1>
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mt-1">
            Cadastre substâncias, insumos e fornecedores em seus respectivos painéis.
          </p>
        </div>
      </div>

      <FornecedoresPainel />

      <InsumosPainel />

      <section className="panel-3d overflow-hidden" aria-label="Substâncias" data-testid="painel-substancias">
        <div className="flex items-center justify-between gap-3 p-3 sm:p-4">
          <BarraGrupo titulo="Substâncias" aberto={painelAberto} onAlternar={alternarPainel} testIdControle="button-toggle-painel-substancias" />
        </div>
        <div id="conteudo-painel-substancias" hidden={!painelAberto} className="border-t p-3 sm:p-4 space-y-4">
          <div className="catalogo-ferramentas">
          <Button type="button" className="btn-3d min-h-11 gap-2" onClick={() => setCriando(true)} disabled={criando} data-testid="button-nova-substancia">
            <Plus className="h-4 w-4" aria-hidden="true" /> Nova substância
          </Button>
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por nome, categoria ou composição..." value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9 field-engraved min-h-11" />
          </div>
          </div>
      {criando && (
        <SubstanciaNova
          categorias={Array.from(new Set((substances ?? []).map((x: any) => x.category).filter(Boolean))) as string[]}
          onClose={() => setCriando(false)}
          onCriada={(id) => { setAviso("Substância cadastrada. Use Editar para completar os dados clínicos."); if (id) setQuery(""); }}
        />
      )}

      {aviso && (
        <div className="panel-3d-sub flex items-center gap-3 p-3 text-sm" role="status" data-testid="aviso-substancias">
          <span>{aviso}</span>
          <button type="button" className="ml-auto text-xs font-black uppercase" onClick={() => setAviso(null)}>Fechar</button>
        </div>
      )}

      <label className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground cursor-pointer w-fit">
        <input type="checkbox" checked={mostrarInativas} onChange={(e) => setMostrarInativas(e.target.checked)} className="h-4 w-4 accent-[#16284a]" data-testid="checkbox-mostrar-desativadas" />
        Mostrar desativadas
      </label>
      <CatalogoCategorias categorias={categoriasLista} selecionada={filtroCategoria} onEscolher={setFiltroCategoria} rotulo="Categorias de substâncias" />

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(6)].map((_, i) => (
            <Skeleton key={i} className="h-64 panel-3d-sub" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="panel-3d flex flex-col items-center justify-center py-20">
          <div className="concave-3d p-6 mb-4">
            <Beaker className="mx-auto h-10 w-10 text-muted-foreground opacity-20" />
          </div>
          <h3 className="text-base font-black uppercase tracking-tight text-primary">Nenhuma substância encontrada</h3>
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide mt-1">Ajuste a busca ou cadastre substâncias.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((substance: any) => {
            const isOpen = expanded === substance.id;
            const isEditing = editingId === substance.id;
            const catStyle = getCategoryStyle(substance.categoryType || substance.category);
            const CatIcon = catStyle.icon;
            const bodyEffects = substance.bodySystemEffects && typeof substance.bodySystemEffects === "object"
              ? Object.entries(substance.bodySystemEffects as Record<string, number>).sort((a, b) => (b[1] as number) - (a[1] as number))
              : [];
             const structuredComponents = Array.isArray(substance.components)
               ? substance.components
               : [];
             const hasBlend = Boolean(substance.isBlend) || structuredComponents.length > 0;

            return (
              <CatalogoRegistro
                key={substance.id}
                registroRef={(el) => { cardRefs.current[substance.id] = el; }}
                testId={`registro-substancia-${substance.id}`}
                nome={substance.name}
                icon={CatIcon}
                onDetalhes={() => toggleDetails(substance)}
                etiquetas={<>
                                <span className={`concave-3d px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${catStyle.text}`}>
                                  {substance.categoryType || substance.category}
                                </span>
                                <span className={`concave-3d px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide flex items-center gap-1 ${getProcedureColor(substance.procedureType)}`}>
                                  <Syringe className="h-3 w-3" />
                                  {getProcedureLabel(substance.procedureType)}
                                </span>
                                {substance.disponivel === false && (
                                  <span className="concave-3d px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground" data-testid={`badge-desativada-${substance.id}`}>
                                    DESATIVADA
                                  </span>
                                )}
                                {hasBlend && (
                                  <span className="concave-3d px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-primary">
                                    BLEND
                                  </span>
                                )}
                                {hasBlend && (substance.presentationQuantity || substance.ampouleVolumeMl) && (
                                  <span className="text-[9px] font-bold uppercase tracking-wide text-muted-foreground">
                                    {substance.presentationQuantity ?? "—"} {substance.presentationUnit || "un."}
                                    {substance.ampouleVolumeMl ? ` · ${substance.ampouleVolumeMl} mL` : ""}
                                  </span>
                                )}
                </>}
                destaque={<>
                          {substance.starRating != null && (
                            <div className="flex items-center gap-0.5">
                              {Array.from({ length: 5 }).map((_, i) => (
                                <Star
                                  key={i}
                                  className={`h-4 w-4 ${
                                    i < substance.starRating
                                      ? "fill-amber-400 text-amber-400"
                                      : "text-muted-foreground/20"
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                </>}
                descricao={substance.description}
                indicadores={[
                  ...(["menor", "medio", "maior"] as const).map((k) => {
                    const f = faixaCusto(substance.id);
                    return { rotulo: `Custo ${k === "medio" ? "médio" : k}`, valor: f ? <Valor valor={f[k] / 100} /> : matriz.isLoading ? "…" : "—" };
                  }),
                  { rotulo: "Dose padrão", valor: substance.defaultDose || "—" },
                  { rotulo: "Intervalo", valor: substance.intervalDays ? `${substance.intervalDays} dias` : "—" },
                  { rotulo: "Duração", valor: substance.durationMinutes == null ? "—" : `${new Intl.NumberFormat("pt-BR").format(substance.durationMinutes)} min` },
                  { rotulo: "Estoque", valor: <span className={substance.stockQuantity <= 10 ? "text-amber-600" : ""}>{substance.stockQuantity <= 10 && <AlertTriangle className="inline h-3.5 w-3.5 mr-1" />}{substance.stockQuantity} {substance.stockUnit || "un."}</span> },
                ]}
                acoes={<>
                    <Button
                      className="btn-3d-soft"
                      size="sm"
                      variant={isEditing ? "secondary" : "default"}
                      aria-expanded={isEditing}
                      aria-controls={`subs-edit-${substance.id}`}
                      onClick={() => openEdit(substance)}
                    >
                      Editar
                    </Button>
                    <Button
                      className="btn-3d-soft"
                      size="sm"
                      variant="outline"
                      aria-expanded={confirmandoId === substance.id}
                      onClick={() => setConfirmandoId(confirmandoId === substance.id ? null : substance.id)}
                      disabled={salvandoAtivo}
                      data-testid={`button-ativar-substancia-${substance.id}`}
                    >
                      {substance.disponivel === false ? "Reativar" : "Desativar"}
                    </Button>
                </>}
              >

                {confirmandoId === substance.id && (
                  <div className="concave-3d mx-3 mb-3 flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between" role="alert" data-testid={`confirmar-substancia-${substance.id}`}>
                    <p className="text-sm font-semibold">
                      {substance.disponivel === false ? "Reativar" : "Desativar"} “{substance.name}”? Nada é apagado; procedimentos e protocolos já ligados continuam preservados.
                    </p>
                    <div className="flex gap-2">
                      <Button type="button" variant="outline" className="btn-3d-soft min-h-10" onClick={() => setConfirmandoId(null)} disabled={salvandoAtivo}>Cancelar</Button>
                      <Button type="button" className="btn-3d min-h-10" onClick={() => alternarAtiva(substance)} disabled={salvandoAtivo} data-testid={`button-confirmar-ativar-${substance.id}`}>Confirmar</Button>
                    </div>
                  </div>
                )}

                {isEditing && (
                  <div id={`subs-edit-${substance.id}`}>
                    <SubstanceEditForm
                      substance={substance}
                      onClose={() => setEditingId(null)}
                    />
                  </div>
                )}

                {isOpen && (
                  <div className="px-6 pb-6 space-y-5 animate-in fade-in slide-in-from-top-2 duration-300 border-t pt-5">
                    <ValoresPorFornecedor substanceId={substance.id} />
                    <CategoryMetersShowcase meters={substance.categoryMeters} />
                     {hasBlend && (
                       <BlendComposition
                         composicao={substance.composicao}
                         structuredComponents={structuredComponents}
                       />
                     )}

                    {substance.mainFunction && (
                      <div className="panel-3d-sub border-l-4 border-primary/40 p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <Info className="h-4 w-4 text-primary" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-primary">Função Principal</span>
                        </div>
                        <p className="text-sm">{substance.mainFunction}</p>
                      </div>
                    )}

                    {bodyEffects.length > 0 && (
                      <div>
                        <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-3 flex items-center gap-2">
                          <Activity className="h-4 w-4 text-primary" />
                          Impacto nos Sistemas Corporais
                        </h4>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {bodyEffects.map(([system, score]) => (
                            <BodySystemBar key={system} system={system} score={score as number} />
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-2">
                      <BenefitItem icon={Leaf} label="Longevidade" value={substance.longevityBenefit} color="border-emerald-400" />
                      <BenefitItem icon={Sparkles} label="Qualidade de Vida" value={substance.qualityOfLifeImpact} color="border-violet-400" />
                      <BenefitItem icon={Moon} label="Sono" value={substance.sleepBenefit} color="border-indigo-400" />
                      <BenefitItem icon={Zap} label="Energia" value={substance.energyBenefit} color="border-amber-400" />
                      <BenefitItem icon={Heart} label="Libido" value={substance.libidoBenefit} color="border-rose-400" />
                      <BenefitItem icon={Dumbbell} label="Performance Física" value={substance.physicalPerformance} color="border-orange-400" />
                      <BenefitItem icon={Dumbbell} label="Força Muscular" value={substance.muscleStrength} color="border-red-400" />
                      <BenefitItem icon={Brain} label="Clareza Mental" value={substance.mentalClarity} color="border-purple-400" />
                      <BenefitItem icon={Sparkles} label="Pele, Cabelo e Unhas" value={substance.skinHairNails} color="border-pink-400" />
                      <BenefitItem icon={Shield} label="Imunidade" value={substance.immuneSupport} color="border-blue-400" />
                    </div>

                    {substance.perceivedEffects && (
                      <div className="panel-3d-sub border-l-4 border-accent p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <Eye className="h-4 w-4 text-primary" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-primary">Efeitos Percebidos pelo Cliente</span>
                        </div>
                        <p className="text-sm">{substance.perceivedEffects}</p>
                      </div>
                    )}

                    {substance.timeToEffect && (
                      <div className="panel-3d-sub border-l-4 border-amber-400 p-4">
                        <div className="flex items-center gap-2 mb-1">
                          <Clock className="h-4 w-4 text-amber-600" />
                          <span className="text-[10px] font-black uppercase tracking-widest text-amber-700">Tempo Médio para Resultado</span>
                        </div>
                        <p className="text-sm">{substance.timeToEffect}</p>
                      </div>
                    )}

                    <div className="flex gap-3 flex-col sm:flex-row">
                      {substance.contraindications && (
                        <div className="flex-1 panel-3d-sub border-l-4 border-red-500 p-4">
                          <div className="flex items-center gap-2 mb-1">
                            <AlertTriangle className="h-4 w-4 text-red-500" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-red-600">Contraindicações</span>
                          </div>
                          <p className="text-xs">{substance.contraindications}</p>
                        </div>
                      )}
                      {substance.scientificEvidence && (
                        <div className="flex-1 panel-3d-sub border-l-4 border-slate-400 p-4">
                          <div className="flex items-center gap-2 mb-1">
                            <FlaskRound className="h-4 w-4 text-slate-500" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-slate-600">Evidência Científica</span>
                          </div>
                          <p className="text-xs">{substance.scientificEvidence}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </CatalogoRegistro>
            );
          })}
        </div>
      )}
        </div>
      </section>
    </div>
  );
}
