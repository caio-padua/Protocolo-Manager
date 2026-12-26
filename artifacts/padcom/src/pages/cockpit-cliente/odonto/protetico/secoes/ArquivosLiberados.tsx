// Arquivos liberados ao laboratório: só aparece o que a clínica ou o cliente liberou AGORA e enquanto o vínculo com a clínica estiver ativo.
// O servidor confere a cada leitura; retirada da liberação some daqui na próxima atualização. O laboratório vê a referência do cliente, nunca o nome.
import { useCallback, useEffect, useState } from "react";
import { Download, FolderOpen, Loader2 } from "lucide-react";
import { collabAuthHeaders } from "@/lib/collab-auth";
import { Aviso, Cartao, Vazio, type SecaoProps } from "../proteticoUi";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
interface Liberado { id: number; clienteRef: string; clinicaNome: string; rotulo: string; nome: string; dataExame: string | null; bytes: number; liberadoEm: string }
const dataBR = (iso: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "sem data");
const tamanho = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function ArquivosLiberados(_: SecaoProps) {
  const [lista, setLista] = useState<Liberado[] | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<number | null>(null);
  const carregar = useCallback(async () => {
    try {
      const r = await fetch(`${BASE}/api/protetico/arquivos-liberados`, { headers: collabAuthHeaders() }); const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Não consegui ler os arquivos liberados.");
      setLista(d.arquivos); setErro(null);
    } catch (e) { setErro((e as Error).message); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  const baixar = async (a: Liberado) => {
    setBaixando(a.id); setErro(null);
    try {
      const r = await fetch(`${BASE}/api/protetico/arquivos-liberados/${a.id}/arquivo`, { headers: collabAuthHeaders() });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || "Arquivo indisponível: a liberação pode ter sido retirada."); }
      const url = URL.createObjectURL(await r.blob()); const l = document.createElement("a"); l.href = url; l.download = a.nome; l.click(); URL.revokeObjectURL(url);
    } catch (e) { setErro((e as Error).message); void carregar(); } finally { setBaixando(null); }
  };
  return (
    <div className="flex flex-col gap-3" data-testid="secao-arquivos-liberados">
      <div><p className="text-[10px] font-black uppercase tracking-[0.2em] text-primary">Fotos, escaneamentos e radiografias</p>
        <h2 className="text-2xl font-extrabold" style={{ fontFamily: "var(--app-font-display)" }}>Arquivos liberados</h2>
        <p className="text-sm text-muted-foreground">Só aparece o que o cliente ou a clínica liberou para este laboratório. Se a liberação for retirada, o arquivo some.</p></div>
      <Aviso msg={erro} />
      <Cartao titulo={`Liberados (${lista?.length ?? 0})`} icone={<FolderOpen className="h-3.5 w-3.5" />} acao={<button type="button" className="btn-3d-soft px-2 py-1 text-[11px] font-black uppercase" onClick={() => void carregar()}>Atualizar</button>}>
        {lista === null && !erro ? <Vazio>Carregando…</Vazio> : lista && lista.length === 0 ? <Vazio>Nenhum arquivo liberado para este laboratório.</Vazio> : (
          <ul className="grid gap-2">
            {(lista ?? []).map((a) => (
              <li key={a.id} data-testid={`arquivo-liberado-${a.id}`} className="concave-3d flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                <span><strong className="block text-sm">{a.rotulo}</strong><small className="text-muted-foreground">{a.clienteRef} · {a.clinicaNome} · {dataBR(a.dataExame)} · {tamanho(a.bytes)}</small></span>
                <button type="button" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-[11px] font-black uppercase" disabled={baixando !== null} onClick={() => void baixar(a)}>
                  {baixando === a.id ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <Download className="h-3 w-3" aria-hidden="true" />}Baixar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
