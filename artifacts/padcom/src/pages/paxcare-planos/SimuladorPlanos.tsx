import { useEffect, useMemo, useRef, useState } from "react";
import { Numeral, Valor } from "@/components/numeral/Numeral";
import { collabAuthHeaders } from "@/lib/collab-auth";

type Plano = { status: string; franquiaUnidade: string | null; franquiaPeriodo: string | null };
type Linha = { id: number; nome: string; disponivel: false; motivo: string } |
  { id: number; nome: string; disponivel: true; dentroFranquia: number; unidadesExcedentes: number;
    assinaturaCentavos: number; excedenteCentavos: number; totalCentavos: number; economiaHipoteticaCentavos: number | null };
type Resultado = { periodo: string; unidade: string; quantidade: number; referenciaCentavos: number | null; planos: Linha[] };
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const campo = "concave-3d w-full min-h-[44px] px-3 text-sm";

function centavos(texto: string): number | null | "invalido" {
  if (!texto.trim()) return null;
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(texto.trim())) return "invalido";
  const [inteiro, fracao = ""] = texto.trim().replace(/\./g, "").split(",");
  const valor = Number(inteiro) * 100 + Number(fracao.padEnd(2, "0"));
  return Number.isSafeInteger(valor) && valor <= 100_000_000 ? valor : "invalido";
}

function resultadoValido(v: unknown, periodo: string, unidade: string, quantidade: number, preco: number | null): v is Resultado {
  if (!v || typeof v !== "object") return false;
  const r = v as Record<string, unknown>;
  if (r.periodo !== periodo || r.unidade !== unidade || r.quantidade !== quantidade || !Array.isArray(r.planos)) return false;
  const referencia = preco === null ? null : preco * quantidade;
  if (r.referenciaCentavos !== referencia) return false;
  return r.planos.every(p => {
    if (!p || typeof p !== "object" || !Number.isSafeInteger(p.id) || typeof p.nome !== "string") return false;
    if (p.disponivel === false) return typeof p.motivo === "string";
    return p.disponivel === true && ["dentroFranquia", "unidadesExcedentes", "assinaturaCentavos", "excedenteCentavos", "totalCentavos"]
      .every(k => Number.isSafeInteger(p[k]) && p[k] >= 0)
      && p.dentroFranquia + p.unidadesExcedentes === quantidade
      && p.assinaturaCentavos + p.excedenteCentavos === p.totalCentavos
      && p.economiaHipoteticaCentavos === (referencia === null ? null : referencia - p.totalCentavos);
  });
}

export function SimuladorPlanos({ planos }: { planos: Plano[] }) {
  const [periodo, setPeriodo] = useState("mensal");
  const [unidade, setUnidade] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [referencia, setReferencia] = useState("");
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const sequencia = useRef(0);
  const ocupadoRef = useRef(false);
  const unidades = useMemo(() => [...new Set(planos.filter(p => p.status === "ativo" && p.franquiaPeriodo === periodo && p.franquiaUnidade)
    .map(p => p.franquiaUnidade!))].sort((a, b) => a.localeCompare(b, "pt-BR")), [planos, periodo]);
  useEffect(() => {
    sequencia.current += 1;
    ocupadoRef.current = false;
    setOcupado(false); setResultado(null); setErro(null);
    setUnidade(atual => unidades.includes(atual) ? atual : "");
    return () => { sequencia.current += 1; };
  }, [planos, unidades]);
  const qtd = /^\d+$/.test(quantidade) ? Number(quantidade) : NaN;
  const preco = centavos(referencia);
  const valido = unidades.includes(unidade) && Number.isSafeInteger(qtd) && qtd <= 1_000_000 && preco !== "invalido";
  const limpar = () => { setResultado(null); setErro(null); };
  async function simular() {
    if (!valido || ocupadoRef.current) return;
    ocupadoRef.current = true;
    const pedido = ++sequencia.current;
    setOcupado(true); setErro(null); setResultado(null);
    try {
      const r = await fetch(`${BASE}/api/paxcare/planos/simular`, {
        method: "POST", headers: collabAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ periodo, unidade, quantidade: qtd, precoReferenciaCentavos: preco }),
      });
      if (pedido !== sequencia.current) return;
      if (!r.ok) { setErro(r.status === 401 ? "Sessão expirada." : r.status === 403 ? "Acesso restrito ao titular." : "Não foi possível calcular a projeção."); return; }
      const dados: unknown = await r.json();
      if (pedido !== sequencia.current) return;
      if (!resultadoValido(dados, periodo, unidade, qtd, preco)) { setErro("O servidor retornou uma projeção inválida."); return; }
      setResultado(dados);
    } catch { if (pedido === sequencia.current) setErro("Sem conexão ou resposta ilegível. A projeção não foi calculada."); }
    finally { if (pedido === sequencia.current) { ocupadoRef.current = false; setOcupado(false); } }
  }
  return <section className="panel-3d-sub space-y-3 p-4" aria-label="Simulador de consumo por plano">
    <h3 className="text-primary font-black">Simulador de consumo por plano</h3>
    <p className="text-xs text-muted-foreground">Projeção hipotética com os planos ativos e as condições salvas. Não registra consumo nem pagamento. Não calcula margem ou custos do fornecedor.</p>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <label className="text-xs font-bold">Período
        <select className={campo} disabled={ocupado} value={periodo} onChange={e => { setPeriodo(e.target.value); setUnidade(""); limpar(); }}>
          <option value="mensal">Mensal</option><option value="anual">Anual</option>
        </select>
      </label>
      <label className="text-xs font-bold">Unidade cadastrada
        <select className={campo} disabled={ocupado} value={unidade} onChange={e => { setUnidade(e.target.value); limpar(); }}>
          <option value="">Selecione</option>{unidades.map(u => <option key={u} value={u}>{u}</option>)}
        </select>
      </label>
      <label className="text-xs font-bold">Quantidade projetada
        <input className={campo} inputMode="numeric" disabled={ocupado} value={quantidade} onChange={e => { setQuantidade(e.target.value); limpar(); }} placeholder="Exemplo: 50" />
      </label>
      <label className="text-xs font-bold">Preço de referência por unidade, em reais (opcional)
        <input className={campo} inputMode="decimal" disabled={ocupado} value={referencia} onChange={e => { setReferencia(e.target.value); limpar(); }} placeholder="Exemplo: 1,50" />
      </label>
    </div>
    {quantidade && (!Number.isSafeInteger(qtd) || qtd > 1_000_000) && <p className="text-xs text-destructive">Use uma quantidade inteira entre zero e 1.000.000.</p>}
    {preco === "invalido" && <p className="text-xs text-destructive">Use o formato brasileiro, por exemplo 1,50.</p>}
    <p className="text-xs text-muted-foreground">Somente planos com a mesma unidade e o mesmo período são comparáveis. O preço de referência é hipotético e não representa uma tarifa publicada.</p>
    <button type="button" disabled={!valido || ocupado} onClick={() => void simular()} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase disabled:opacity-40">{ocupado ? "Calculando…" : "Calcular projeção"}</button>
    {erro && <p role="alert" className="text-sm text-destructive">{erro}</p>}
    {resultado && <div className="overflow-x-auto" data-testid="paxcare-simulacao">
      <p className="mb-2 text-xs font-bold">Projeção para <Numeral>{resultado.quantidade}</Numeral> {resultado.unidade} no período {resultado.periodo}, conforme o catálogo no momento do cálculo.</p>
      <p className="mb-2 text-xs text-muted-foreground sm:hidden">Deslize a tabela para o lado para ver todos os valores.</p>
      <table className="w-full min-w-[650px] text-left text-xs">
        <thead><tr><th className="p-2">Plano ativo</th><th className="p-2">Franquia / excedente</th><th className="p-2">Plano + excedente</th><th className="p-2">Economia hipotética</th></tr></thead>
        <tbody>{resultado.planos.map(p => <tr key={p.id} className="border-t border-border/50"><th className="p-2">{p.nome}</th>
          {p.disponivel ? <><td className="p-2"><Numeral>{p.dentroFranquia}</Numeral> / <Numeral>{p.unidadesExcedentes}</Numeral></td>
            <td className="p-2"><Valor valor={p.assinaturaCentavos / 100} planilha /> + <Valor valor={p.excedenteCentavos / 100} planilha /> = <Valor valor={p.totalCentavos / 100} planilha /></td>
            <td className="p-2">{p.economiaHipoteticaCentavos === null ? "Referência não informada" : <Valor valor={p.economiaHipoteticaCentavos / 100} planilha />}</td></>
            : <td colSpan={3} className="p-2 text-muted-foreground">Não calculado: {p.motivo}</td>}
        </tr>)}</tbody>
      </table>
      {resultado.planos.length === 0 && <p className="p-2 text-sm">Nenhum plano ativo para comparar.</p>}
      <p className="mt-2 text-xs text-muted-foreground">Economia negativa indica gasto projetado maior que a referência informada. A projeção não é oferta nem cobrança.</p>
    </div>}
  </section>;
}
