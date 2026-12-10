import { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck, Building2, UserRound, Loader2, BadgeCheck, KeyRound, ChevronDown, ChevronRight, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConsoleShell } from "@/pages/comunicacao/_shared";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Ecpf = { state: string; validTo: string | null; arquivo: string | null; cpf: string | null; senha: boolean };
type Prof = { id: number; nome: string; cpf: string | null; tipo: string; ecpf: Ecpf };
type Glob = { existe: boolean; titular: string | null; cpf: string | null; validTo: string | null; estado: string };
type Emp = {
  id: number; nome: string; cnpj: string | null; categorias: Array<{ slug: string; nome: string }>;
  ecnpj: { cadastrado: boolean; arquivo: string | null; validade: string | null; status: string | null };
  profissionais: Prof[];
};

const ESTADO: Record<string, { texto: string; ok: boolean }> = {
  valid: { texto: "Válido", ok: true },
  expired: { texto: "Vencido", ok: false },
  not_yet_valid: { texto: "Ainda não vigente", ok: false },
  missing: { texto: "Não cadastrado", ok: false },
  invalid: { texto: "Arquivo ou senha não conferem", ok: false },
  owner_mismatch: { texto: "Titular divergente", ok: false },
  unavailable: { texto: "Validação indisponível", ok: false },
};

function cpfBR(v: string | null): string {
  const d = (v ?? "").replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : v || "—";
}

function dataBR(v: string | null): string {
  if (!v) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

const QUINA = { borderRadius: 12 } as const;

// Um "andar" de ponta a ponta: rótulo em Saliente (bevel) em cima, valor em Côncavo (insert) embaixo, nome inteiro, sem cortar.
function Andar({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="space-y-1">
      <div className="bevel-3d inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]" style={{ borderRadius: 8 }}>{rotulo}</div>
      <div className={`concave-3d w-full break-words px-3 py-2 text-sm ${forte ? "font-semibold" : "font-medium"}`} style={QUINA}>{valor}</div>
    </div>
  );
}

function Selo({ ativo, texto }: { ativo: boolean; texto: string }) {
  return (
    <span
      className={`bevel-3d shrink-0 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] ${ativo ? "bevel-3d-ok text-emerald-800" : "text-amber-800"}`}
      style={{ borderRadius: 8 }}
    >
      {texto}
    </span>
  );
}

function Vela({ ativo }: { ativo: boolean }) {
  return <span aria-hidden className={`paxter-led paxter-led-breathe shrink-0 ${ativo ? "paxter-led-green" : "paxter-led-amber"}`} />;
}

// Cartão de um certificado: LED vela à esquerda do título, selo Ativo/Inativo à direita, andares de ponta a ponta.
function Cartao({ icone: Icone, titulo, ativo, selo, children }: { icone: typeof Building2; titulo: string; ativo: boolean; selo: string; children: React.ReactNode }) {
  return (
    <div className="panel-3d-sub space-y-3 p-4" style={QUINA}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Vela ativo={ativo} />
          <div className="bevel-3d flex h-8 w-8 shrink-0 items-center justify-center text-emerald-700" style={{ borderRadius: 8 }}><Icone className="h-4 w-4" /></div>
          <h4 className="break-words text-[13px] font-bold uppercase tracking-[0.06em]">{titulo}</h4>
        </div>
        <Selo ativo={ativo} texto={selo} />
      </div>
      {children}
    </div>
  );
}

const FILTROS = [
  { v: "todas", r: "Todas" },
  { v: "ativas", r: "Com certificado ativo" },
  { v: "inativas", r: "Sem certificado ativo" },
];

export default function CertificadosEspelho() {
  const [empresas, setEmpresas] = useState<Emp[] | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [area, setArea] = useState("todas");
  const [filtro, setFiltro] = useState("todas");
  const [glob, setGlob] = useState<Glob | null>(null);
  const [abertas, setAbertas] = useState<Set<number>>(new Set());

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const token = getCollabToken();
      const r = await fetch(`${BASE}/api/settings/certificates-overview`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || "Não foi possível carregar os certificados.");
      setEmpresas(b.empresas as Emp[]);
      setGlob(b.global as Glob);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todas: empresas?.length ?? 0 };
    for (const e of empresas ?? []) for (const k of e.categorias.length ? e.categorias.map((x) => x.slug) : ["sem"]) c[k] = (c[k] ?? 0) + 1;
    return c;
  }, [empresas]);

  const opcoesCategoria = useMemo(() => {
    const nomes = new Map<string, string>();
    for (const e of empresas ?? []) for (const k of e.categorias) nomes.set(k.slug, k.nome);
    const lista = [{ valor: "todas", rotulo: "Todas" }, ...[...nomes].map(([valor, rotulo]) => ({ valor, rotulo })).sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"))];
    if ((empresas ?? []).some((e) => e.categorias.length === 0)) lista.push({ valor: "sem", rotulo: "Sem categoria" });
    return lista;
  }, [empresas]);

  const ativo = (p: Prof) => p.ecpf.state === "valid";
  const nAtivos = (e: Emp) => (e.ecnpj.cadastrado ? 1 : 0) + e.profissionais.filter(ativo).length;
  // Quem tem mais certificados ativos fica em cima; dentro da empresa, profissionais ativos em cima.
  const visiveis = (empresas ?? [])
    .filter((e) => area === "todas" || (e.categorias.length ? e.categorias.some((x) => x.slug === area) : area === "sem"))
    .filter((e) => filtro === "todas" || (filtro === "ativas" ? nAtivos(e) > 0 : nAtivos(e) === 0))
    .map((e) => ({ ...e, profissionais: [...e.profissionais].sort((a, b) => Number(ativo(b)) - Number(ativo(a)) || a.nome.localeCompare(b.nome, "pt-BR")) }))
    .sort((a, b) => nAtivos(b) - nAtivos(a) || a.nome.localeCompare(b.nome, "pt-BR"));

  const alternar = (id: number) => setAbertas((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const botao = (on: boolean) => `px-3 py-2 text-[12px] font-semibold uppercase tracking-[0.08em] transition-all ${on ? "panel-3d panel-3d-active ring-2 ring-[#c2a05a]/70" : "bevel-3d"}`;

  const cartaoProf = (p: Prof) => {
    const est = ESTADO[p.ecpf.state] ?? { texto: p.ecpf.state, ok: false };
    const guardado = Boolean(p.ecpf.arquivo);
    return (
      <Cartao key={p.id} icone={UserRound} titulo="e-CPF do profissional" ativo={est.ok} selo={est.ok ? "Ativo" : "Inativo"}>
        <Andar rotulo="Nome do profissional" valor={p.nome} forte />
        <Andar rotulo="Arquivo do certificado" valor={p.ecpf.arquivo || "Nenhum arquivo cadastrado"} />
        <Andar rotulo="CPF" valor={cpfBR(p.ecpf.cpf || p.cpf)} />
        <Andar rotulo="Validade" valor={`${est.texto} · ${dataBR(p.ecpf.validTo)}`} />
        {guardado && (
          <div className="inline-flex items-center gap-2 text-[13px] text-emerald-700">
            <BadgeCheck className="h-4 w-4" /> Senha {p.ecpf.senha ? "armazenada com segurança" : "não informada"}.
          </div>
        )}
      </Cartao>
    );
  };

  return (
    <ConsoleShell
      icon={ShieldCheck}
      title="Certificados Digitais por Empresa"
      subtitle="Somente leitura. O e-CNPJ é cadastrado no cadastro da empresa e o e-CPF no cadastro do profissional. Cada faixa é uma empresa: clique para abrir ou fechar."
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Categoria da empresa">
        {opcoesCategoria.map((a) => (
          <button key={a.valor} type="button" aria-pressed={area === a.valor} onClick={() => setArea(a.valor)} className={botao(area === a.valor)} style={{ borderRadius: 10 }}>
            {a.rotulo} ({contagem[a.valor] ?? 0})
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Situação do certificado">
        {FILTROS.map((f) => (
          <button key={f.v} type="button" aria-pressed={filtro === f.v} onClick={() => setFiltro(f.v)} className={botao(filtro === f.v)} style={{ borderRadius: 10 }}>{f.r}</button>
        ))}
        <span className="mx-1 h-6 w-px bg-border" aria-hidden />
        <button type="button" className={botao(false)} style={{ borderRadius: 10 }} onClick={() => setAbertas(new Set(visiveis.map((e) => e.id)))}>Abrir todas</button>
        <button type="button" className={botao(false)} style={{ borderRadius: 10 }} onClick={() => setAbertas(new Set())}>Fechar todas</button>
      </div>

      {erro && (
        <div className="panel-3d p-6 flex items-start gap-3 text-red-600" style={QUINA} role="alert">
          <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{erro}</p>
            <Button variant="outline" size="sm" className="mt-3 gap-2" onClick={() => void carregar()}>
              <RefreshCw className="w-4 h-4" /> Tentar novamente
            </Button>
          </div>
        </div>
      )}
      {carregando && !erro && <div className="flex items-center gap-2 text-[13px]"><Loader2 className="w-4 h-4 animate-spin" /> Carregando...</div>}

      {visiveis.map((e) => {
        const aberta = abertas.has(e.id);
        const total = nAtivos(e);
        const ativos = e.profissionais.filter(ativo);
        const inativos = e.profissionais.filter((p) => !ativo(p));
        return (
          <section key={e.id} className="panel-3d overflow-hidden" style={QUINA} data-testid={`cert-empresa-${e.id}`}>
            <button
              type="button"
              aria-expanded={aberta}
              onClick={() => alternar(e.id)}
              className="flex w-full items-center gap-3 px-4 py-3 text-left"
            >
              <Vela ativo={total > 0} />
              {aberta ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="break-words text-[14px] font-bold uppercase tracking-[0.06em]">{e.nome}</div>
                <div className="text-[12px] text-muted-foreground">
                  {e.cnpj || "sem CNPJ"} · {total === 0 ? "nenhum certificado ativo" : total === 1 ? "1 certificado ativo" : `${total} certificados ativos`}
                </div>
              </div>
              <Selo ativo={total > 0} texto={total > 0 ? "Ativo" : "Inativo"} />
            </button>

            {aberta && (
              <div className="space-y-5 px-4 pb-4">
                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Pessoa jurídica (certificado da empresa)</h3>
                  <Cartao icone={Building2} titulo="e-CNPJ da empresa" ativo={e.ecnpj.cadastrado} selo={e.ecnpj.cadastrado ? "Ativo" : "Inativo"}>
                    <Andar rotulo="Nome da empresa" valor={e.nome} forte />
                    <Andar rotulo="Arquivo do certificado" valor={e.ecnpj.arquivo || "Nenhum arquivo cadastrado"} />
                    <Andar rotulo="CNPJ" valor={e.cnpj || "—"} />
                    <Andar rotulo="Validade" valor={dataBR(e.ecnpj.validade)} />
                  </Cartao>
                  {glob && (
                    <Cartao icone={KeyRound} titulo="Certificado global do servidor (histórico, sem uso para assinar)" ativo={false} selo="Inativo">
                      <Andar rotulo="Titular" valor={glob.titular ? `${glob.titular}${glob.cpf ? ` · CPF ${glob.cpf}` : ""}` : "—"} forte />
                      <Andar rotulo="Validade" valor={`${glob.estado === "valid" ? "Válido" : glob.estado === "expired" ? "Vencido" : "—"} · ${dataBR(glob.validTo)}`} />
                      <p className="text-[12px] text-muted-foreground">
                        Arquivo antigo de pessoa física, um só para todas as empresas, mantido apenas como histórico. Esta empresa {e.ecnpj.cadastrado ? "já tem" : "ainda não tem"} o próprio e-CNPJ.
                      </p>
                    </Cartao>
                  )}
                </div>

                <div className="space-y-2">
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">Pessoa física (certificado dos profissionais)</h3>
                  {ativos.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-700">Ativos ({ativos.length})</p>
                      <div className="space-y-3">{ativos.map(cartaoProf)}</div>
                    </>
                  )}
                  {inativos.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-700">Sem certificado ativo ({inativos.length})</p>
                      <div className="space-y-3">{inativos.map(cartaoProf)}</div>
                    </>
                  )}
                  {e.profissionais.length === 0 && <p className="text-[12px] text-muted-foreground">Nenhum profissional ativo vinculado.</p>}
                </div>
              </div>
            )}
          </section>
        );
      })}
      {empresas && visiveis.length === 0 && <div className="concave-3d p-3 text-[13px]" style={QUINA}>Nenhuma empresa nesta seleção.</div>}
    </ConsoleShell>
  );
}
