import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, Building2, UserRound, Loader2, BadgeCheck } from "lucide-react";
import { ConsoleShell, IntegrationCard } from "@/pages/comunicacao/_shared";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Ecpf = { state: string; validTo: string | null; arquivo: string | null; cpf: string | null; senha: boolean };
type Prof = { id: number; nome: string; tipo: string; ecpf: Ecpf };
type Emp = {
  id: number; nome: string; cnpj: string | null; areaAtuacao: string | null;
  ecnpj: { cadastrado: boolean; arquivo: string | null; validade: string | null; status: string | null };
  profissionais: Prof[];
};

const AREAS: Array<{ valor: string; rotulo: string }> = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "medicina", rotulo: "Medicina" },
  { valor: "odontologia", rotulo: "Odontologia" },
  { valor: "fisioterapia", rotulo: "Fisioterapia" },
  { valor: "nutricao", rotulo: "Nutrição" },
  { valor: "psicologia", rotulo: "Psicologia" },
  { valor: "enfermagem", rotulo: "Enfermagem" },
  { valor: "outra", rotulo: "Outra" },
  { valor: "sem", rotulo: "Sem área definida" },
];

const ESTADO: Record<string, { texto: string; ok: boolean }> = {
  valid: { texto: "Válido", ok: true },
  expired: { texto: "Vencido", ok: false },
  not_yet_valid: { texto: "Ainda não vigente", ok: false },
  missing: { texto: "Não cadastrado", ok: false },
  invalid: { texto: "Arquivo ou senha não conferem", ok: false },
  owner_mismatch: { texto: "Titular divergente", ok: false },
  unavailable: { texto: "Validação indisponível", ok: false },
};

function dataBR(v: string | null): string {
  if (!v) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

function Dado({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div className="concave-3d px-3 py-2">
      <div className="text-[10px] uppercase tracking-[0.1em] text-muted-foreground">{rotulo}</div>
      <div className={`mt-1 truncate text-sm ${forte ? "font-semibold" : "font-medium"}`} title={valor}>{valor}</div>
    </div>
  );
}

export default function CertificadosEspelho() {
  const [empresas, setEmpresas] = useState<Emp[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [area, setArea] = useState("todas");

  useEffect(() => {
    const token = getCollabToken();
    fetch(`${BASE}/api/settings/certificates-overview`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then(async (r) => {
        const b = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(b.error || "Não foi possível carregar os certificados.");
        setEmpresas(b.empresas as Emp[]);
      })
      .catch((e) => setErro(e instanceof Error ? e.message : String(e)));
  }, []);

  const contagem = useMemo(() => {
    const c: Record<string, number> = { todas: empresas?.length ?? 0 };
    for (const e of empresas ?? []) { const k = e.areaAtuacao || "sem"; c[k] = (c[k] ?? 0) + 1; }
    return c;
  }, [empresas]);

  const visiveis = (empresas ?? []).filter((e) => area === "todas" || (e.areaAtuacao || "sem") === area);

  return (
    <ConsoleShell
      icon={ShieldCheck}
      title="Certificados Digitais por Empresa"
      subtitle="Somente leitura. O e-CNPJ é cadastrado no cadastro da empresa e o e-CPF no cadastro do profissional; aqui aparece o que já está cadastrado, no mesmo cartão da tela Certificados Digitais."
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Área de atuação">
        {AREAS.filter((a) => a.valor === "todas" || (contagem[a.valor] ?? 0) > 0).map((a) => (
          <button
            key={a.valor}
            type="button"
            aria-pressed={area === a.valor}
            onClick={() => setArea(a.valor)}
            className={`rounded-[8px] px-3 py-2 text-[12px] font-semibold uppercase tracking-[0.08em] transition-all ${area === a.valor ? "panel-3d panel-3d-active ring-2 ring-[#c2a05a]/70" : "bevel-3d"}`}
          >
            {a.rotulo} ({contagem[a.valor] ?? 0})
          </button>
        ))}
      </div>

      {erro && <div className="concave-3d p-3 text-[13px] text-destructive">{erro}</div>}
      {!empresas && !erro && <div className="flex items-center gap-2 text-[13px]"><Loader2 className="w-4 h-4 animate-spin" /> Carregando...</div>}

      {visiveis.map((e) => (
        <section key={e.id} className="space-y-3" data-testid={`cert-empresa-${e.id}`}>
          <div className="flex items-center gap-2 pt-2">
            <Building2 className="w-4 h-4" />
            <h2 className="text-[14px] font-bold uppercase tracking-[0.06em]">{e.nome}</h2>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <IntegrationCard icon={Building2} name="Certificado da empresa (e-CNPJ)" accent="text-emerald-600" on={e.ecnpj.cadastrado} labelOn="Configurado" labelOff="Ausente">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Dado rotulo="Situação" valor={e.ecnpj.cadastrado ? "Configurado" : "Ausente"} forte />
                <Dado rotulo="Arquivo" valor={e.ecnpj.arquivo || "—"} />
                <Dado rotulo="CNPJ da empresa" valor={e.cnpj || "—"} />
              </div>
              <Dado rotulo="Validade" valor={dataBR(e.ecnpj.validade)} />
            </IntegrationCard>
            {e.profissionais.map((p) => {
              const est = ESTADO[p.ecpf.state] ?? { texto: p.ecpf.state, ok: false };
              const guardado = Boolean(p.ecpf.arquivo);
              return (
                <IntegrationCard key={p.id} icon={UserRound} name={`Certificado A1 — ${p.nome}`} accent="text-emerald-600" on={est.ok} labelOn="Configurado" labelOff={guardado ? est.texto : "Ausente"}>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Dado rotulo="Situação" valor={guardado ? "Configurado" : "Ausente"} forte />
                    <Dado rotulo="Arquivo" valor={p.ecpf.arquivo || "—"} />
                    <Dado rotulo="CPF do titular" valor={p.ecpf.cpf || "—"} />
                  </div>
                  <Dado rotulo="Validade" valor={`${est.texto} · ${dataBR(p.ecpf.validTo)}`} />
                  {guardado && (
                    <div className="inline-flex items-center gap-2 text-[13px] text-emerald-600 dark:text-emerald-400">
                      <BadgeCheck className="h-4 w-4" /> Senha {p.ecpf.senha ? "armazenada com segurança" : "não informada"}.
                    </div>
                  )}
                </IntegrationCard>
              );
            })}
          </div>
          {e.profissionais.length === 0 && <p className="text-[12px] text-muted-foreground">Nenhum profissional ativo vinculado.</p>}
        </section>
      ))}
      {empresas && visiveis.length === 0 && <div className="concave-3d p-3 text-[13px]">Nenhuma empresa nesta categoria.</div>}
    </ConsoleShell>
  );
}
