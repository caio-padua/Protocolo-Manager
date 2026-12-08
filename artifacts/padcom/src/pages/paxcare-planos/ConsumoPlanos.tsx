import { useEffect, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { COLLAB_EVENT, collabAuthHeaders } from "@/lib/collab-auth";

type Linha = { plano_id: number; periodo: string; plano: string | null; unidade: string | null; quantidade: string };
type Dados = { ambiente: "teste" | "real"; pagina: number; temProxima: boolean; consumo: Linha[] };
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function valido(v: unknown, ambiente: string, pagina: number): v is Dados {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return r.ambiente === ambiente && r.pagina === pagina && typeof r.temProxima === "boolean" && Array.isArray(r.consumo)
    && r.consumo.every(c => c && Number.isSafeInteger(c.plano_id) && typeof c.periodo === "string" && (typeof c.plano === "string" || c.plano === null)
      && (typeof c.unidade === "string" || c.unidade === null) && typeof c.quantidade === "string" && /^\d{1,100}$/.test(c.quantidade));
}
function periodo(valor: string): string {
  const mensal = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(valor);
  if (mensal) return `${mensal[2]}/${mensal[1]}`;
  return /^\d{4}$/.test(valor) ? valor : "Período inválido";
}

export function ConsumoPlanos() {
  const [aberto, setAberto] = useState(false);
  const [ambiente, setAmbiente] = useState<"teste" | "real">("teste");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [repeticao, setRepeticao] = useState(0);
  const sequencia = useRef(0);
  useEffect(() => {
    const encerrar = () => { sequencia.current += 1; setDados(null); setErro(null); setAberto(false); };
    const outraAba = (e: StorageEvent) => { if (e.key === "padcom_collab_token" || e.key === null) encerrar(); };
    window.addEventListener(COLLAB_EVENT, encerrar);
    window.addEventListener("storage", outraAba);
    return () => { window.removeEventListener(COLLAB_EVENT, encerrar); window.removeEventListener("storage", outraAba); };
  }, []);
  useEffect(() => {
    if (!aberto) return;
    let atual = true;
    const pedido = ++sequencia.current;
    const controller = new AbortController();
    setDados(null); setErro(null); setCarregando(true);
    void (async () => {
      try {
        const r = await fetch(`${BASE}/api/paxcare/consumo-resumo?ambiente=${ambiente}&pagina=${pagina}`, { headers: collabAuthHeaders(), signal: controller.signal });
        if (!atual || pedido !== sequencia.current) return;
        if (!r.ok) { setErro(r.status === 401 ? "Sessão expirada." : r.status === 403 ? "Acesso restrito ao titular." : "Não foi possível carregar o consumo."); return; }
        const j: unknown = await r.json();
        if (!atual || pedido !== sequencia.current) return;
        if (!valido(j, ambiente, pagina)) { setErro("O servidor retornou uma resposta inválida."); return; }
        setDados(j);
      } catch { if (atual && pedido === sequencia.current) setErro("Sem conexão ou resposta ilegível. O consumo não foi carregado."); }
      finally { if (atual && pedido === sequencia.current) setCarregando(false); }
    })();
    return () => { atual = false; controller.abort(); };
  }, [aberto, ambiente, pagina, repeticao]);
  function mudarPagina(n: number) { sequencia.current += 1; setDados(null); setErro(null); setPagina(n); }
  return <section className="panel-3d-sub space-y-3 p-4" aria-label="Consumo dos planos PAXCARE">
    <h3 className="text-primary font-black">Consumo registrado nos planos</h3>
    <p className="text-xs text-muted-foreground">Quantidades registradas no serviço de planos, por período, plano aceito e unidade. Registros sem unidade permanecem separados. Não representam valores cobrados nem receita. Estes registros não identificam canal ou serviço.</p>
    <button type="button" className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase" aria-expanded={aberto} onClick={() => { sequencia.current += 1; setDados(null); setErro(null); setAberto(!aberto); }}>
      {aberto ? "Fechar consumo" : "Consultar consumo"}
    </button>
    {aberto && <>
      <label className="block max-w-xs text-xs font-bold">Ambiente do consumo
        <select className="concave-3d w-full min-h-[44px] px-3 text-sm" value={ambiente} onChange={e => {
          sequencia.current += 1; setDados(null); setErro(null); setPagina(1); setAmbiente(e.target.value as "teste" | "real");
        }}><option value="teste">Teste</option><option value="real">Real</option></select>
      </label>
      {carregando && <p className="text-sm" role="status">Carregando consumo…</p>}
      {erro && <div role="alert" className="text-sm text-destructive">{erro} <button type="button" className="underline" onClick={() => setRepeticao(n => n + 1)}>Tentar novamente</button></div>}
      {dados && <div data-testid="paxcare-consumo">
        <p className="text-xs font-bold">Ambiente: {ambiente === "teste" ? "teste" : "real"} · Página <Numeral>{pagina}</Numeral></p>
        <p className="mt-1 text-xs text-muted-foreground sm:hidden">Deslize a tabela para o lado para ver todas as informações.</p>
        {dados.consumo.length === 0 ? <p className="py-3 text-sm">Nenhum consumo registrado nesta página.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead><tr><th className="p-2">Período</th><th className="p-2">Plano aceito</th><th className="p-2">Quantidade</th><th className="p-2">Unidade</th></tr></thead>
            <tbody>{dados.consumo.map((c, i) => <tr key={`${c.periodo}-${i}`} className="border-t border-border/50">
              <td className="p-2"><Numeral>{periodo(c.periodo)}</Numeral></td><td className="p-2">{c.plano || "Não informado"}</td>
              <td className="p-2"><Numeral>{BigInt(c.quantidade).toLocaleString("pt-BR")}</Numeral></td><td className="p-2">{c.unidade || "Não informada"}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        <div className="mt-3 flex gap-2">
          <button type="button" className="btn-3d-soft min-h-[44px] px-4 text-xs disabled:opacity-40" disabled={pagina <= 1} onClick={() => mudarPagina(pagina - 1)}>Página anterior</button>
          <button type="button" className="btn-3d-soft min-h-[44px] px-4 text-xs disabled:opacity-40" disabled={!dados.temProxima || pagina >= 10_000} onClick={() => mudarPagina(pagina + 1)}>Próxima página</button>
        </div>
      </div>}
    </>}
  </section>;
}
