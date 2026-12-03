import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Search, Users, Briefcase, UserCheck, Layers } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PlacaSecao } from "@/components/ui/placa-secao";
import { collabAuthHeaders } from "@/lib/collab-auth";

const apiBase = import.meta.env.VITE_API_URL || "/api";

interface Cargo {
  id: number; cargo: string; codigoCompleto: string | null; modalidade: string | null; slaDefault: string | null;
  descricaoFuncao: string | null; ativa: boolean;
  podeAcessarFinanceiro: boolean; podeEditarProtocolos: boolean; podeAprovarDespesas: boolean;
  podeAuditarCards: boolean; podeVerOuvidoria: boolean; podeSupervisionar: boolean;
}
interface Colaborador {
  id: number; nomeCompleto: string; emailFuncional: string | null; telefone: string | null;
  statusAtivo: boolean; dataAdmissao: string | null; cargoNome: string | null; cargoModalidade: string | null;
}

const PERMISSOES: Array<[keyof Cargo, string]> = [
  ["podeAcessarFinanceiro", "Financeiro"],
  ["podeEditarProtocolos", "Protocolos"],
  ["podeAprovarDespesas", "Despesas"],
  ["podeAuditarCards", "Auditoria"],
  ["podeVerOuvidoria", "Ouvidoria"],
  ["podeSupervisionar", "Supervisão"],
];

function titulo(s: string): string {
  return s.charAt(0) + s.slice(1).toLowerCase();
}

function useEquipe(empresaId: number, ativo = true) {
  const cargos = useQuery<Cargo[]>({
    queryKey: ["cargos", empresaId], enabled: ativo && empresaId > 0,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresaId}/cargos`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Não foi possível carregar os cargos.");
      return r.json();
    },
  });
  const colaboradores = useQuery<Colaborador[]>({
    queryKey: ["colaboradores", empresaId], enabled: ativo && empresaId > 0,
    queryFn: async () => {
      const r = await fetch(`${apiBase}/empresas/${empresaId}/colaboradores`, { headers: collabAuthHeaders() });
      if (!r.ok) throw new Error("Não foi possível carregar os colaboradores.");
      return r.json();
    },
  });
  return { cargos, colaboradores };
}

function Indicador({ Icon, valor, rotulo }: { Icon: typeof Users; valor: number; rotulo: string }) {
  return (
    <div className="concave-3d flex items-center gap-3 px-4 py-3" style={{ borderRadius: 12 }}>
      <span className="bevel-3d flex h-10 w-10 shrink-0 items-center justify-center" style={{ borderRadius: 12 }}><Icon className="h-5 w-5 text-primary" /></span>
      <div className="min-w-0">
        <div className="text-2xl font-black leading-none tabular-nums">{valor}</div>
        <div className="mt-1 text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground">{rotulo}</div>
      </div>
    </div>
  );
}

function dataBR(v: string | null): string {
  if (!v) return "—";
  const d = new Date(`${v.slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("pt-BR");
}

/** Aba "Equipe" do cadastro da empresa: indicadores, cargos agrupados e colaboradores, com busca e filtro por cargo. */
export function EquipeEmpresaAba({ empresaId }: { empresaId: number }) {
  const { cargos, colaboradores } = useEquipe(empresaId);
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState<string | null>(null);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Cargo[]>();
    for (const c of cargos.data ?? []) mapa.set(c.cargo, [...(mapa.get(c.cargo) ?? []), c]);
    return [...mapa.entries()].map(([nome, itens]) => ({ nome, itens }));
  }, [cargos.data]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return (colaboradores.data ?? []).filter((c) =>
      (!filtro || c.cargoNome === filtro) &&
      (!q || `${c.nomeCompleto} ${c.emailFuncional ?? ""} ${c.cargoNome ?? ""}`.toLowerCase().includes(q)));
  }, [colaboradores.data, busca, filtro]);

  if (cargos.isLoading || colaboradores.isLoading) {
    return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }
  if (cargos.isError || colaboradores.isError) {
    return <p role="alert" className="concave-3d p-4 text-sm text-destructive" style={{ borderRadius: 12 }}>Não foi possível carregar a equipe desta empresa. Feche e abra a janela para tentar de novo.</p>;
  }
  const todos = colaboradores.data ?? [];
  const contagem = (nome: string) => todos.filter((c) => c.cargoNome === nome).length;

  return (
    <div className="space-y-5" data-testid="equipe-aba">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador Icon={Users} valor={todos.length} rotulo="Colaboradores" />
        <Indicador Icon={UserCheck} valor={todos.filter((c) => c.statusAtivo).length} rotulo="Ativos" />
        <Indicador Icon={Briefcase} valor={(cargos.data ?? []).length} rotulo="Cargos" />
        <Indicador Icon={Layers} valor={grupos.length} rotulo="Funções diferentes" />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }}>
          <PlacaSecao titulo="Cargos" dica="clique para filtrar a equipe" />
          {grupos.length === 0 && <p className="concave-3d p-4 text-center text-sm text-muted-foreground" style={{ borderRadius: 12 }}>Nenhum cargo cadastrado.</p>}
          {grupos.map(({ nome, itens }) => {
            const ativo = filtro === nome;
            const perms = PERMISSOES.filter(([k]) => itens.some((c) => c[k] === true));
            return (
              <button key={nome} type="button" onClick={() => setFiltro(ativo ? null : nome)} aria-pressed={ativo}
                data-testid={`equipe-cargo-${nome}`}
                className={`${ativo ? "bevel-3d" : "concave-3d"} block w-full space-y-2 px-4 py-3 text-left`} style={{ borderRadius: 12 }}>
                <div className="flex items-center gap-2">
                  <span aria-hidden className={`paxter-led ${ativo ? "paxter-led-breathe paxter-led-green" : "paxter-led-amber"}`} />
                  <span className="flex-1 text-[12px] font-black uppercase tracking-widest">{titulo(nome)}</span>
                  <span className="text-[11px] font-bold text-muted-foreground">{contagem(nome)} {contagem(nome) === 1 ? "pessoa" : "pessoas"}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {itens.map((c) => (
                    <span key={c.id} className="rounded-[6px] bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">{c.codigoCompleto ?? c.cargo}</span>
                  ))}
                </div>
                {perms.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {perms.map(([k, rot]) => <span key={k} className="rounded-[6px] bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700">{rot}</span>)}
                  </div>
                )}
              </button>
            );
          })}
        </section>

        <section className="panel-3d-sub space-y-3 p-4" style={{ borderRadius: 12 }}>
          <PlacaSecao titulo="Colaboradores" dica={filtro ? `filtrado: ${titulo(filtro)}` : "toda a equipe"} />
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, e-mail ou cargo" className="field-engraved pl-9" data-testid="equipe-busca" />
          </div>
          {lista.length === 0 && <p className="concave-3d p-6 text-center text-sm text-muted-foreground" style={{ borderRadius: 12 }}>Nenhum colaborador encontrado.</p>}
          <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
            {lista.map((c) => (
              <article key={c.id} className="concave-3d space-y-1.5 px-4 py-3" style={{ borderRadius: 12 }} data-testid={`equipe-colaborador-${c.id}`}>
                <div className="flex items-center gap-2">
                  <span aria-hidden className={`paxter-led ${c.statusAtivo ? "paxter-led-breathe paxter-led-green" : "paxter-led-amber"}`} />
                  <h4 className="min-w-0 flex-1 truncate text-[13px] font-black">{c.nomeCompleto}</h4>
                  <span className={`bevel-3d px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-widest ${c.statusAtivo ? "bevel-3d-ok text-emerald-800" : "text-amber-800"}`} style={{ borderRadius: 8 }}>{c.statusAtivo ? "Ativo" : "Inativo"}</span>
                </div>
                <p className="m-0 text-[11px] font-bold uppercase tracking-wider text-primary">{c.cargoNome ? titulo(c.cargoNome) : "Sem cargo"}</p>
                <dl className="m-0 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[11px]">
                  <dt className="font-extrabold uppercase tracking-widest text-muted-foreground">E-mail</dt><dd className="m-0 truncate">{c.emailFuncional ?? "—"}</dd>
                  <dt className="font-extrabold uppercase tracking-widest text-muted-foreground">Telefone</dt><dd className="m-0">{c.telefone ?? "—"}</dd>
                  <dt className="font-extrabold uppercase tracking-widest text-muted-foreground">Desde</dt><dd className="m-0">{dataBR(c.dataAdmissao)}</dd>
                </dl>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/** Janelinha de resumo visual da equipe (fora do cadastro). O detalhe completo fica na aba Equipe. */
export function EquipeResumoJanela({ empresa, onFechar, onAbrirCompleta }: {
  empresa: { id: number; nome: string } | null; onFechar: () => void; onAbrirCompleta: () => void;
}) {
  const { cargos, colaboradores } = useEquipe(empresa?.id ?? 0, empresa !== null);
  const todos = colaboradores.data ?? [];
  const porCargo = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of todos) m.set(c.cargoNome ?? "Sem cargo", (m.get(c.cargoNome ?? "Sem cargo") ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [todos]);
  const maior = Math.max(1, ...porCargo.map(([, n]) => n));
  const carregando = cargos.isLoading || colaboradores.isLoading;

  return (
    <Dialog open={empresa !== null} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-xl gap-4" data-testid="equipe-resumo">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-3">
            <span className="bevel-3d inline-flex h-7 items-center px-3 text-[11px] font-black uppercase tracking-[0.18em] text-primary" style={{ borderRadius: 8 }}>Equipe</span>
            <span className="text-[13px] font-black uppercase tracking-tight">{empresa?.nome}</span>
          </DialogTitle>
        </DialogHeader>
        {carregando ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          : (cargos.isError || colaboradores.isError) ? <p role="alert" className="text-sm text-destructive">Não foi possível carregar a equipe.</p>
          : (
            <>
              <div className="grid grid-cols-3 gap-3">
                <Indicador Icon={Users} valor={todos.length} rotulo="Pessoas" />
                <Indicador Icon={UserCheck} valor={todos.filter((c) => c.statusAtivo).length} rotulo="Ativas" />
                <Indicador Icon={Briefcase} valor={(cargos.data ?? []).length} rotulo="Cargos" />
              </div>
              <div className="panel-3d-sub space-y-2 p-4" style={{ borderRadius: 12 }}>
                <PlacaSecao titulo="Pessoas por função" />
                {porCargo.length === 0 && <p className="m-0 text-center text-sm text-muted-foreground">Nenhum colaborador cadastrado.</p>}
                {porCargo.map(([nome, n]) => (
                  <div key={nome} className="grid grid-cols-[8rem_minmax(0,1fr)_2rem] items-center gap-3 text-[11px]">
                    <span className="truncate font-extrabold uppercase tracking-widest">{titulo(nome)}</span>
                    <span className="concave-3d block h-3" style={{ borderRadius: 6 }}><span className="bevel-3d block h-full" style={{ width: `${(n / maior) * 100}%`, borderRadius: 6, background: "var(--primary, #0d1b33)" }} /></span>
                    <span className="text-right font-black tabular-nums">{n}</span>
                  </div>
                ))}
              </div>
              <Button type="button" className="btn-3d w-full" onClick={onAbrirCompleta} data-testid="equipe-abrir-completa">Abrir equipe completa</Button>
            </>
          )}
      </DialogContent>
    </Dialog>
  );
}
