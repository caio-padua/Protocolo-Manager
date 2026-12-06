import { useEffect, useState } from "react";
import { BOAS_PRATICAS, CAPACIDADES, CENARIOS, ETAPAS, PERGUNTAS, RISCOS } from "./dados";

const CHAVE = "b2g_respostas_advogado_v1";
type Resp = { feita: boolean; texto: string };
const Titulo = ({ children }: { children: string }) => (
  <div className="bevel-3d inline-block px-3 py-1 text-xs font-bold uppercase tracking-widest">{children}</div>
);

function lerRespostas(): Record<number, Resp> {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? "{}"); } catch { return {}; }
}

export default function B2G() {
  const [resp, setResp] = useState<Record<number, Resp>>({});
  useEffect(() => setResp(lerRespostas()), []);
  const gravar = (n: number, v: Resp) => {
    const novo = { ...resp, [n]: v };
    setResp(novo);
    try { localStorage.setItem(CHAVE, JSON.stringify(novo)); } catch { /* sem armazenamento: segue na tela */ }
  };
  const feitas = PERGUNTAS.filter((p) => resp[p.n]?.feita).length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-3 sm:p-6">
      <header className="panel-3d space-y-2 p-4">
        <h1 className="text-xl font-bold uppercase tracking-widest">B2G: venda para governo</h1>
        <p className="concave-3d px-3 py-2 text-sm font-semibold" role="note">
          LEMBRETE DO DR. CAIO: esta é uma frente de monetização grande. Ela está em planejamento e depende de advogado. Volte aqui antes de qualquer conversa com político ou prefeitura.
        </p>
        <p className="text-sm">Pré-análise elaborada pelo agente de programação. <b>Não é parecer jurídico.</b> Perguntas respondidas pelo advogado: <b>{feitas} de {PERGUNTAS.length}</b>.</p>
      </header>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Etapas">
        <Titulo>Etapas recomendadas</Titulo>
        {ETAPAS.map((e) => (
          <div key={e.n} className="concave-3d flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0"><b>{e.n}. {e.t}</b><br /><span className="text-xs">{e.p}</span></span>
            <span className="w-28 shrink-0 text-center text-xs font-bold uppercase">{e.s}</span>
          </div>
        ))}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Leis e riscos">
        <Titulo>Leis e riscos, do mais grave ao menos grave</Titulo>
        <p className="text-xs">Confiança: ALTA = norma conhecida e tema estabelecido. MÉDIA = norma real, aplicação ao caso é interpretação. VERIFICAR = o advogado precisa confirmar texto vigente.</p>
        {RISCOS.map((r) => (
          <article key={r.n} className="concave-3d space-y-1 px-3 py-2 text-sm">
            <div className="flex items-start justify-between gap-3">
              <b>{r.n}. {r.tema}</b>
              <span className="w-24 shrink-0 text-center text-xs font-bold uppercase">{r.conf}</span>
            </div>
            <div><b>Norma:</b> {r.norma}</div>
            <div><b>Pergunta:</b> {r.pergunta}</div>
          </article>
        ))}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Jurisprudência">
        <Titulo>Jurisprudência (decisões de tribunais)</Titulo>
        <p className="concave-3d px-3 py-2 text-sm" role="note">
          Nenhuma decisão foi pesquisada ainda. Eu não vou citar número de processo de memória, porque isso pode ser inventado. A pesquisa de jurisprudência fica para o advogado ou para uma tarefa própria, com fonte oficial dos tribunais (STF, STJ, TSE e Tribunal de Contas da União).
        </p>
        <div className="text-sm"><b>Temas a pesquisar:</b> conduta vedada em ano eleitoral (art. 73 da Lei 9.504/1997); direcionamento e conflito de interesse em licitação; improbidade por vantagem não financeira; contratação de serviço de saúde por município.</div>
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Cenários">
        <Titulo>Cenários e leitura preliminar de risco</Titulo>
        {CENARIOS.map(([l, t, r, o]) => (
          <div key={l} className="concave-3d flex items-start justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0"><b>{l}. {t}</b><br /><span className="text-xs">{o}</span></span>
            <span className="w-28 shrink-0 text-center text-xs font-bold uppercase">{r}</span>
          </div>
        ))}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Perguntas ao advogado">
        <Titulo>Perguntas para levar ao advogado</Titulo>
        <p className="text-xs">Marque como respondida e anote a resposta. O que você escreve fica salvo só neste navegador.</p>
        {PERGUNTAS.map((p) => {
          const r = resp[p.n] ?? { feita: false, texto: "" };
          return (
            <div key={p.n} className="concave-3d space-y-2 px-3 py-2 text-sm">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={r.feita} onChange={(e) => gravar(p.n, { ...r, feita: e.target.checked })} />
                <span><b>{p.n}. {p.q}</b> <span className="text-xs">({p.esp})</span></span>
              </label>
              <textarea className="field-engraved w-full p-2 text-sm" rows={2} maxLength={2000} aria-label={`Resposta do advogado à pergunta ${p.n}`}
                placeholder="Resposta do advogado" value={r.texto} onChange={(e) => gravar(p.n, { ...r, texto: e.target.value })} />
            </div>
          );
        })}
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Boas práticas">
        <Titulo>Boas práticas propostas (o advogado valida)</Titulo>
        <ol className="list-decimal space-y-1 pl-5 text-sm">{BOAS_PRATICAS.map((b) => <li key={b}>{b}</li>)}</ol>
      </section>

      <section className="panel-3d-sub space-y-2 p-4" aria-label="Capacidades do sistema">
        <Titulo>O que o PaxMed já tem e o que falta</Titulo>
        {CAPACIDADES.map(([t, ok]) => (
          <div key={t} className="concave-3d flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="min-w-0">{t}</span>
            <span className="w-28 shrink-0 text-center text-xs font-bold uppercase">{ok ? "Existe" : "Não existe"}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
