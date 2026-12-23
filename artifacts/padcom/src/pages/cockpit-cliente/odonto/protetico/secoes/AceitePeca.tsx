// Aceite da peça pelo protético (trava da etapa de aprovação). A linha enviada é a Linha Única de ESTUDO sintética; o servidor recalcula a conferência.
// Aceitar com falha mecânica é recusado pelo servidor; o que não foi medido fica gravado junto do aceite.
import { useCallback, useRef, useState } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { CasoLinha } from "@workspace/linha-unica";
import { LinhaUnicaPainel } from "../../linha/LinhaUnicaPainel";
import { registrarAceitePeca, type CasoProtetico } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, useAcao } from "../proteticoUi";

export function AceitePeca({ caso, somenteLeitura, empresaRef }: { caso: CasoProtetico; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const linha = useRef<CasoLinha | null>(null);
  const [motivo, setMotivo] = useState("");
  const [ok, setOk] = useState<string | null>(null);
  const aoMudar = useCallback((c: CasoLinha) => { linha.current = c; }, []);
  if (!caso.aceite) return null; // etapa que não pede aceite (ou servidor antigo sem o campo)
  const pendente = caso.aceite === "pendente";
  const aceitar = async () => {
    if (!linha.current) return;
    setOk(null);
    const feito = await acao.rodar(() => registrarAceitePeca(caso.id, { decisao: "aceita", caso: linha.current, nota: motivo.trim() || undefined }));
    if (feito) setOk("Aceite registrado. O servidor recalculou a conferência; o que não foi medido ficou gravado junto.");
  };
  const recusar = async () => {
    setOk(null);
    const feito = await acao.rodar(() => registrarAceitePeca(caso.id, { decisao: "recusada", nota: motivo.trim() }));
    if (feito) { setOk("Recusa registrada. O caso não avança até um novo aceite."); setMotivo(""); }
  };
  return (
    <Cartao titulo="Aceite da peça" testid="aceite-peca">
      <p data-testid="aceite-situacao" data-estado={caso.aceite} className={`concave-3d flex items-center gap-2 px-2 py-1.5 text-xs font-bold ${pendente ? "text-amber-700" : "text-emerald-700"}`}>
        {pendente ? <ShieldAlert className="h-4 w-4 shrink-0" /> : <CheckCircle2 className="h-4 w-4 shrink-0" />}
        {pendente ? "Pendente: o protético ainda não aceitou a peça. O caso só avança depois do aceite." : "Aceito: o protético aceitou a peça. Uma recusa nova revoga o aceite."}
      </p>
      <p className="text-[11px] text-muted-foreground">Linha única de estudo (caso sintético). A trava é mecânica e humana: linha com falha mecânica não é aceita; itens não medidos ficam registrados no aceite.</p>
      <LinhaUnicaPainel aoMudar={aoMudar} />
      <label className="text-[10px] font-black uppercase tracking-wider">Motivo ou observação
        <textarea data-testid="aceite-motivo" className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="aceitar-peca" className="btn-3d px-3 py-2 text-xs font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura} onClick={() => void aceitar()}>Aceitar peça</button>
        <button type="button" data-testid="recusar-peca" className="btn-3d-soft px-3 py-2 text-xs font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura || motivo.trim() === ""} onClick={() => void recusar()}>Recusar peça</button>
      </div>
      {motivo.trim() === "" && <p className="text-[11px] text-muted-foreground">Para recusar, escreva o motivo.</p>}
      {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
      <Aviso msg={acao.msg} />
      {ok && <p role="status" data-testid="aceite-ok" className="text-[11px] font-bold text-emerald-700">{ok}</p>}
    </Cartao>
  );
}
