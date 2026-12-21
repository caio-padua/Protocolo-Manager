import { useCallback, useEffect, useRef, useState } from "react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Numeral } from "@/components/numeral/Numeral";
import { ROTULO_PEDIDO, type PedidoRecepcaoDto } from "@/lib/pax-member-vitrine";

// PAXMED > recepção > "Vincular membro à minha clínica": a recepção digita CPF e nascimento de quem JÁ é PAX Member e pede o vínculo.
// A recepção NUNCA aceita pelo titular: o aceite é feito só por ele, no PAXCARE. Ao aceitar, a clínica aparece sozinha no painel dele.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const J = { "Content-Type": "application/json" };
const fmtData = (iso: string): string => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
const FINALIDADE_MIN = 10;

export default function VincularMembroClinica() {
  const [cpf, setCpf] = useState(""); const [nasc, setNasc] = useState(""); const [fin, setFin] = useState("");
  const [clinica, setClinica] = useState(""); const [pedidos, setPedidos] = useState<PedidoRecepcaoDto[] | null>(null);
  const [erro, setErro] = useState(""); const [msg, setMsg] = useState(""); const [ocupado, setOcupado] = useState(false);
  const [cancelando, setCancelando] = useState<number | null>(null);
  const corrida = useRef(0);

  const lista = useCallback(async () => {
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/pax-member/recepcao/vinculo-clinica`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setErro(j.error ?? "Não foi possível carregar os pedidos desta clínica."); return; }
      setClinica(String(j.clinica ?? "")); setPedidos(Array.isArray(j.pedidos) ? j.pedidos : []);
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, []);
  useEffect(() => { void lista(); return () => { corrida.current += 1; }; }, [lista]);

  const finalidadeOk = !fin.trim() || fin.trim().length >= FINALIDADE_MIN;
  const pode = cpf.trim() !== "" && nasc.trim() !== "" && finalidadeOk && !ocupado;

  async function pedir() {
    if (!pode) return;
    setOcupado(true); setErro(""); setMsg("");
    try {
      const r = await fetch(`${API}/pax-member/recepcao/vinculo-clinica`, { method: "POST", headers: collabAuthHeaders(J), body: JSON.stringify({ cpf, nascimento: nasc, finalidade: fin.trim() || undefined }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível enviar o pedido."); return; }
      setMsg(j.reenvio ? "Já havia um pedido aguardando este titular. Nada novo foi enviado." : (j.mensagem ?? "Pedido enviado."));
      setCpf(""); setNasc(""); setFin(""); await lista();
    } catch { setErro("Sem conexão com o servidor. O pedido não foi enviado."); } finally { setOcupado(false); }
  }
  async function cancelar(id: number) {
    if (cancelando !== null) return;
    setCancelando(id); setErro(""); setMsg("");
    try {
      const r = await fetch(`${API}/pax-member/recepcao/vinculo-clinica/${id}/cancelar`, { method: "POST", headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) setErro(j.error ?? "Não foi possível cancelar o pedido."); else setMsg("Pedido cancelado.");
      await lista();
    } catch { setErro("Sem conexão com o servidor. O pedido não foi cancelado."); } finally { setCancelando(null); }
  }

  return (
    <section className="panel-3d space-y-3 rounded-xl p-4" aria-label="Vincular membro à minha clínica" data-testid="vincular-membro-clinica">
      <h2 className="text-xs font-black uppercase tracking-widest">Vincular membro à minha clínica</h2>
      <p className="text-xs text-muted-foreground" data-testid="vincular-clinica-nome">{clinica ? <>Em nome de <strong>{clinica}</strong>. </> : null}Digite o CPF de quem já é PAX Member. Só o titular aceita, no PAXCARE dele. Aceitar não libera exames, laudos nem documentos.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-bold">CPF do membro<input value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" autoComplete="off" data-testid="vincular-cpf" className="concave-3d mt-1 min-h-[44px] w-full px-3 text-base" /></label>
        <label className="text-xs font-bold">Nascimento (DD/MM/AAAA)<input value={nasc} onChange={(e) => setNasc(e.target.value)} inputMode="numeric" autoComplete="off" data-testid="vincular-nascimento" className="concave-3d mt-1 min-h-[44px] w-full px-3 text-base" /></label>
      </div>
      <label className="block text-xs font-bold">Motivo do vínculo (opcional, mínimo <Numeral>{FINALIDADE_MIN}</Numeral> letras)
        <input value={fin} onChange={(e) => setFin(e.target.value)} maxLength={200} data-testid="vincular-finalidade" className="concave-3d mt-1 min-h-[44px] w-full px-3 text-base" /></label>
      {!finalidadeOk && <p className="text-xs text-red-600" data-testid="vincular-finalidade-curta">O motivo precisa ter pelo menos {FINALIDADE_MIN} letras, ou fique em branco.</p>}
      <div role="status" aria-live="polite" className={`min-h-[20px] text-sm ${erro ? "text-red-600" : ""}`} data-testid="vincular-mensagem">{erro || msg}</div>
      <button type="button" onClick={() => void pedir()} disabled={!pode} aria-disabled={!pode} data-testid="vincular-enviar"
        className="btn-3d min-h-[44px] w-full text-xs font-black uppercase tracking-widest disabled:opacity-50">{ocupado ? "Enviando…" : "Pedir vínculo ao membro"}</button>

      <div className="space-y-2" data-testid="vincular-pedidos">
        <h3 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Pedidos de vínculo desta clínica</h3>
        {pedidos === null ? <p className="concave-3d rounded-lg px-3 py-2 text-sm">Carregando…</p>
          : pedidos.length === 0 ? <p className="concave-3d rounded-lg px-3 py-2 text-sm">Nenhum pedido de vínculo ainda.</p>
            : <ul className="space-y-2">{pedidos.map((p) => (
              <li key={p.id} data-testid="vincular-pedido" data-pedido-id={p.id} data-estado={p.estado} className="bevel-3d grid grid-cols-[minmax(0,1fr)_8.5rem] items-center gap-2 rounded-lg p-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{p.primeiroNome} · {p.cpfMascarado}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{ROTULO_PEDIDO[p.estado] ?? p.estado} · pedido em <Numeral>{fmtData(p.criadoEm)}</Numeral></p>
                </div>
                {/* Slot fixo: o botão só vale para pedido pendente, mas o lugar fica reservado (Lei do Lugar Fixo). */}
                <button type="button" onClick={() => void cancelar(p.id)} disabled={p.estado !== "pendente" || cancelando !== null} data-testid="vincular-cancelar"
                  className={`btn-3d-soft min-h-[44px] px-2 text-[10px] font-black uppercase tracking-widest ${p.estado === "pendente" ? "" : "invisible"}`}>Cancelar pedido</button>
              </li>))}</ul>}
      </div>
    </section>
  );
}
