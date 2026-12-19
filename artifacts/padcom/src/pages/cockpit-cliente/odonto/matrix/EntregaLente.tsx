// Entrega técnica da lente: baixar STL de revisão, conferir a malha, liberar ZIP ao protético. Só download local; nada é enviado.
// Cálculo e travas são os do motor (prepareReview / pendingReview). A tela é Paxter: botões em slots fixos (Lei do Lugar Fixo).
import { useEffect, useState } from "react";
import { reviewKey, type ReviewInput, type ReviewRequest, type ReviewResponse } from "@/motor-dresteves/lib/review-delivery";
import { baixarBytes, nomeSeguro, pendenciaDaEntrega } from "./estudioLogica";

type Registro = { chave: string; digest: string | null; confirmado: boolean; mensagem: string };

function Acoes({ entrada, chave }: { entrada: ReviewInput; chave: string }) {
  const [tarefa, setTarefa] = useState<ReviewRequest | null>(null);
  const [reg, setReg] = useState<Registro | null>(null);
  const r = reg?.chave === chave ? reg : null;
  const ocupado = tarefa !== null;
  const trava = pendenciaDaEntrega(entrada);
  const conferido = r?.digest ?? null;

  useEffect(() => {
    if (tarefa === null) return;
    let vivo = true;
    let worker: Worker | undefined;
    const fim = (resp: ReviewResponse) => {
      if (!vivo) return;
      vivo = false; clearTimeout(timer); worker?.terminate(); setTarefa(null);
      let mensagem: string; let digest: string | null = null;
      if ("error" in resp) mensagem = resp.error;
      else {
        digest = resp.digest;
        mensagem = resp.blocker ?? "Malha conferida. Revise o contorno cervical.";
        if (resp.bytes !== null) {
          const lab = tarefa.action.kind === "lab";
          try {
            baixarBytes(resp.bytes, `lente-${String(entrada.tooth)}-${nomeSeguro(entrada.version)}${lab ? "-protetico.zip" : "-revisao.stl"}`, lab ? "application/zip" : "model/stl");
            mensagem = lab ? "Download do pacote local solicitado." : "STL de revisão solicitado. " + mensagem;
          } catch { mensagem = "Falha ao iniciar o download local."; }
        }
      }
      setReg({ chave, digest, confirmado: false, mensagem });
    };
    const timer = setTimeout(() => fim({ error: "Verificação interrompida. Tente novamente." }), 45_000);
    try {
      worker = new Worker(new URL("../../../../motor-dresteves/lib/review-delivery.worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener("error", () => fim({ error: "Verificação interrompida. Tente novamente." }));
      worker.addEventListener("message", (e: MessageEvent<ReviewResponse>) => fim(e.data));
      worker.postMessage(tarefa);
    } catch { fim({ error: "Não foi possível iniciar a verificação." }); }
    return () => { vivo = false; clearTimeout(timer); worker?.terminate(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tarefa` carrega a entrada completa
  }, [tarefa]);

  return (
    <section aria-label="Entrega da lente" aria-busy={ocupado} className="grid gap-1.5 text-xs" data-testid="entrega">
      <div className="grid grid-cols-2 gap-1.5">
        <button type="button" data-testid="entrega-baixar" className="btn-3d-soft px-2 py-1.5" disabled={ocupado} onClick={() => setTarefa({ input: entrada, action: { kind: "review" } })}>Baixar para revisão</button>
        <button type="button" data-testid="entrega-conferir" className="btn-3d-soft px-2 py-1.5 disabled:opacity-60" disabled={ocupado} onClick={() => setTarefa({ input: entrada, action: { kind: "check" } })}>Conferir malha</button>
      </div>
      <p role="status" data-testid="entrega-status" className="concave-3d min-h-[2.5rem] px-2 py-1">{ocupado ? "Conferindo esta versão…" : (r?.mensagem ?? trava ?? "Confira a malha antes de liberar.")}</p>
      <label className={`concave-3d flex items-start gap-2 px-2 py-1 ${trava === null && conferido !== null ? "" : "invisible"}`}>
        <input type="checkbox" data-testid="entrega-confirma" checked={r?.confirmado === true} disabled={ocupado || trava !== null || conferido === null}
          onChange={(e) => reg && r && setReg({ ...reg, confirmado: e.currentTarget.checked })} />
        Revisei o dente (FDI), o encaixe e a margem estimada da lente {entrada.tooth} · {entrada.version}.
      </label>
      <button type="button" data-testid="entrega-liberar" className="btn-3d px-2 py-1.5 disabled:cursor-not-allowed disabled:opacity-50"
        disabled={ocupado || trava !== null || conferido === null || r?.confirmado !== true}
        onClick={() => { if (conferido !== null && r?.confirmado === true && trava === null) setTarefa({ input: entrada, action: { kind: "lab", confirmedDigest: conferido } }); }}>Liberar ao protético</button>
      <p className="px-1 opacity-80">O pacote ZIP traz STL, GLB colorido e JSON técnico. Só download neste aparelho: nada é enviado e nada é cobrado.</p>
    </section>
  );
}

export function EntregaLente({ entrada }: { entrada: ReviewInput }) {
  const chave = reviewKey(entrada);
  return <Acoes key={chave} entrada={entrada} chave={chave} />;
}
