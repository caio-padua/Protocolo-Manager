import { useCallback, useEffect, useState } from "react";
import { Briefcase, ChevronDown, ChevronUp, Plus } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Switch } from "@/components/ui/switch";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type CargoLinha = { id: number; cargo: string; transversal: boolean; ativa: boolean | null };

/** Chave de dois lados: os dois textos ficam sempre visíveis, só o destaque muda (lei do lugar fixo). */
function ChaveTipo({ transversal, onChange, disabled, rotulo }: { transversal: boolean; onChange: (v: boolean) => void; disabled?: boolean; rotulo: string }) {
  return (
    <div className="flex w-[17rem] shrink-0 items-center gap-2 text-[10px] font-bold uppercase tracking-wide" role="group" aria-label={rotulo}>
      <span className={transversal ? "text-[#647c97]" : "text-[#16294a]"}>Específico</span>
      <Switch checked={transversal} onCheckedChange={onChange} disabled={disabled} aria-label={rotulo} />
      <span className={transversal ? "text-[#16294a]" : "text-[#647c97]"}>Transversal</span>
    </div>
  );
}

/**
 * Faixa "Cargos e funções" da Governança. Mostra só os cargos da empresa escolhida na faixa A.
 * Cria cargo, edita nome e escolhe Transversal (vale para todas as categorias) ou Específico.
 * Não mexe na matriz de telas nem nos colaboradores.
 */
export function FaixaCargos({ empresaId, empresaNome, podeEditar }: { empresaId: number | null; empresaNome: string | null; podeEditar: boolean }) {
  const [aberta, setAberta] = useState(true);
  const [cargos, setCargos] = useState<CargoLinha[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [novoNome, setNovoNome] = useState("");
  const [novoTransversal, setNovoTransversal] = useState(false);
  const [edicao, setEdicao] = useState<Record<number, string>>({});
  const [ocupado, setOcupado] = useState(false);

  const carregar = useCallback(async (id: number, sinal?: AbortSignal) => {
    setCarregando(true);
    setErro(null);
    try {
      const res = await fetch(`${BASE}/api/empresas/${id}/cargos`, { headers: collabAuthHeaders(), cache: "no-store", signal: sinal });
      if (!res.ok) throw new Error(`O servidor recusou a consulta de cargos (${res.status}).`);
      const dados = (await res.json()) as CargoLinha[];
      if (!Array.isArray(dados)) throw new Error("A resposta de cargos veio em formato inválido.");
      if (!sinal?.aborted) { setCargos(dados); setEdicao({}); }
    } catch (e) {
      if (sinal?.aborted) return;
      setCargos([]);
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os cargos.");
    } finally {
      if (!sinal?.aborted) setCarregando(false);
    }
  }, []);

  useEffect(() => {
    setAviso(null);
    setNovoNome("");
    setNovoTransversal(false);
    if (empresaId === null) { setCargos([]); setErro(null); return; }
    const c = new AbortController();
    void carregar(empresaId, c.signal);
    return () => c.abort();
  }, [empresaId, carregar]);

  async function enviar(metodo: "POST" | "PUT", url: string, corpo: Record<string, unknown>, ok: string) {
    if (empresaId === null || ocupado) return false;
    setOcupado(true);
    setAviso(null);
    try {
      const res = await fetch(url, { method: metodo, headers: collabAuthHeaders({ "Content-Type": "application/json" }), body: JSON.stringify(corpo) });
      if (!res.ok) {
        const msg = (await res.json().catch(() => null)) as { error?: string } | null;
        setAviso(msg?.error ?? `O servidor recusou a alteração (${res.status}).`);
        return false;
      }
      setAviso(ok);
      await carregar(empresaId);
      return true;
    } catch {
      setAviso("Sem conexão com o servidor. Nada foi alterado.");
      return false;
    } finally {
      setOcupado(false);
    }
  }

  async function criar() {
    const nome = novoNome.trim();
    if (!nome || empresaId === null) return;
    const feito = await enviar("POST", `${BASE}/api/empresas/${empresaId}/cargos`, { cargo: nome, transversal: novoTransversal }, "Cargo criado.");
    if (feito) { setNovoNome(""); setNovoTransversal(false); }
  }

  const desabilitado = !podeEditar || ocupado;

  return (
    <section className="panel-3d px-5 py-3" aria-label="Cargos e funções" data-testid="faixa-cargos">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Briefcase className="h-4 w-4 shrink-0 text-[#c2a05a]" />
          <span className="text-[11px] font-black uppercase tracking-[0.14em] text-[#16294a]">Cargos e funções</span>
          <span className="concave-3d truncate px-2 py-1 text-[11px] font-semibold text-[#16294a]" data-testid="faixa-cargos-empresa">
            {empresaNome ?? "Escolha uma empresa na faixa acima"}
          </span>
        </div>
        <button type="button" onClick={() => setAberta((v) => !v)} aria-expanded={aberta}
          aria-label={aberta ? "Minimizar faixa de cargos" : "Maximizar faixa de cargos"} data-testid="faixa-cargos-alternar"
          className="btn-3d-soft inline-flex min-h-8 w-10 items-center justify-center">
          {aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {aberta && (
        <div className="mt-3 space-y-2">
          {empresaId === null && (
            <p className="concave-3d px-3 py-3 text-[11px] text-[#647c97]">Escolha uma empresa na faixa "Empresa a configurar" para ver e criar os cargos dela.</p>
          )}
          {empresaId !== null && (
            <>
              <div className="concave-3d flex flex-wrap items-center gap-3 px-3 py-2">
                <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome do novo cargo" aria-label="Nome do novo cargo"
                  data-testid="faixa-cargos-novo-nome" disabled={desabilitado} maxLength={80}
                  onKeyDown={(e) => { if (e.key === "Enter") void criar(); }}
                  className="field-engraved h-9 min-w-[12rem] flex-1 px-3 text-[12px] text-[#16294a] focus:outline-none" />
                <ChaveTipo transversal={novoTransversal} onChange={setNovoTransversal} disabled={desabilitado} rotulo="Tipo do novo cargo" />
                <button type="button" onClick={() => void criar()} disabled={desabilitado || !novoNome.trim()} data-testid="faixa-cargos-criar"
                  className="btn-3d inline-flex min-h-9 items-center gap-1.5 px-4 text-[11px] font-bold uppercase tracking-wide disabled:opacity-50">
                  <Plus className="h-4 w-4" /> Criar cargo
                </button>
              </div>
              {aviso && <p role="status" className="px-1 text-[11px] font-semibold text-[#16294a]" data-testid="faixa-cargos-aviso">{aviso}</p>}
              {!podeEditar && <p className="px-1 text-[11px] text-[#647c97]">Somente leitura: apenas o CEO cria e edita cargos.</p>}
              {carregando && <p role="status" className="px-1 text-[11px] text-[#647c97]">Carregando cargos…</p>}
              {erro && (
                <div role="alert" className="paxter-alert paxter-alert-amber flex items-center justify-between gap-2 p-3 text-[11px]">
                  <span>{erro}</span>
                  <button type="button" className="btn-3d-soft min-h-8 px-3 text-[11px] font-bold uppercase" onClick={() => void carregar(empresaId)}>Tentar novamente</button>
                </div>
              )}
              {!carregando && !erro && cargos.length === 0 && <p className="px-1 text-[11px] text-[#647c97]">Esta empresa ainda não tem cargos.</p>}
              <div className="max-h-80 space-y-1 overflow-y-auto">
                {cargos.map((c) => {
                  const texto = edicao[c.id] ?? c.cargo;
                  const mudou = texto.trim() !== c.cargo && texto.trim() !== "";
                  return (
                    <div key={c.id} className="flex flex-wrap items-center gap-3 px-1 py-1" data-testid={`faixa-cargos-linha-${c.id}`}>
                      <input value={texto} onChange={(e) => setEdicao((a) => ({ ...a, [c.id]: e.target.value }))} aria-label={`Nome do cargo ${c.cargo}`}
                        disabled={desabilitado} maxLength={80}
                        className="field-engraved h-9 min-w-[12rem] flex-1 px-3 text-[12px] font-semibold text-[#16294a] focus:outline-none" />
                      <ChaveTipo transversal={c.transversal} disabled={desabilitado} rotulo={`Tipo do cargo ${c.cargo}`}
                        onChange={(v) => void enviar("PUT", `${BASE}/api/empresas/${empresaId}/cargos/${c.id}`, { transversal: v }, "Tipo do cargo alterado.")} />
                      <button type="button" disabled={desabilitado || !mudou} data-testid={`faixa-cargos-salvar-${c.id}`}
                        onClick={() => void enviar("PUT", `${BASE}/api/empresas/${empresaId}/cargos/${c.id}`, { cargo: texto.trim() }, "Nome do cargo salvo.")}
                        className="btn-3d-soft min-h-9 w-32 px-3 text-[11px] font-bold uppercase tracking-wide disabled:opacity-40">
                        Salvar nome
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
