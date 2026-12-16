import { useState } from "react";

// Termo + escolhas do PAX Member. Usado no link/terminal e no PAXCARE.
// Nenhuma resposta vem marcada: o titular precisa escolher cada item.
export type TermoDto = { versao: string; titulo: string; identificacao: [string, string][]; clausulas: string[]; declaracao: string; bases: string; pendencias: string[]; emissivel: boolean;
  anexo: { grupo: string; itens: { nome: string; cnpj: string; situacao: string; nota?: string }[] }[] };
export type EmpresaDto = { id: number; nome: string; razaoSocial: string | null; cnpj: string | null; solicitada: boolean };
export type Escolhas = { adesao?: "SIM" | "NAO"; vinculos: Record<string, "SIM" | "NAO">; reconhecimento?: "SIM" | "NAO"; ofertas?: "SIM" | "NAO"; canais: string[] };

const CANAIS = [["email", "E-mail"], ["whatsapp", "WhatsApp"], ["telegram", "Telegram"]] as const;

function Sim({ valor, onChange, nome }: { valor?: "SIM" | "NAO"; onChange: (v: "SIM" | "NAO") => void; nome: string }) {
  return (
    <div className="flex gap-2" role="radiogroup" aria-label={nome}>
      {(["SIM", "NAO"] as const).map((v) => (
        <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => onChange(v)}
          className={`${valor === v ? "bevel-3d" : "btn-3d-soft"} min-h-[44px] px-4 text-xs font-black uppercase tracking-widest`}>
          {v === "SIM" ? "SIM AUTORIZO" : "NÃO AUTORIZO"}
        </button>
      ))}
    </div>
  );
}

export function TermoEscolhas({ termo, empresas, valor, onChange, leu, onLeu }: { termo: TermoDto; empresas: EmpresaDto[]; valor: Escolhas; onChange: (e: Escolhas) => void; leu: boolean; onLeu: (b: boolean) => void }) {
  const [anexo, setAnexo] = useState(false);
  const sol = empresas.filter((e) => e.solicitada);
  return (
    <div className="space-y-4" data-testid="termo-escolhas">
      <section className="panel-3d rounded-xl overflow-hidden">
        <div className="login-card-topbar px-4 py-3"><h2 className="text-primary font-black text-sm uppercase tracking-wider">{termo.titulo}</h2><p className="text-[10px] text-muted-foreground">Versão {termo.versao}</p></div>
        <div className="p-4 space-y-3 text-sm">
          <table className="w-full text-xs"><tbody>
            {termo.identificacao.map(([k, v]) => <tr key={k} className="border-b border-border/40"><th className="text-left py-1 pr-2 font-black uppercase tracking-wider text-[10px] align-top w-40">{k}</th><td className="py-1 break-words">{v}</td></tr>)}
          </tbody></table>
          {termo.pendencias.length > 0 && <p className="concave-3d rounded-lg px-3 py-2 text-xs text-amber-700" role="status">Identificação incompleta (não emissível como termo real): {termo.pendencias.join(" ")}</p>}
          <div className="concave-3d rounded-lg p-3 max-h-[60vh] overflow-y-auto space-y-2" style={{ touchAction: "pan-y" }} tabIndex={0} role="region" aria-label="Texto do termo (role para ler tudo)" data-testid="termo-rolagem">
            {termo.clausulas.map((c, i) => c.startsWith("## ")
              ? <h3 key={i} className="font-black text-[11px] uppercase tracking-widest text-[#8A6D3B] pt-3 border-b border-[#B39865]/40">{c.slice(3)}</h3>
              : c.startsWith("!! ")
                ? <p key={i} className="leading-relaxed font-black text-[#1B2A41]">{c.slice(3)}</p>
                : <p key={i} className="leading-relaxed text-[13px]">{c}</p>)}
            <p className="font-bold pt-2">{termo.declaracao}</p>
          </div>
          <a href={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/pax-member/termo-vigente.pdf`} className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest inline-flex items-center" data-testid="baixar-termo">Baixar o termo em PDF</a>
          <p className="text-[11px] text-muted-foreground">{termo.bases}</p>
          <button type="button" onClick={() => setAnexo(!anexo)} aria-expanded={anexo} className="btn-3d-soft min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">{anexo ? "Fechar anexo de marcas" : "Abrir anexo de marcas"}</button>
          {anexo && <div className="concave-3d rounded-lg p-3 space-y-2 text-xs">
            <p className="font-bold">Lista informativa. Não autoriza nada e não é contratação.</p>
            {termo.anexo.map((g) => <div key={g.grupo}><p className="font-black uppercase tracking-wider text-[10px] mt-2">{g.grupo}</p>
              {g.itens.map((i) => <p key={i.nome} className="break-words">{i.nome} · CNPJ {i.cnpj} · {i.situacao}{i.nota ? ` · ${i.nota}` : ""}</p>)}</div>)}
          </div>}
        </div>
      </section>

      <label className="concave-3d rounded-lg px-4 py-3 flex items-start gap-3 text-sm min-h-[44px]">
        <input type="checkbox" checked={leu} onChange={(e) => onLeu(e.target.checked)} className="mt-1 w-5 h-5" />
        <span>Li o termo e o anexo e entendi que posso recusar sem prejuízo do meu atendimento.</span>
      </label>

      <section className="panel-3d rounded-xl p-4 space-y-4" aria-label="Suas escolhas">
        <h3 className="font-black text-xs uppercase tracking-widest">Quadro de decisões</h3>
        <div className="space-y-1"><p className="text-sm font-bold">Aderir gratuitamente ao PAX Member</p><Sim nome="Adesão" valor={valor.adesao} onChange={(v) => onChange({ ...valor, adesao: v })} /></div>
        {valor.adesao === "SIM" && <>
          {sol.map((e) => <div key={e.id} className="space-y-1"><p className="text-sm font-bold">Vínculo cadastral com {e.nome}{e.razaoSocial ? ` (${e.razaoSocial})` : ""}</p>
            <Sim nome={`Vínculo ${e.nome}`} valor={valor.vinculos[String(e.id)]} onChange={(v) => onChange({ ...valor, vinculos: { ...valor.vinculos, [String(e.id)]: v } })} /></div>)}
          {empresas.filter((e) => !e.solicitada).map((e) => <p key={e.id} className="text-xs text-muted-foreground">Vínculo com {e.nome}: NÃO SOLICITADO</p>)}
          <div className="space-y-1"><p className="text-sm font-bold">Reconhecimento na rede PAX: qualquer unidade PAX participante poderá confirmar que sou membro e minha elegibilidade a benefícios, quando eu pedir atendimento, informar meu CPF e provar minha identidade. Não informa clínica de origem nem dados de saúde.</p>
            <Sim nome="Reconhecimento na rede" valor={valor.reconhecimento} onChange={(v) => onChange({ ...valor, reconhecimento: v })} />
            <p className="text-[11px] text-muted-foreground">O vínculo com cada unidade é uma decisão separada, pedida por ela com finalidade identificada.</p></div>
          <div className="space-y-1"><p className="text-sm font-bold">Receber ofertas opcionais (nunca baseadas em saúde)</p><Sim nome="Ofertas" valor={valor.ofertas} onChange={(v) => onChange({ ...valor, ofertas: v, canais: v === "NAO" ? [] : valor.canais })} /></div>
          {valor.ofertas === "SIM" && <fieldset className="space-y-1"><legend className="text-sm font-bold">Canais permitidos para ofertas</legend>
            {CANAIS.map(([k, n]) => <label key={k} className="flex items-center gap-3 min-h-[44px] text-sm"><input type="checkbox" className="w-5 h-5" checked={valor.canais.includes(k)}
              onChange={(e) => onChange({ ...valor, canais: e.target.checked ? [...valor.canais, k] : valor.canais.filter((x) => x !== k) })} />{n}</label>)}</fieldset>}
        </>}
      </section>
    </div>
  );
}
export const escolhasParaApi = (e: Escolhas) => ({ adesao: e.adesao, vinculos: e.adesao === "SIM" ? e.vinculos : undefined, reconhecimento: e.adesao === "SIM" ? e.reconhecimento : undefined, ofertas: e.adesao === "SIM" ? e.ofertas : undefined, canais: e.canais });
