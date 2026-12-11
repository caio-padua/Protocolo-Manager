import { useEffect, useState } from "react";
import { Building2, ChevronDown, ChevronUp, Search } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import type { ClinicaVisao } from "@/lib/visoes-plataforma";
import { VitrineVisoes } from "@/components/layout/VitrineVisoes";

/**
 * Faixa "Empresa a configurar" da Governança. Usa a mesma árvore categoria > especialidade > empresa
 * do seletor de transmutação. Só ESCOLHE a empresa: não grava nada e não altera a operação.
 */
export function FaixaEmpresa({
  empresaId,
  onEscolher,
}: {
  empresaId: number | null;
  onEscolher: (empresa: ClinicaVisao | null) => void;
}) {
  const [aberta, setAberta] = useState(true);
  const [busca, setBusca] = useState("");
  const [clinicas, setClinicas] = useState<ClinicaVisao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [tentativas, setTentativas] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setCarregando(true);
    setErro(null);
    fetch("/api/ceo/visoes/clinicas", { headers: collabAuthHeaders(), cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`O servidor recusou a consulta de empresas (${res.status}).`);
        const data = (await res.json()) as { clinicas?: ClinicaVisao[] };
        if (!Array.isArray(data.clinicas)) throw new Error("A resposta de empresas veio em formato inválido.");
        if (!controller.signal.aborted) setClinicas(data.clinicas);
      })
      .catch((e: unknown) => {
        if (controller.signal.aborted) return;
        setClinicas([]);
        setErro(e instanceof Error ? e.message : "Não foi possível carregar as empresas.");
      })
      .finally(() => { if (!controller.signal.aborted) setCarregando(false); });
    return () => controller.abort();
  }, [tentativas]);

  const escolhida = clinicas.find((c) => c.id === empresaId) ?? null;

  return (
    <section className="panel-3d px-5 py-3" aria-label="Empresa a configurar" data-testid="faixa-empresa">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Building2 className="h-4 w-4 shrink-0 text-[#c2a05a]" />
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#16294a]">Empresa a configurar</span>
          <span className="concave-3d truncate px-2 py-1 text-[11px] font-semibold text-[#16294a]" data-testid="faixa-empresa-escolhida">
            {escolhida ? escolhida.nome : "Nenhuma escolhida (vale a configuração geral atual)"}
          </span>
          {escolhida && (
            <button type="button" className="btn-3d-soft min-h-8 px-2 text-[10px] font-bold uppercase" onClick={() => onEscolher(null)}>
              Limpar
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setAberta((v) => !v)}
          aria-expanded={aberta}
          aria-label={aberta ? "Minimizar faixa de empresa" : "Maximizar faixa de empresa"}
          data-testid="faixa-empresa-alternar"
          className="btn-3d-soft inline-flex min-h-8 w-10 items-center justify-center"
        >
          {aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {aberta && (
        <div className="mt-3 space-y-2">
          <div className="concave-3d flex h-9 items-center gap-2 px-3">
            <Search className="h-4 w-4 text-[#647c97]" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar empresa, categoria ou especialidade"
              aria-label="Buscar empresa"
              data-testid="faixa-empresa-busca"
              className="min-w-0 flex-1 bg-transparent text-[12px] text-[#16294a] focus:outline-none"
            />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-[5px] bg-sidebar px-1.5 py-1.5">
            {carregando && <p role="status" className="px-3 py-2 text-[11px] text-sidebar-foreground/60">Carregando empresas autorizadas…</p>}
            {erro && (
              <div role="alert" className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] text-sidebar-foreground/80">
                <span>{erro}</span>
                <button type="button" className="btn-3d min-h-8 px-3 text-xs" onClick={() => setTentativas((n) => n + 1)}>Tentar novamente</button>
              </div>
            )}
            {!carregando && !erro && (
              <VitrineVisoes
                clinicas={clinicas}
                busca={busca}
                clinicaFocoId={empresaId}
                onClinica={(id) => onEscolher(clinicas.find((c) => c.id === id) ?? null)}
                onConfirmar={() => setAberta(false)}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}
