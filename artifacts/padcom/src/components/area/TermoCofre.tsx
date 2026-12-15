import { useState } from "react";
import { Download, Loader2 } from "lucide-react";

// Termo de responsabilidade do cofre (texto montado no servidor, o mesmo que vai para o PDF assinado).
export type TermoCofreDados = { versao: string; titulo: string; clausulas: Array<{ numero: number; titulo: string; itens: string[] }>; fecho: string };
export type RegraCofre = {
  rigor: "nome" | "nome_cpf" | "completo"; origem: string;
  termo: TermoCofreDados | null; assinado: { id: number; aceitoEm: string } | null;
};
export const ROTULO_RIGOR = { nome: "NÍVEL 1 (somente o nome)", nome_cpf: "NÍVEL 2 (nome e CPF)", completo: "NÍVEL 3 (nome, CPF e nascimento)" } as const;

export async function baixarComCabecalho(url: string, cab: Record<string, string>, nome: string) {
  const r = await fetch(url, { headers: cab });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Não consegui baixar.");
  const b = await r.blob(); const a = document.createElement("a");
  a.href = URL.createObjectURL(b); a.download = nome; a.click(); URL.revokeObjectURL(a.href);
}

const brData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

/** Termo do nível vigente: já assinado (com download) ou para ler, aceitar e assinar digitando o nome. */
export function PainelTermo(p: {
  regra: RegraCofre; aceite: boolean; setAceite: (v: boolean) => void; assinatura: string; setAssinatura: (v: string) => void;
  urlPdf: (id: number) => string; cab: Record<string, string>;
}) {
  const [baixando, setBaixando] = useState(false);
  const [erro, setErro] = useState("");
  const { regra } = p;
  if (regra.assinado) {
    return (
      <div className="bevel-3d rounded-xl p-4 space-y-2">
        <p className="text-primary text-xs font-black uppercase tracking-widest">TERMO ASSINADO — {ROTULO_RIGOR[regra.rigor]}</p>
        <p className="text-[11px] text-muted-foreground">Assinado digitalmente em {brData(regra.assinado.aceitoEm)}. Vale para os próximos envios neste nível.</p>
        <button disabled={baixando} onClick={() => { setBaixando(true); setErro(""); baixarComCabecalho(p.urlPdf(regra.assinado!.id), p.cab, `TERMO COFRE ${regra.assinado!.id}.pdf`).catch((e: Error) => setErro(e.message)).finally(() => setBaixando(false)); }}
          className="btn-3d-soft h-10 px-4 text-[11px] font-black uppercase flex items-center gap-2">
          {baixando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} BAIXAR TERMO ASSINADO (PDF)
        </button>
        {erro && <p className="text-red-600 text-xs">{erro}</p>}
      </div>
    );
  }
  if (!regra.termo) return null;
  return (
    <div className="bevel-3d rounded-xl p-4 space-y-3">
      <p className="text-primary text-xs font-black uppercase tracking-widest">TERMO DE RESPONSABILIDADE — {ROTULO_RIGOR[regra.rigor]}</p>
      <div className="concave-3d rounded-lg p-3 max-h-64 overflow-y-auto space-y-2" style={{ touchAction: "pan-y" }}>
        <p className="text-[11px] font-black text-primary">{regra.termo.titulo}</p>
        {regra.termo.clausulas.map((c) => (
          <div key={c.numero} className="space-y-1">
            <p className="text-[11px] font-black text-primary">CLÁUSULA {c.numero} — {c.titulo}</p>
            {c.itens.map((i) => <p key={i} className="text-[11px] text-primary leading-snug">{i}</p>)}
          </div>
        ))}
        <p className="text-[11px] font-black text-primary">{regra.termo.fecho}</p>
      </div>
      <label className="flex gap-3 items-start cursor-pointer">
        <input type="checkbox" checked={p.aceite} onChange={(e) => p.setAceite(e.target.checked)} className="mt-0.5 h-5 w-5" />
        <span className="text-[11px] text-primary leading-snug">LI E ACEITO o termo acima, e me responsabilizo por enviar somente exames meus ou de quem represento legalmente.</span>
      </label>
      <div>
        <label className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground mb-1">ASSINATURA DIGITAL — DIGITE SEU NOME COMPLETO</label>
        <input value={p.assinatura} onChange={(e) => p.setAssinatura(e.target.value)} autoComplete="off" placeholder="Nome completo, como no cadastro"
          className="field-engraved w-full h-11 px-3 text-sm rounded-lg" />
      </div>
    </div>
  );
}
