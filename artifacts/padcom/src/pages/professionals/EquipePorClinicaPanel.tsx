// Painel do dono da plataforma: colaboradores por clínica, SOMENTE LEITURA.
// O seletor só escolhe o que mostrar; quem confirma o acesso é o servidor (rota exclusiva do dono da plataforma).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Search, Users } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getCollabToken } from "@/lib/collab-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const TODAS = "todas";

type Clinica = { id: number; nome: string; status: string; ativa: boolean; total: number; ativos: number };
type Membro = {
  id: number; nome: string; funcao: string | null; clinica: { id: number; nome: string };
  status: "ativo" | "inativo"; vinculos: Array<"origem" | "adicional" | "local">;
};
type Resposta = { clinicas: Clinica[]; totalGlobalPessoas: number; equipe: Membro[] | null };

const ROTULO_VINCULO: Record<string, string> = { origem: "Clínica de origem", adicional: "Vínculo adicional", local: "Local de atendimento" };
const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();

export default function EquipePorClinicaPanel() {
  const [selecionada, setSelecionada] = useState<string>(TODAS);
  const [busca, setBusca] = useState("");
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const carregar = useCallback(async (clinica: string) => {
    setCarregando(true);
    try {
      const t = getCollabToken();
      const qs = clinica === TODAS ? "" : `?clinicaId=${encodeURIComponent(clinica)}`;
      const r = await fetch(`${BASE}/api/professionals/equipe-por-clinica${qs}`, {
        headers: t ? { Authorization: `Bearer ${t}` } : {},
        cache: "no-store",
      });
      if (!r.ok) {
        const corpo = await r.json().catch(() => null) as { error?: string } | null;
        throw new Error(corpo?.error ?? "Não foi possível carregar a equipe por clínica.");
      }
      setDados(await r.json() as Resposta);
      setErro(null);
    } catch (falha) {
      setDados(null);
      setErro(falha instanceof Error ? falha.message : "Não foi possível carregar a equipe por clínica.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => { void carregar(selecionada); }, [selecionada, carregar]);

  const clinicasFiltradas = useMemo(() => {
    const termo = semAcento(busca.trim());
    return (dados?.clinicas ?? []).filter((c) => !termo || semAcento(c.nome).includes(termo));
  }, [dados, busca]);

  const aberta = selecionada === TODAS ? null : dados?.clinicas.find((c) => String(c.id) === selecionada) ?? null;

  return (
    <section className="panel-3d-sub relative space-y-4 p-5 pt-6" data-testid="painel-equipe-por-clinica" aria-label="Colaboradores por clínica">
      <div className="bevel-3d absolute -top-3 left-4 inline-flex items-center gap-2 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-widest">
        <Building2 className="h-3 w-3 text-primary" /> Colaboradores por clínica
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="w-full sm:w-72">
          <Select value={selecionada} onValueChange={setSelecionada}>
            <SelectTrigger className="field-engraved" aria-label="Escolher clínica" data-testid="seletor-clinica">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={TODAS}>Todas as clínicas</SelectItem>
              {(dados?.clinicas ?? []).map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>{c.nome}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="relative w-full sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="field-engraved pl-9"
            placeholder="Buscar clínica pelo nome"
            aria-label="Buscar clínica"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            data-testid="busca-clinica"
          />
        </div>
        {dados && (
          <div className="concave-3d shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-widest" data-testid="total-global-pessoas">
            <Users className="mr-1 inline h-3 w-3" /> {dados.totalGlobalPessoas} pessoa{dados.totalGlobalPessoas === 1 ? "" : "s"} no total
          </div>
        )}
      </div>

      {carregando && !dados && <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Carregando...</p>}
      {erro && (
        <div className="concave-3d flex items-center justify-between gap-3 px-3 py-3" role="alert">
          <p className="text-[11px] font-bold text-red-600">{erro}</p>
          <button type="button" className="btn-3d px-3 py-1.5 text-[10px] font-black uppercase" onClick={() => void carregar(selecionada)}>
            Tentar novamente
          </button>
        </div>
      )}

      {dados && (
        <div className="space-y-2">
          {clinicasFiltradas.length === 0 && (
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Nenhuma clínica encontrada.</p>
          )}
          {clinicasFiltradas.map((c) => {
            const ehAberta = aberta?.id === c.id;
            return (
              <div key={c.id} className={ehAberta ? "bevel-3d" : "concave-3d"} data-testid={`clinica-${c.id}`}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left"
                  onClick={() => setSelecionada(ehAberta ? TODAS : String(c.id))}
                  aria-expanded={ehAberta}
                >
                  <Building2 className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1 truncate text-[11px] font-black uppercase tracking-wide">{c.nome}</span>
                  <span className="shrink-0 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{c.status}</span>
                  <span className="concave-3d shrink-0 px-2 py-0.5 text-[10px] font-black tabular-nums" data-testid={`contagem-${c.id}`}>
                    {c.total} {c.total === 1 ? "pessoa" : "pessoas"}
                  </span>
                </button>
                {ehAberta && (
                  <div className="space-y-1.5 px-3 pb-3">
                    {carregando && dados.equipe === null && <p className="text-[10px] text-muted-foreground">Carregando equipe...</p>}
                    {dados.equipe?.length === 0 && (
                      <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground" data-testid="equipe-vazia">
                        Nenhum profissional vinculado a esta clínica.
                      </p>
                    )}
                    {dados.equipe?.map((m) => (
                      <div key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-2 py-1.5" data-testid={`membro-${m.id}`}>
                        <span className="min-w-[10rem] flex-1 text-[11px] font-black uppercase">{m.nome}</span>
                        <span className="w-40 text-[10px] font-semibold text-muted-foreground">{m.funcao ?? "Função não informada"}</span>
                        <span className="w-40 truncate text-[10px] font-semibold text-muted-foreground">{m.clinica.nome}</span>
                        <span className="w-16 text-[9px] font-black uppercase tracking-widest">{m.status === "ativo" ? "Ativo" : "Inativo"}</span>
                        <span className="text-[9px] font-semibold text-muted-foreground">{m.vinculos.map((v) => ROTULO_VINCULO[v]).join(" · ")}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
