import { useEffect, useMemo, useState } from "react";
import { ShieldCheck, ShieldAlert, Building2, UserRound, Loader2 } from "lucide-react";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Ecpf = { state: string; validTo: string | null; arquivo: string | null };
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

function Selo({ ok, texto }: { ok: boolean; texto: string }) {
  const Icone = ok ? ShieldCheck : ShieldAlert;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-[0.08em] ${ok ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
      <Icone className="w-4 h-4" /> {texto}
    </span>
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
    <div className="max-w-4xl mx-auto space-y-5">
      <header className="panel-3d p-5">
        <h1 className="text-lg font-bold tracking-tight">Certificados digitais por empresa</h1>
        <p className="text-[12px] text-muted-foreground mt-1">
          Tela somente de leitura. O certificado da empresa (e-CNPJ) é cadastrado no cadastro da empresa; o do profissional (e-CPF) no cadastro do profissional. Aqui só aparece o que já está cadastrado.
        </p>
      </header>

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
        <section key={e.id} className="panel-3d p-5 space-y-3" data-testid={`cert-empresa-${e.id}`}>
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4" />
            <h2 className="text-[14px] font-bold uppercase tracking-[0.06em]">{e.nome}</h2>
            <span className="text-[12px] text-muted-foreground">{e.cnpj || "sem CNPJ"}</span>
          </div>
          <div className="concave-3d px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Certificado da empresa (e-CNPJ)</p>
              <p className="text-[12px]">{e.ecnpj.cadastrado ? `${e.ecnpj.arquivo} · validade ${dataBR(e.ecnpj.validade)}` : "Nenhum arquivo cadastrado no cadastro da empresa."}</p>
            </div>
            <Selo ok={e.ecnpj.cadastrado && e.ecnpj.status !== "ausente"} texto={e.ecnpj.cadastrado ? (e.ecnpj.status || "Cadastrado") : "Não cadastrado"} />
          </div>
          {e.profissionais.length === 0 ? (
            <p className="text-[12px] text-muted-foreground">Nenhum profissional ativo vinculado.</p>
          ) : e.profissionais.map((p) => {
            const est = ESTADO[p.ecpf.state] ?? { texto: p.ecpf.state, ok: false };
            return (
              <div key={p.id} className="concave-3d px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UserRound className="w-4 h-4 text-muted-foreground" />
                  <div>
                    <p className="text-[13px] font-semibold">{p.nome}</p>
                    <p className="text-[12px] text-muted-foreground">e-CPF · validade {dataBR(p.ecpf.validTo)}</p>
                  </div>
                </div>
                <Selo ok={est.ok} texto={est.texto} />
              </div>
            );
          })}
        </section>
      ))}
      {empresas && visiveis.length === 0 && <div className="concave-3d p-3 text-[13px]">Nenhuma empresa nesta categoria.</div>}
    </div>
  );
}
