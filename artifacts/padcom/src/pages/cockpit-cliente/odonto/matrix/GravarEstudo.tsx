// Gravar e carregar o ESTUDO do MATRIX (lentes e implantes de estudo) do cliente aberto. Cada gravação é uma versão nova; nada é apagado.
// Lei do lugar fixo: os três controles ficam sempre no mesmo lugar (desabilitados quando não servem). Sem cobrança, sem envio.
import { useCallback, useEffect, useState } from "react";
import type { BufferGeometry } from "three";
import type { Draft } from "@/motor-dresteves/components/odontogram/piece-state";
import type { PlacedImplant } from "@/motor-dresteves/lib/implants";
import { chaveDaArcada, dataBR, estudoVazio, gravarEstudo, listarEstudos, montarEstudo, useClienteOdonto, type VersaoGravada } from "./estudoGravado";

const botao = "btn-3d-soft px-2 py-1 text-xs disabled:opacity-100 disabled:cursor-not-allowed";
type Props = {
  superior?: BufferGeometry; inferior?: BufferGeometry;
  rascunhos: Record<string, Draft>; implantes: Record<number, PlacedImplant>;
  aoCarregar: (rascunhos: Record<string, Draft>, implantes: Record<number, PlacedImplant>) => void;
};

export function GravarEstudo({ superior, inferior, rascunhos, implantes, aoCarregar }: Props) {
  const cliente = useClienteOdonto();
  const [chave, setChave] = useState<string | null>(null);
  const [versoes, setVersoes] = useState<VersaoGravada[]>([]);
  const [escolhida, escolher] = useState(0);
  const [ocupado, ocupar] = useState(false);
  const [aviso, avisar] = useState<{ ok: boolean; texto: string } | null>(null);

  const recarregar = useCallback(async (c: number, k: string) => {
    try { const l = await listarEstudos(c, k); setVersoes(l); escolher(l[0]?.versao ?? 0); }
    catch (e) { setVersoes([]); avisar({ ok: false, texto: `Não consegui ler os estudos gravados: ${(e as Error).message}` }); }
  }, []);
  useEffect(() => {
    let vivo = true; setChave(null); setVersoes([]); escolher(0);
    if (cliente === null) return;
    chaveDaArcada(superior, inferior).then((k) => { if (vivo) { setChave(k); void recarregar(cliente, k); } })
      .catch((e: Error) => { if (vivo) avisar({ ok: false, texto: e.message }); });
    return () => { vivo = false; };
  }, [cliente, superior, inferior, recarregar]);

  const estudo = montarEstudo(rascunhos, implantes);
  const gravar = async () => {
    if (cliente === null || chave === null || ocupado) return;
    ocupar(true); avisar(null);
    try {
      const r = await gravarEstudo(cliente, chave, estudo);
      avisar({ ok: true, texto: r.repetido ? `Já estava gravado como versão ${String(r.versao)}. Nada duplicado.` : `Estudo gravado como versão ${String(r.versao)}.` });
      await recarregar(cliente, chave);
    } catch (e) { avisar({ ok: false, texto: `Não gravou: ${(e as Error).message}` }); }
    finally { ocupar(false); }
  };
  const carregar = () => {
    const v = versoes.find((x) => x.versao === escolhida); if (!v) return;
    const imp: Record<number, PlacedImplant> = {};
    for (const [k, i] of Object.entries(v.payload.implantes)) imp[Number(k)] = i;
    aoCarregar(v.payload.rascunhos, imp);
    avisar({ ok: true, texto: `Versão ${String(v.versao)} carregada (${dataBR(v.criado_em)}). Para guardar de novo, grave: vira versão nova.` });
  };

  const semCliente = cliente === null;
  const motivo = semCliente ? "Abra o cliente para gravar." : chave === null ? "Identificando a arcada…" : null;
  return <span className="inline-flex flex-wrap items-center gap-1" data-testid="matrix-gravacao">
    <button type="button" data-testid="matrix-gravar-estudo" className={botao} disabled={motivo !== null || ocupado || estudoVazio(estudo)}
      title={motivo ?? (estudoVazio(estudo) ? "Nada para gravar ainda: crie uma lente ou um implante no estúdio." : "Grava uma versão nova deste estudo")} onClick={() => void gravar()}>
      {ocupado ? "Gravando…" : "Gravar estudo"}
    </button>
    <select aria-label="Versão gravada" data-testid="matrix-versao" className="bg-slate-900 p-1" value={escolhida} disabled={versoes.length === 0} onChange={(e) => escolher(Number(e.target.value))}>
      {versoes.length === 0 ? <option value={0}>Sem versões gravadas</option> : versoes.map((v) => <option key={v.id} value={v.versao}>Versão {v.versao} · {dataBR(v.criado_em)}</option>)}
    </select>
    <button type="button" data-testid="matrix-carregar-estudo" className={botao} disabled={versoes.length === 0} onClick={carregar}>Carregar versão</button>
    <span role="status" data-testid="matrix-gravacao-aviso" className={aviso ? (aviso.ok ? "text-emerald-300" : "text-red-300") : ""}>{aviso?.texto ?? ""}</span>
  </span>;
}
