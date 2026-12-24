// Aceite da peça pelo protético (trava da etapa de aprovação). A linha enviada é a Linha Única de ESTUDO sintética; o servidor recalcula a conferência.
// Aceitar com falha mecânica é recusado pelo servidor; o que não foi medido fica gravado junto do aceite.
// PX-ODONTO-08 (E1): quando a ordem veio da clínica com peças por dente, aparece UMA LINHA POR DENTE (versão, arquivo, situação) e cada dente é aceito
// ou recusado na versão e no arquivo que a tela mostra; o servidor confere os dois contra a peça ativa (duas abas, versão velha: recusado).
import { useCallback, useRef, useState } from "react";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { CasoLinha } from "@workspace/linha-unica";
import { LinhaUnicaPainel } from "../../linha/LinhaUnicaPainel";
import { registrarAceitePeca, useSituacaoAceite, type CasoProtetico, type EstadoPecaAceite, type PecaAceite } from "../proteticoApi";
import { Aviso, Cartao, SOMENTE_LEITURA_TEXTO, useAcao } from "../proteticoUi";

export const ROTULO_ESTADO_PECA: Record<EstadoPecaAceite, string> = {
  pendente: "Pendente: ainda sem aceite", aceito: "Aceito nesta versão e neste arquivo", recusada: "Recusada nesta versão",
  obsoleto: "Obsoleto: chegou versão nova, aceite de novo", validacao_falhou: "Conferência mecânica falhou", dependencia_mudou: "Dente vizinho mudou: aceite de novo",
};

export function AceitePeca({ caso, somenteLeitura, empresaRef }: { caso: CasoProtetico; somenteLeitura: boolean; empresaRef: number | null }) {
  const acao = useAcao(empresaRef);
  const situacao = useSituacaoAceite(caso.id, empresaRef, caso.aceite === "pendente" || caso.aceite === "aceito").data;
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
  const aceitarDente = async (p: PecaAceite) => {
    if (!linha.current) return;
    setOk(null);
    const feito = await acao.rodar(() => registrarAceitePeca(caso.id, { decisao: "aceita", caso: linha.current, nota: motivo.trim() || undefined, fdi: p.fdi, versao: p.versao, sha256: p.sha256 }));
    if (feito) setOk(`Dente ${p.fdi}: aceite registrado na versão ${p.versao}. O servidor conferiu versão e arquivo contra a peça ativa.`);
  };
  const recusarDente = async (p: PecaAceite) => {
    setOk(null);
    const feito = await acao.rodar(() => registrarAceitePeca(caso.id, { decisao: "recusada", nota: motivo.trim(), fdi: p.fdi, versao: p.versao, sha256: p.sha256 }));
    if (feito) { setOk(`Dente ${p.fdi}: recusa registrada na versão ${p.versao}.`); setMotivo(""); }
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
      {situacao?.vinculado && (
        <section data-testid="pecas-por-dente" data-por-peca={situacao.porPeca ? "sim" : "nao"} className="space-y-1.5">
          <h4 className="text-[10px] font-black uppercase tracking-wider">Peças por dente{situacao.ordemRef ? ` · ordem ${situacao.ordemRef}` : ""}{situacao.clinicaNome ? ` · ${situacao.clinicaNome}` : ""}</h4>
          <p className="text-[11px] text-muted-foreground">Cada dente é aceito na versão e no arquivo mostrados aqui. Chegou versão nova do dente: o aceite anterior deixa de valer e o caso volta a esperar.</p>
          <table className="w-full text-xs">
            <thead><tr className="bg-muted/60 text-left text-[10px] font-black uppercase tracking-wider"><th className="px-2 py-1">Dente</th><th className="px-2 py-1">Versão</th><th className="px-2 py-1">Arquivo (início da impressão digital)</th><th className="px-2 py-1">Situação</th><th className="px-2 py-1">Ação</th></tr></thead>
            <tbody>
              {situacao.pecas.map((p) => (
                <tr key={p.fdi} data-testid={`peca-dente-${p.fdi}`} data-estado={p.estado} className="border-t border-border/50 align-top">
                  <td className="px-2 py-1.5 font-black">{p.fdi}{p.dependeDe.length > 0 && <span className="block text-[10px] font-normal text-muted-foreground">depende de {p.dependeDe.join(", ")}</span>}</td>
                  <td className="px-2 py-1.5">v{p.versao}</td>
                  <td className="px-2 py-1.5 font-mono text-[11px]" title={p.sha256}>{p.hashCurto}</td>
                  <td className={`px-2 py-1.5 font-bold ${p.estado === "aceito" ? "text-emerald-700" : p.estado === "pendente" ? "text-amber-700" : "text-red-700"}`}>{ROTULO_ESTADO_PECA[p.estado] ?? p.estado}</td>
                  <td className="px-2 py-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" data-testid={`aceitar-dente-${p.fdi}`} className="btn-3d px-2 py-1 text-[10px] font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura} onClick={() => void aceitarDente(p)}>Aceitar dente {p.fdi}</button>
                      <button type="button" data-testid={`recusar-dente-${p.fdi}`} className="btn-3d-soft px-2 py-1 text-[10px] font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura || motivo.trim() === ""} onClick={() => void recusarDente(p)}>Recusar dente {p.fdi}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p data-testid="pecas-contagem" className="text-[11px] font-bold">{situacao.pecas.filter((p) => p.valido).length} de {situacao.pecas.length} dentes aceitos na versão ativa.</p>
        </section>
      )}
      <LinhaUnicaPainel aoMudar={aoMudar} />
      <label className="text-[10px] font-black uppercase tracking-wider">Motivo ou observação
        <textarea data-testid="aceite-motivo" className="field-engraved mt-1 block w-full px-2 py-1.5 text-sm font-normal normal-case tracking-normal" rows={2} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      {situacao?.porPeca ? (
        <p data-testid="aceite-por-dente-aviso" className="text-[11px] text-muted-foreground">Nesta etapa o aceite é dente por dente: use os botões "Aceitar dente" e "Recusar dente" na tabela acima.</p>
      ) : <div className="flex flex-wrap gap-2">
        <button type="button" data-testid="aceitar-peca" className="btn-3d px-3 py-2 text-xs font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura} onClick={() => void aceitar()}>Aceitar peça</button>
        <button type="button" data-testid="recusar-peca" className="btn-3d-soft px-3 py-2 text-xs font-black uppercase disabled:opacity-60" disabled={acao.ocupado || somenteLeitura || motivo.trim() === ""} onClick={() => void recusar()}>Recusar peça</button>
      </div>}
      {motivo.trim() === "" && <p className="text-[11px] text-muted-foreground">Para recusar, escreva o motivo.</p>}
      {somenteLeitura && <p className="text-[11px] text-muted-foreground">{SOMENTE_LEITURA_TEXTO}</p>}
      <Aviso msg={acao.msg} />
      {ok && <p role="status" data-testid="aceite-ok" className="text-[11px] font-bold text-emerald-700">{ok}</p>}
    </Cartao>
  );
}
