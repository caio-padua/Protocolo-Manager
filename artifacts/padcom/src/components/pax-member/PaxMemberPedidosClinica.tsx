import { useCallback, useEffect, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { localDaClinica } from "@/lib/pax-member-diretorio";
import { EVENTO_VINCULO_MUDOU, type PedidoClinicaDto } from "@/lib/pax-member-vitrine";

// PAXCARE > PAX MEMBER > "Pedidos de clínicas": uma clínica pediu para aparecer entre as suas. SÓ o titular responde, aqui.
// Aceitar cria o vínculo e a clínica aparece sozinha no painel "Clínicas por categoria". Recusar não gera nada. Nenhum exame ou documento é liberado.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const fmtData = (iso: string): string => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default function PaxMemberPedidosClinica({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const [pedidos, setPedidos] = useState<PedidoClinicaDto[] | null>(null);
  const [erro, setErro] = useState(""); const [aviso, setAviso] = useState("");
  const [enviando, setEnviando] = useState<number | null>(null);
  const corrida = useRef(0);

  const carregar = useCallback(async () => {
    if (somenteLeitura) return;
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/area-paciente/pax-member/pedidos-clinica`, { headers: { Authorization: `Bearer ${token}` } });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar os pedidos."); return; }
      if (!j || !Array.isArray(j.pedidos)) { setErro("Resposta inesperada do servidor. Tente novamente."); return; }
      setPedidos(j.pedidos as PedidoClinicaDto[]); setErro("");
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [token, somenteLeitura]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);

  async function decidir(p: PedidoClinicaDto, decisao: "SIM" | "NAO") {
    if (enviando !== null) return;
    setEnviando(p.id); setErro(""); setAviso("");
    try {
      const r = await fetch(`${API}/area-paciente/pax-member/pedidos-clinica/${p.id}/decidir`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ decisao }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        // 409 = já respondido ou vencido: a lista se refaz e mostra a verdade.
        setErro(j.error ?? "Não foi possível registrar a resposta."); await carregar(); return;
      }
      setAviso(decisao === "SIM" ? `${p.clinica} agora aparece entre as suas clínicas.` : `Pedido de ${p.clinica} recusado. Nada foi vinculado.`);
      await carregar();
      window.dispatchEvent(new CustomEvent(EVENTO_VINCULO_MUDOU));
    } catch { setErro("Sem conexão com o servidor. A resposta não foi registrada."); } finally { setEnviando(null); }
  }

  const topo = (
    <div className="login-card-topbar px-4 py-3">
      <p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p>
      <h2 className="text-primary text-xl font-black" style={{ fontFamily: "'EB Garamond', serif" }}>Pedidos de clínicas</h2>
    </div>
  );
  const moldura = (corpo: React.ReactNode) => <section className="panel-3d overflow-hidden rounded-xl" data-testid="pax-member-pedidos-clinica" aria-label="PAX Member: pedidos de clínicas">{topo}{corpo}</section>;

  if (somenteLeitura) return moldura(<p className="p-4 text-sm" role="status">Prévia do administrador: os pedidos de clínicas só aparecem e só são respondidos na sessão do próprio cliente.</p>);
  if (!pedidos) return moldura(
    <div className="space-y-3 p-4">
      <p role={erro ? "alert" : "status"} className={`text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Carregando os pedidos…"}</p>
      {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
    </div>);

  return moldura(
    <div className="space-y-3 p-4">
      <p className="text-xs text-muted-foreground">Quando uma clínica pede para aparecer entre as suas, você decide aqui. Aceitar só reconhece a clínica no seu painel: exames, laudos e documentos médicos NÃO são liberados.</p>
      <div role="status" aria-live="polite" className={`min-h-[20px] text-sm ${erro ? "text-red-600" : ""}`} data-testid="pedidos-mensagem">{erro || aviso}</div>
      {pedidos.length === 0
        ? <p className="concave-3d rounded-lg p-3 text-sm" data-testid="pedidos-vazio">Nenhum pedido de clínica aguardando você.</p>
        : <ul className="space-y-2" data-testid="lista-pedidos-clinica">{pedidos.map((p) => (
            <li key={p.id} data-testid="pedido-clinica" data-pedido-id={p.id} data-empresa-id={p.empresaId} className="bevel-3d space-y-2 rounded-lg p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-black" data-testid="pedido-clinica-nome">{p.clinica}</p>
                <p className="truncate text-[11px] text-muted-foreground">{localDaClinica(p)}{p.categorias.length ? ` · ${p.categorias.join(", ")}` : ""}</p>
                <p className="mt-1 break-words text-xs">Motivo: {p.finalidade}</p>
                <p className="text-[10px] text-muted-foreground">Responda até <Numeral>{fmtData(p.expiraEm)}</Numeral></p>
              </div>
              {/* Dois botões sempre nos mesmos lugares, com a mesma largura (Lei do Lugar Fixo). */}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => void decidir(p, "NAO")} disabled={enviando !== null} data-testid="pedido-recusar" className="btn-3d-soft min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">Recusar</button>
                <button type="button" onClick={() => void decidir(p, "SIM")} disabled={enviando !== null} data-testid="pedido-aceitar" className="btn-3d min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">{enviando === p.id ? "Registrando…" : "Aceitar vínculo"}</button>
              </div>
            </li>))}</ul>}
    </div>);
}
