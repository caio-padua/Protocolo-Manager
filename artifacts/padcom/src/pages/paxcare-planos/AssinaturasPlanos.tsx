import { useEffect, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { COLLAB_EVENT, collabAuthHeaders } from "@/lib/collab-auth";

type Linha = { id: number; cliente: string | null; plano_aceito: string | null; status: string; ambiente: string; aceite_em: string; cobranca_status: string };
type Resposta = { ambiente: "teste" | "real"; pagina: number; temProxima: boolean; assinaturas: Linha[] };
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

function valida(v: unknown, ambiente: string, pagina: number): v is Resposta {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  return r.ambiente === ambiente && r.pagina === pagina && typeof r.temProxima === "boolean" && Array.isArray(r.assinaturas)
    && r.assinaturas.every(a => a && Number.isSafeInteger(a.id) && (typeof a.cliente === "string" || a.cliente === null)
      && (typeof a.plano_aceito === "string" || a.plano_aceito === null) && typeof a.status === "string"
      && a.ambiente === ambiente && typeof a.aceite_em === "string" && typeof a.cobranca_status === "string");
}
function data(valor: string): string {
  const d = new Date(valor);
  return Number.isNaN(d.valueOf()) ? "Data não informada" : new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short",
  }).format(d);
}
const situacao = (s: string) => s === "ativa" ? "Ativa" : s === "cancelada" ? "Cancelada" : "Não informada";
const cobranca = (s: string) => s === "sem_cobranca" ? "Sem cobrança" : s === "pendente_integracao" ? "Pendente de integração" : "Não informada";

export function AssinaturasPlanos() {
  const [aberto, setAberto] = useState(false);
  const [ambiente, setAmbiente] = useState<"teste" | "real">("teste");
  const [pagina, setPagina] = useState(1);
  const [dados, setDados] = useState<Resposta | null>(null);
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
        const r = await fetch(`${BASE}/api/paxcare/assinaturas?ambiente=${ambiente}&pagina=${pagina}`, { headers: collabAuthHeaders(), signal: controller.signal });
        if (!atual || pedido !== sequencia.current) return;
        if (!r.ok) { setErro(r.status === 401 ? "Sessão expirada." : r.status === 403 ? "Acesso restrito ao titular." : "Não foi possível carregar as assinaturas."); return; }
        const j: unknown = await r.json();
        if (!atual || pedido !== sequencia.current) return;
        if (!valida(j, ambiente, pagina)) { setErro("O servidor retornou uma resposta inválida."); return; }
        setDados(j);
      } catch { if (atual && pedido === sequencia.current) setErro("Sem conexão ou resposta ilegível. As assinaturas não foram carregadas."); }
      finally { if (atual && pedido === sequencia.current) setCarregando(false); }
    })();
    return () => { atual = false; controller.abort(); };
  }, [aberto, ambiente, pagina, repeticao]);
  function mudarPagina(n: number) { sequencia.current += 1; setDados(null); setErro(null); setPagina(n); }
  return <section className="panel-3d-sub space-y-3 p-4" aria-label="Assinaturas PAXCARE">
    <h3 className="text-primary font-black">Clientes e assinaturas</h3>
    <p className="text-xs text-muted-foreground">Consulta restrita ao titular. Mostra o plano aceito e o estado registrado; não comprova pagamento.</p>
    <button type="button" className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase" aria-expanded={aberto} onClick={() => { sequencia.current += 1; setDados(null); setErro(null); setAberto(!aberto); }}>
      {aberto ? "Fechar assinaturas" : "Consultar assinaturas"}
    </button>
    {aberto && <>
      <label className="block max-w-xs text-xs font-bold">Ambiente
        <select className="concave-3d w-full min-h-[44px] px-3 text-sm" value={ambiente} onChange={e => {
          sequencia.current += 1; setDados(null); setErro(null); setPagina(1); setAmbiente(e.target.value as "teste" | "real");
        }}><option value="teste">Teste</option><option value="real">Real</option></select>
      </label>
      {carregando && <p className="text-sm" role="status">Carregando assinaturas…</p>}
      {erro && <div role="alert" className="text-sm text-destructive">{erro} <button type="button" className="underline" onClick={() => setRepeticao(n => n + 1)}>Tentar novamente</button></div>}
      {dados && <div data-testid="paxcare-assinaturas">
        <p className="text-xs font-bold">Ambiente: {ambiente === "teste" ? "teste" : "real"} · Página <Numeral>{pagina}</Numeral></p>
        <p className="mt-1 text-xs text-muted-foreground sm:hidden">Deslize a tabela para o lado para ver todas as informações.</p>
        {dados.assinaturas.length === 0 ? <p className="py-3 text-sm">Nenhuma assinatura registrada nesta página.</p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-xs">
            <thead><tr><th className="p-2">Cliente</th><th className="p-2">Plano aceito</th><th className="p-2">Aceite</th><th className="p-2">Assinatura</th><th className="p-2">Cobrança</th></tr></thead>
            <tbody>{dados.assinaturas.map(a => <tr key={a.id} className="border-t border-border/50">
              <td className="p-2">{a.cliente || "Não informado"}</td><td className="p-2">{a.plano_aceito || "Não informado"}</td>
              <td className="p-2">{data(a.aceite_em)}</td><td className="p-2">{situacao(a.status)}</td><td className="p-2">{cobranca(a.cobranca_status)}</td>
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
