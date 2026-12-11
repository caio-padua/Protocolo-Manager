import { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, Lock, ShieldCheck } from "lucide-react";
import { GRUPOS, PAPEIS, estadoCelula, type Matriz, type Reducoes } from "@workspace/governanca";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Valor } from "@/components/numeral/Numeral";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

type Linha = { papelId: string; vagas: number; usadas: number; livres: number; excedente: number; precoCentavos: number; subtotalCentavos: number };
type Payload = {
  empresaId: number;
  visao: "ceo" | "empresa";
  teto: Matriz;
  reducoes: Reducoes;
  efetiva: Matriz;
  vagas: Record<string, number>;
  precos: Record<string, number>;
  usadas: Record<string, number>;
  resumo: { linhas: Linha[]; totalCentavos: number };
  papeisVisiveis: string[];
  podeEditarTeto: boolean;
  podeReduzir: boolean;
};

/** "250,00" -> 25000 centavos inteiros; texto inválido -> null (nunca vira zero em silêncio). */
function reaisParaCentavos(texto: string): number | null {
  const t = texto.trim().replace(/\./g, "");
  if (!/^\d+(,\d{1,2})?$/.test(t)) return null;
  const [r, c = ""] = t.split(",");
  return Number(r) * 100 + Number(c.padEnd(2, "0"));
}
const centavosParaTexto = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;

/**
 * Faixas C, D e E da Governança (por empresa escolhida):
 * C = telas liberadas (teto do CEO menos a redução da empresa);
 * D = vagas e preço por cargo (só o CEO edita; preço simulado);
 * E = resumo com o total mensal.
 */
export function FaixaEmpresaConfig({ empresaId, empresaNome }: { empresaId: number | null; empresaNome: string | null }) {
  const [dados, setDados] = useState<Payload | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [reducoes, setReducoes] = useState<Reducoes>({});
  const [vagasTxt, setVagasTxt] = useState<Record<string, string>>({});
  const [precosTxt, setPrecosTxt] = useState<Record<string, string>>({});

  const aplicar = useCallback((p: Payload) => {
    setDados(p);
    setReducoes(p.reducoes);
    setVagasTxt(Object.fromEntries(PAPEIS.map((x) => [x.id, String(p.vagas[x.id] ?? 0)])));
    setPrecosTxt(Object.fromEntries(PAPEIS.map((x) => [x.id, centavosParaTexto(p.precos[x.id] ?? 0)])));
  }, []);

  const carregar = useCallback(async (id: number, sinal?: AbortSignal) => {
    setErro(null);
    try {
      const res = await fetch(`${BASE}/api/settings/governanca/empresa/${id}`, { headers: collabAuthHeaders(), cache: "no-store", signal: sinal });
      if (!res.ok) throw new Error(`O servidor recusou a consulta da empresa (código ${res.status}).`);
      const p = (await res.json()) as Payload;
      if (!p || typeof p !== "object" || !p.teto || !p.resumo) throw new Error("A resposta da empresa veio em formato inválido.");
      if (!sinal?.aborted) aplicar(p);
    } catch (e) {
      if (sinal?.aborted) return;
      setDados(null);
      setErro(e instanceof Error ? e.message : "Não foi possível carregar a empresa.");
    }
  }, [aplicar]);

  useEffect(() => {
    setAviso(null);
    setDados(null);
    if (empresaId === null) { setErro(null); return; }
    const c = new AbortController();
    void carregar(empresaId, c.signal);
    return () => c.abort();
  }, [empresaId, carregar]);

  async function enviar(caminho: string, corpo: unknown, ok: string) {
    if (empresaId === null) return;
    setOcupado(true); setAviso(null);
    try {
      const res = await fetch(`${BASE}/api${caminho}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...collabAuthHeaders() },
        body: JSON.stringify(corpo),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setAviso((j as { error?: string }).error ?? `O servidor recusou (código ${res.status}).`); return; }
      if (caminho.includes("/precos")) await carregar(empresaId); else aplicar(j as Payload);
      setAviso(ok);
    } catch {
      setAviso("Sem conexão com o servidor: nada foi salvo.");
    } finally { setOcupado(false); }
  }

  const visiveis = useMemo(() => PAPEIS.filter((p) => dados?.papeisVisiveis.includes(p.id)), [dados]);
  const grupos = useMemo(() => GRUPOS.map((g) => ({ ...g, itens: g.itens.filter((i) => !i.soCeo) })).filter((g) => g.itens.length > 0), []);

  if (empresaId === null) {
    return (
      <section className="panel-3d px-5 py-4" data-testid="faixa-empresa-config-vazia">
        <p className="concave-3d px-4 py-3 text-[11px] text-[#647c97]">Escolha uma empresa na faixa acima para ver as telas liberadas, as vagas e o total mensal dela.</p>
      </section>
    );
  }
  if (erro) {
    return (
      <div role="alert" className="paxter-alert paxter-alert-amber flex flex-col gap-3 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span>{erro}</span>
        <button type="button" onClick={() => void carregar(empresaId)} className="btn-3d-soft min-h-[44px] shrink-0 px-4 text-[12px] font-bold uppercase tracking-wide">Tentar de novo</button>
      </div>
    );
  }
  if (!dados) return <section className="panel-3d px-5 py-4 text-[12px] text-[#647c97]">Carregando a empresa…</section>;

  const ceo = dados.visao === "ceo";
  const reduzivel = dados.podeReduzir && !ocupado;

  function virar(ferramentaId: string, papelId: string) {
    if (!reduzivel) return;
    setReducoes((r) => {
      const linha = { ...(r[ferramentaId] ?? {}) };
      if (linha[papelId]) delete linha[papelId]; else linha[papelId] = true;
      const nova = { ...r, [ferramentaId]: linha };
      if (Object.keys(linha).length === 0) delete nova[ferramentaId];
      return nova;
    });
  }

  function salvarVagas() {
    const vagas: Record<string, number> = {};
    for (const p of PAPEIS) {
      const n = Number(vagasTxt[p.id]);
      if (!Number.isInteger(n) || n < 0 || n > 1000) { setAviso(`Vagas de ${p.nome}: use um número inteiro de 0 a 1.000.`); return; }
      vagas[p.id] = n;
    }
    void enviar(`/settings/governanca/empresa/${empresaId}/vagas`, { vagas }, "Vagas salvas.");
  }
  function salvarPrecos() {
    const precos: Record<string, number> = {};
    for (const p of PAPEIS) {
      const c = reaisParaCentavos(precosTxt[p.id] ?? "");
      if (c === null) { setAviso(`Preço de ${p.nome}: use o formato 250,00.`); return; }
      precos[p.id] = c;
    }
    void enviar("/settings/governanca/precos", { precos }, "Preços simulados salvos.");
  }

  return (
    <div className="space-y-4" data-testid="faixa-empresa-config">
      {/* Faixa C — telas liberadas */}
      <section className="panel-3d px-5 py-4" data-testid="faixa-c-telas">
        <div className="mb-3 flex items-center gap-2">
          <Building2 className="h-4 w-4 text-[#c2a05a]" />
          <h3 className="text-[12px] font-black uppercase tracking-[0.14em] text-[#16294a]">Telas liberadas — {empresaNome ?? `empresa ${empresaId}`}</h3>
        </div>
        <p className="mb-3 text-[11px] text-[#647c97]">
          O teto é definido pelo CEO. A empresa só pode reduzir dentro do teto. Tela liberada = teto menos redução.
          {!ceo && " Aparecem só os cargos contratados."}
        </p>
        {visiveis.length === 0 ? (
          <p className="concave-3d px-4 py-3 text-[11px] text-[#647c97]">Nenhum cargo contratado ainda. O CEO define as vagas na faixa abaixo.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid" style={{ gridTemplateColumns: `260px repeat(${visiveis.length}, 1fr)` }}>
                <div className="concave-3d px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#647c97]">Tela \ Cargo</div>
                {visiveis.map((p) => <div key={p.id} className="concave-3d px-2 py-2 text-center text-[11px] font-bold text-[#16294a]">{p.nome}</div>)}
              </div>
              {grupos.map((g) => (
                <div key={g.grupo}>
                  <div className="mt-2 px-1 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#16294a]">{g.grupo}</div>
                  {g.itens.map((it, idx) => (
                    <div key={it.id} className="grid items-center" style={{ gridTemplateColumns: `260px repeat(${visiveis.length}, 1fr)`, background: idx % 2 === 0 ? "rgba(255,255,255,0.55)" : "transparent" }}>
                      <div className="px-3 py-2 text-[12.5px] font-semibold text-[#16294a]">{it.nome}</div>
                      {visiveis.map((p) => {
                        const est = estadoCelula(dados.teto, reducoes, it.id, p.id);
                        return (
                          <div key={p.id} className="flex justify-center py-2">
                            {est === "fora_do_teto" ? (
                              <span className="concave-3d inline-flex h-7 min-w-[5.5rem] items-center justify-center gap-1 text-[9px] font-bold uppercase text-[#647c97]" title="Fora do teto definido pelo CEO" data-estado="fora_do_teto">
                                <Lock className="h-3 w-3" /> Fora do teto
                              </span>
                            ) : (
                              <button type="button" disabled={!reduzivel} onClick={() => virar(it.id, p.id)}
                                aria-pressed={est === "liberada"} data-estado={est} aria-label={`${it.nome} para ${p.nome}: ${est === "liberada" ? "liberada" : "reduzida"}`}
                                className={`${est === "liberada" ? "tecla-3d" : "concave-3d"} inline-flex h-7 min-w-[5.5rem] items-center justify-center text-[9px] font-bold uppercase disabled:cursor-not-allowed`}>
                                {est === "liberada" ? "Liberada" : "Reduzida"}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#647c97]">{dados.podeReduzir ? "Clique para reduzir ou devolver uma tela." : "Somente leitura: seu cargo não reduz telas."}</span>
          <button type="button" disabled={!reduzivel} onClick={() => void enviar(`/settings/governanca/empresa/${empresaId}/reducoes`, { reducoes }, "Reduções salvas.")}
            className="btn-3d inline-flex min-h-[44px] items-center gap-1.5 px-5 text-[12px] font-bold uppercase tracking-wide disabled:opacity-50">
            <ShieldCheck className="h-4 w-4" /> Salvar reduções
          </button>
        </div>
      </section>

      {/* Faixa D — vagas e preço */}
      <section className="panel-3d px-5 py-4" data-testid="faixa-d-vagas">
        <h3 className="mb-3 text-[12px] font-black uppercase tracking-[0.14em] text-[#16294a]">Vagas por cargo</h3>
        <div className="overflow-x-auto">
          <div className="min-w-[560px]">
            <div className="grid" style={{ gridTemplateColumns: "1fr 7rem 7rem 9rem 7rem" }}>
              {["Cargo", "Vagas", "Em uso", "Preço da vaga (simulado)", "Situação"].map((t) => <div key={t} className="concave-3d px-3 py-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#647c97]">{t}</div>)}
            </div>
            {PAPEIS.filter((p) => ceo || dados.papeisVisiveis.includes(p.id)).map((p) => {
              const l = dados.resumo.linhas.find((x) => x.papelId === p.id);
              return (
                <div key={p.id} className="grid items-center" style={{ gridTemplateColumns: "1fr 7rem 7rem 9rem 7rem" }}>
                  <div className="px-3 py-2 text-[12.5px] font-semibold text-[#16294a]">{p.nome}</div>
                  <div className="px-3 py-1">
                    {ceo ? <input aria-label={`Vagas de ${p.nome}`} inputMode="numeric" className="field-engraved h-9 w-full px-2 text-[12px]" value={vagasTxt[p.id] ?? ""} onChange={(e) => setVagasTxt((v) => ({ ...v, [p.id]: e.target.value }))} />
                      : <span className="text-[12px]">{l?.vagas ?? 0}</span>}
                  </div>
                  <div className="px-3 py-2 text-[12px]">{l?.usadas ?? 0}</div>
                  <div className="px-3 py-1">
                    {ceo ? <input aria-label={`Preço da vaga de ${p.nome}`} inputMode="decimal" className="field-engraved h-9 w-full px-2 text-[12px]" value={precosTxt[p.id] ?? ""} onChange={(e) => setPrecosTxt((v) => ({ ...v, [p.id]: e.target.value }))} />
                      : <Valor valor={(l?.precoCentavos ?? 0) / 100} />}
                  </div>
                  <div className="px-3 py-2 text-[11px] font-semibold">
                    {l && l.excedente > 0 ? <span className="text-red-600">{l.excedente} acima das vagas</span> : <span className="text-[#647c97]">{l?.livres ?? 0} livres</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {ceo && (
          <div className="mt-3 flex flex-wrap justify-end gap-3">
            <button type="button" disabled={ocupado} onClick={salvarPrecos} className="btn-3d-soft min-h-[44px] px-4 text-[12px] font-bold uppercase tracking-wide disabled:opacity-50">Salvar preços simulados</button>
            <button type="button" disabled={ocupado} onClick={salvarVagas} className="btn-3d min-h-[44px] px-5 text-[12px] font-bold uppercase tracking-wide disabled:opacity-50">Salvar vagas</button>
          </div>
        )}
        <p className="mt-2 text-[10.5px] text-[#647c97]">As vagas são contadas e exibidas; o cadastro de colaborador ainda não é bloqueado ao passar do limite. Os preços são simulados até o CEO definir os valores reais.</p>
      </section>

      {/* Faixa E — resumo */}
      <section className="panel-3d flex flex-wrap items-center justify-between gap-3 px-5 py-4" data-testid="faixa-e-resumo">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647c97]">Total mensal das vagas (simulado)</div>
          <div className="screen-3d mt-1 inline-block px-4 py-2 text-[22px]" data-testid="total-mensal"><Valor valor={dados.resumo.totalCentavos / 100} peso={800} /></div>
        </div>
        {aviso && <span role="status" className="text-[11px] font-semibold text-[#16294a]">{aviso}</span>}
      </section>
    </div>
  );
}
