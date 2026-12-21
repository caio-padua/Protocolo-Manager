import { useCallback, useEffect, useRef, useState } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { collabAuthHeaders } from "@/lib/collab-auth";
import {
  LIMITES_VITRINE, destaquesDoTexto, errosDaVitrine, notaTexto, pendenciasDeExibicao, temNota, type VitrineAdminDto,
} from "@/lib/pax-member-vitrine";

// Cadastro da empresa > aba "Vitrine PAX Member": o diferencial da clínica que aparece nas recomendações aos clientes de outras clínicas.
// O MÓDULO (contratação) só o titular da plataforma liga ou desliga; o CONTEÚDO a própria clínica edita. Desligar ou despublicar nunca apaga o que foi escrito.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const J = { "Content-Type": "application/json" };

function Chave({ rotulo, ligado, onLigar, onDesligar, desabilitado, testid, textoLigado, textoDesligado }: {
  rotulo: string; ligado: boolean; onLigar: () => void; onDesligar: () => void; desabilitado: boolean; testid: string; textoLigado: string; textoDesligado: string;
}) {
  // Dois botões lado a lado, sempre nos mesmos lugares: o escolhido fica saliente (aria-pressed), o outro afundado.
  return (
    <div role="group" aria-label={rotulo} className="grid grid-cols-2 gap-2" data-testid={testid}>
      <button type="button" aria-pressed={ligado} disabled={desabilitado} onClick={onLigar} data-testid={`${testid}-ligado`}
        className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-60 ${ligado ? "btn-3d" : "btn-3d-soft"}`}>{textoLigado}</button>
      <button type="button" aria-pressed={!ligado} disabled={desabilitado} onClick={onDesligar} data-testid={`${testid}-desligado`}
        className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest disabled:opacity-60 ${!ligado ? "btn-3d" : "btn-3d-soft"}`}>{textoDesligado}</button>
    </div>
  );
}

export function VitrinePaxMemberAba({ empresaId }: { empresaId: number }) {
  const [v, setV] = useState<VitrineAdminDto | null>(null);
  const [erro, setErro] = useState(""); const [ok, setOk] = useState("");
  const [chamada, setChamada] = useState(""); const [diferencial, setDiferencial] = useState(""); const [sobre, setSobre] = useState("");
  const [destaquesTexto, setDestaquesTexto] = useState(""); const [publicada, setPublicada] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const corrida = useRef(0);

  const aplicar = (j: VitrineAdminDto) => {
    setV(j); setChamada(j.chamada); setDiferencial(j.diferencial); setSobre(j.sobre); setDestaquesTexto(j.destaques.join("\n")); setPublicada(j.publicada);
  };
  const carregar = useCallback(async () => {
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/pax-member/vitrine/${empresaId}`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setV(null); setErro(j.error ?? "Não foi possível carregar a vitrine."); return; }
      aplicar(j as VitrineAdminDto); setErro("");
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [empresaId]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);

  const errosLocais = errosDaVitrine({ chamada, diferencial, sobre, destaquesTexto, publicada });
  const alterado = !!v && (chamada !== v.chamada || diferencial !== v.diferencial || sobre !== v.sobre || publicada !== v.publicada || destaquesDoTexto(destaquesTexto).join("\n") !== v.destaques.join("\n"));

  async function enviar(url: string, metodo: string, corpo: unknown, sucesso: string, soModulo = false): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true); setErro(""); setOk("");
    try {
      const r = await fetch(url, { method: metodo, headers: collabAuthHeaders(J), body: JSON.stringify(corpo) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErro(j.error ?? "Não foi possível salvar."); return false; }
      // Ligar/desligar o módulo não pode apagar o que a pessoa está digitando e ainda não salvou.
      if (soModulo) setV(j as VitrineAdminDto); else aplicar(j as VitrineAdminDto);
      setOk(sucesso); return true;
    } catch { setErro("Sem conexão com o servidor. Nada foi salvo."); return false; } finally { setOcupado(false); }
  }
  const salvar = () => enviar(`${API}/pax-member/vitrine/${empresaId}`, "PUT", { chamada, diferencial, sobre, destaques: destaquesDoTexto(destaquesTexto), publicada }, "Vitrine salva.");
  const definirModulo = (ativo: boolean) => enviar(`${API}/pax-member/vitrine/${empresaId}/modulo`, "PUT", { ativo }, ativo ? "Módulo ligado." : "Módulo desligado. O conteúdo foi preservado.", true);

  if (!v) return (
    <div className="space-y-3" data-testid="vitrine-aba">
      <p role={erro ? "alert" : "status"} className={`concave-3d rounded-lg p-4 text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Carregando a vitrine…"}</p>
      {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
    </div>);

  const pend = pendenciasDeExibicao({ moduloAtivo: v.moduloAtivo, publicada: v.publicada, chamada: v.chamada, diferencial: v.diferencial });
  const aparece = pend.length === 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4" data-testid="vitrine-aba">
      <header className="space-y-1">
        <p className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Vitrine PAX Member</p>
        <p className="text-xs text-muted-foreground">O diferencial de {v.clinica} que aparece, como recomendação, para os clientes das outras clínicas da rede. Ver a vitrine não cria vínculo nem libera dados.</p>
      </header>

      <section className="panel-3d space-y-3 rounded-xl p-4" aria-label="Situação" data-testid="vitrine-situacao">
        <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-black"><span aria-hidden className={`paxter-led ${aparece ? "paxter-led-green" : "paxter-led-off"}`} />
              <span data-testid="vitrine-aparece" data-aparece={aparece}>{aparece ? "Aparece nas recomendações" : "Ainda não aparece nas recomendações"}</span></p>
            {!aparece && <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground" data-testid="vitrine-pendencias">{pend.map((p) => <li key={p}>{p}</li>)}</ul>}
          </div>
          <div className="concave-3d rounded-lg px-2 py-1 text-center" data-testid="vitrine-nota-atual">
            <p className="text-[9px] font-black uppercase tracking-widest">Nota dos clientes</p>
            <p className="text-lg font-black"><Numeral peso={800}>{notaTexto(v.nota.geral)}</Numeral></p>
            <p className="text-[10px]">{temNota(v.nota) ? <><Numeral>{v.nota.total}</Numeral> {v.nota.total === 1 ? "avaliação" : "avaliações"}</> : "—"}</p>
          </div>
        </div>
      </section>

      <section className="panel-3d space-y-2 rounded-xl p-4" aria-label="Módulo contratado">
        <h3 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Módulo contratado</h3>
        <Chave rotulo="Módulo Vitrine PAX Member" ligado={v.moduloAtivo} onLigar={() => void definirModulo(true)} onDesligar={() => void definirModulo(false)}
          desabilitado={!v.podeAlterarModulo || ocupado} testid="vitrine-modulo" textoLigado="Módulo ligado" textoDesligado="Módulo desligado" />
        <p className="text-[11px] text-muted-foreground" data-testid="vitrine-modulo-aviso">
          {v.podeAlterarModulo ? "Você é o titular da plataforma: só você liga ou desliga o módulo. Desligar não apaga o conteúdo."
            : "Somente o titular da plataforma liga ou desliga o módulo. A clínica edita só o conteúdo abaixo."}</p>
      </section>

      <section className="panel-3d space-y-3 rounded-xl p-4" aria-label="Conteúdo da vitrine">
        <h3 className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Conteúdo</h3>
        <label className="block text-xs font-bold">Chamada (uma frase que convida)
          <input value={chamada} onChange={(e) => setChamada(e.target.value)} maxLength={LIMITES_VITRINE.chamada + 1} data-testid="vitrine-chamada-campo" className="field-engraved mt-1 min-h-[44px] w-full rounded-lg px-3 text-base" />
          <span className="block text-right text-[10px] font-normal text-muted-foreground"><Numeral>{chamada.trim().length}</Numeral> / <Numeral>{LIMITES_VITRINE.chamada}</Numeral></span></label>
        <label className="block text-xs font-bold">Diferencial (o que a clínica faz de diferente)
          <textarea value={diferencial} onChange={(e) => setDiferencial(e.target.value)} rows={4} maxLength={LIMITES_VITRINE.diferencial + 1} data-testid="vitrine-diferencial-campo" className="field-engraved mt-1 w-full rounded-lg px-3 py-2 text-base" />
          <span className="block text-right text-[10px] font-normal text-muted-foreground"><Numeral>{diferencial.trim().length}</Numeral> / <Numeral>{LIMITES_VITRINE.diferencial}</Numeral></span></label>
        <label className="block text-xs font-bold">Destaques (um por linha, até {LIMITES_VITRINE.destaques})
          <textarea value={destaquesTexto} onChange={(e) => setDestaquesTexto(e.target.value)} rows={4} data-testid="vitrine-destaques-campo" className="field-engraved mt-1 w-full rounded-lg px-3 py-2 text-base" />
          <span className="block text-right text-[10px] font-normal text-muted-foreground"><Numeral>{destaquesDoTexto(destaquesTexto).length}</Numeral> / <Numeral>{LIMITES_VITRINE.destaques}</Numeral></span></label>
        <label className="block text-xs font-bold">Sobre a clínica (opcional)
          <textarea value={sobre} onChange={(e) => setSobre(e.target.value)} rows={5} maxLength={LIMITES_VITRINE.sobre + 1} data-testid="vitrine-sobre-campo" className="field-engraved mt-1 w-full rounded-lg px-3 py-2 text-base" />
          <span className="block text-right text-[10px] font-normal text-muted-foreground"><Numeral>{sobre.trim().length}</Numeral> / <Numeral>{LIMITES_VITRINE.sobre}</Numeral></span></label>
        <div className="space-y-1.5"><p className="text-xs font-bold">Situação da vitrine</p>
          <Chave rotulo="Situação da vitrine" ligado={publicada} onLigar={() => setPublicada(true)} onDesligar={() => setPublicada(false)} desabilitado={ocupado} testid="vitrine-publicada"
            textoLigado="Publicada" textoDesligado="Rascunho" /></div>

        <div role="status" aria-live="polite" className={`min-h-[20px] text-sm ${erro || errosLocais.length ? "text-red-600" : ""}`} data-testid="vitrine-mensagem">
          {erro || (alterado && errosLocais[0]) || ok}</div>
        <button type="button" onClick={() => void salvar()} disabled={ocupado || !alterado || errosLocais.length > 0} data-testid="vitrine-salvar"
          className="btn-3d min-h-[44px] w-full px-4 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">{ocupado ? "Salvando…" : "Salvar vitrine"}</button>
      </section>
    </div>
  );
}
