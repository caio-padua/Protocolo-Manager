import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BadgeCheck, ExternalLink, Instagram, MessageCircle, PhoneCall, Send, Smartphone } from "lucide-react";
import type { ComponentType } from "react";
import { Numeral } from "@/components/numeral/Numeral";
import { collabAuthHeaders } from "@/lib/collab-auth";
import {
  COR_ESTADO, ROTULO_ESTADO, usaNumero, valorDoCampo,
  type Canal, type CanalDto, type ComunicacaoDto,
} from "@/lib/empresa-comunicacao";

// Cadastro da empresa > aba "Comunicação": os canais OFICIAIS da empresa (nome + número/usuário + estado de conexão).
// O canal pertence à empresa, nunca a um cadastro de cliente. As credenciais técnicas (token da Meta, Twilio, bot do Telegram)
// continuam sendo campos do formulário da empresa; entram aqui por "credenciais" e só mudaram de aba.
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const API = `${BASE}/api`;
const J = { "Content-Type": "application/json" };

interface Visual {
  titulo: string; subtitulo: string; Icone: ComponentType<{ className?: string }>;
  rotuloCampo: string; exemplo: string; dica: string;
  atalho?: { href: string; texto: string };
}
const VISUAL: Record<Canal, Visual> = {
  whatsapp_meta: {
    titulo: "Verificado pela Meta", subtitulo: "WhatsApp Business oficial", Icone: BadgeCheck,
    rotuloCampo: "Número do WhatsApp", exemplo: "(11) 97715-4000",
    dica: "Número aprovado pela Meta. Pode ser o mesmo aparelho do WhatsApp por API.",
  },
  whatsapp_api: {
    titulo: "Por API (QR Code)", subtitulo: "WhatsApp conectado pelo aparelho", Icone: Smartphone,
    rotuloCampo: "Número do WhatsApp", exemplo: "(11) 97715-4000",
    dica: "Usado enquanto a verificação da Meta não termina. A conexão é feita lendo o QR Code.",
    atalho: { href: `${BASE}/comunicacao/whatsapp-qr`, texto: "Abrir WhatsApp por API" },
  },
  telegram: {
    titulo: "Telegram", subtitulo: "Bot da empresa", Icone: Send,
    rotuloCampo: "Usuário do bot", exemplo: "@institutopadua_bot",
    dica: "O usuário (@) do bot que atende os clientes desta empresa.",
    atalho: { href: `${BASE}/central-telegram`, texto: "Abrir central do Telegram" },
  },
  instagram: {
    titulo: "Instagram", subtitulo: "Mensagens e comentários", Icone: Instagram,
    rotuloCampo: "Usuário do Instagram", exemplo: "@institutopadua",
    dica: "A conta é conectada pelo funil do Instagram; aqui fica o nome oficial.",
    atalho: { href: `${BASE}/comunicacao/central-atendimento`, texto: "Abrir funil do Instagram" },
  },
  telefone_voz: {
    titulo: "Telefone e ligações", subtitulo: "Ligações pelo Twilio (em breve)", Icone: PhoneCall,
    rotuloCampo: "Número de voz", exemplo: "(11) 3105-4025",
    dica: "Já fica cadastrado. As ligações feitas e recebidas pelo sistema serão construídas depois.",
  },
};

function Chave({ ligado, onChange, testid, desabilitado }: { ligado: boolean; onChange: (v: boolean) => void; testid: string; desabilitado: boolean }) {
  // Ligado = saliente, desligado = côncavo; sempre os dois botões nos mesmos lugares (lei do lugar fixo).
  return (
    <div role="group" aria-label="Canal ligado ou desligado" className="grid grid-cols-2 gap-2" data-testid={testid}>
      <button type="button" aria-pressed={ligado} disabled={desabilitado} onClick={() => onChange(true)} data-testid={`${testid}-ligado`}
        className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${ligado ? "btn-3d" : "btn-3d-soft"}`}>Ligado</button>
      <button type="button" aria-pressed={!ligado} disabled={desabilitado} onClick={() => onChange(false)} data-testid={`${testid}-desligado`}
        className={`min-h-[44px] rounded-lg px-3 text-[10px] font-black uppercase tracking-widest ${!ligado ? "btn-3d" : "btn-3d-soft"}`}>Desligado</button>
    </div>
  );
}

function Led({ canal }: { canal: CanalDto }) {
  const cor = COR_ESTADO[canal.conexao.estado];
  const cls = cor === "verde" ? "paxter-led paxter-led-green paxter-led-on" : cor === "ambar" ? "paxter-led paxter-led-amber paxter-led-breathe" : "paxter-led paxter-led-off";
  return <span aria-hidden className={cls} />;
}

interface Rascunho { nome: string; ident: string; ativo: boolean; obs: string }
const doCanal = (c: CanalDto): Rascunho => ({ nome: c.nomeAutomatico ? "" : c.nomeExibicao, ident: valorDoCampo(c.canal, c.identificador), ativo: c.ativo, obs: c.observacao });
const semEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") e.preventDefault(); }; // não deixa o Enter salvar a empresa inteira

function CartaoCanal({ empresaId, empresaNome, canal, credenciais, aoSalvar }: {
  empresaId: number; empresaNome: string; canal: CanalDto; credenciais?: ReactNode; aoSalvar: (d: ComunicacaoDto) => void;
}) {
  const v = VISUAL[canal.canal];
  const [r, setR] = useState<Rascunho>(() => doCanal(canal));
  const [erro, setErro] = useState(""); const [ok, setOk] = useState(""); const [ocupado, setOcupado] = useState(false);
  const base = doCanal(canal);
  const alterado = r.nome !== base.nome || r.ident !== base.ident || r.ativo !== base.ativo || r.obs !== base.obs;
  const baseChave = `${canal.atualizadoEm}|${canal.identificador}|${canal.ativo}|${canal.nomeExibicao}|${canal.observacao}`;
  useEffect(() => { setR(doCanal(canal)); }, [baseChave]); // eslint-disable-line react-hooks/exhaustive-deps

  async function salvar() {
    if (ocupado) return;
    setOcupado(true); setErro(""); setOk("");
    try {
      const resp = await fetch(`${API}/empresas/${empresaId}/comunicacao/${canal.canal}`, {
        method: "PUT", headers: collabAuthHeaders(J),
        body: JSON.stringify({ nomeExibicao: r.nome, identificador: r.ident, ativo: r.ativo, observacao: r.obs }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) { setErro(j.error ?? "Não foi possível salvar."); return; }
      aoSalvar(j as ComunicacaoDto); setOk("Canal salvo.");
    } catch { setErro("Sem conexão com o servidor. Nada foi salvo."); } finally { setOcupado(false); }
  }

  const t = `canal-${canal.canal}`;
  const Icone = v.Icone;
  return (
    <section className="panel-3d-sub space-y-3 rounded-xl p-4" aria-label={`${v.titulo}`} data-testid={t} data-estado={canal.conexao.estado} data-ativo={r.ativo}>
      <header className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3">
        <span className="bevel-3d grid h-10 w-10 place-items-center rounded-lg"><Icone className="h-5 w-5" /></span>
        <div className="min-w-0">
          <h3 className="m-0 truncate text-sm font-black uppercase tracking-wide">{v.titulo}</h3>
          <p className="m-0 truncate text-[11px] text-muted-foreground">{v.subtitulo}</p>
        </div>
        <span className="concave-3d inline-flex items-center gap-2 rounded-lg px-2 py-1 text-[10px] font-black uppercase tracking-widest" data-testid={`${t}-estado`}>
          <Led canal={canal} />{ROTULO_ESTADO[canal.conexao.estado]}
        </span>
      </header>
      <p className="m-0 text-[11px] text-muted-foreground" data-testid={`${t}-detalhe`}>{canal.conexao.detalhe}</p>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block text-xs font-bold">Nome que aparece
          <input value={r.nome} onChange={(e) => setR({ ...r, nome: e.target.value })} onKeyDown={semEnter} maxLength={80} placeholder={empresaNome}
            data-testid={`${t}-nome`} className="field-engraved mt-1 min-h-[44px] w-full rounded-lg px-3 text-base" />
          <span className="block text-[10px] font-normal text-muted-foreground">{r.nome.trim() ? "Nome escolhido para este canal." : "Automático: segue o nome da empresa."}</span>
        </label>
        <label className="block text-xs font-bold">{v.rotuloCampo}
          <input value={r.ident} onChange={(e) => setR({ ...r, ident: e.target.value })} onKeyDown={semEnter} placeholder={v.exemplo}
            inputMode={usaNumero(canal.canal) ? "tel" : "text"} autoComplete="off" data-testid={`${t}-identificador`} className="field-engraved mt-1 min-h-[44px] w-full rounded-lg px-3 font-mono text-base" />
          <span className="block text-[10px] font-normal text-muted-foreground">{v.dica}</span>
        </label>
      </div>
      <label className="block text-xs font-bold">Observação (opcional)
        <input value={r.obs} onChange={(e) => setR({ ...r, obs: e.target.value })} onKeyDown={semEnter} maxLength={300}
          data-testid={`${t}-observacao`} className="field-engraved mt-1 min-h-[44px] w-full rounded-lg px-3 text-base" />
      </label>

      <Chave ligado={r.ativo} onChange={(a) => setR({ ...r, ativo: a })} testid={`${t}-chave`} desabilitado={ocupado} />

      {credenciais && (
        <details className="concave-3d rounded-lg p-3" data-testid={`${t}-credenciais`}>
          <summary className="cursor-pointer text-[10px] font-black uppercase tracking-widest">Credenciais técnicas</summary>
          <div className="mt-3 space-y-3">{credenciais}</div>
        </details>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_11rem] items-center gap-3">
        <div role="status" aria-live="polite" className={`min-h-[20px] text-xs ${erro ? "text-red-600" : ""}`} data-testid={`${t}-mensagem`}>{erro || ok}</div>
        <button type="button" onClick={() => void salvar()} disabled={ocupado || !alterado} data-testid={`${t}-salvar`}
          className="btn-3d min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest disabled:opacity-50">{ocupado ? "Salvando…" : "Salvar canal"}</button>
      </div>
      {v.atalho && (
        <a href={v.atalho.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold underline" data-testid={`${t}-atalho`}>
          <ExternalLink className="h-3 w-3" />{v.atalho.texto}
        </a>
      )}
    </section>
  );
}

/** Visão geral: um bloco por canal, com LED e o número, para ver tudo num relance. */
function VisaoGeral({ d }: { d: ComunicacaoDto }) {
  return (
    <ul className="m-0 grid list-none grid-cols-2 gap-2 p-0 md:grid-cols-5" aria-label="Visão geral dos canais" data-testid="comunicacao-visao">
      {d.canais.map((c) => {
        const v = VISUAL[c.canal];
        return (
          <li key={c.canal} className="concave-3d rounded-lg p-2" data-testid={`visao-${c.canal}`} data-estado={c.conexao.estado}>
            <p className="m-0 flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest"><Led canal={c} />{c.canal.startsWith("whatsapp") ? `WhatsApp ${c.canal === "whatsapp_meta" ? "Meta" : "API"}` : v.titulo.split(" ")[0]}</p>
            <p className="m-0 mt-1 truncate font-mono text-[11px]">{c.identificador ? <Numeral>{valorDoCampo(c.canal, c.identificador)}</Numeral> : <span className="text-muted-foreground">sem cadastro</span>}</p>
            <p className="m-0 text-[9px] uppercase text-muted-foreground">{c.ativo ? ROTULO_ESTADO[c.conexao.estado] : "Desligado"}</p>
          </li>
        );
      })}
    </ul>
  );
}

export function ComunicacaoEmpresaAba({ empresaId, credenciais }: { empresaId: number; credenciais?: Partial<Record<Canal, ReactNode>> }) {
  const [d, setD] = useState<ComunicacaoDto | null>(null);
  const [erro, setErro] = useState("");
  const corrida = useRef(0);
  const carregar = useCallback(async () => {
    const minha = ++corrida.current;
    try {
      const r = await fetch(`${API}/empresas/${empresaId}/comunicacao`, { headers: collabAuthHeaders() });
      const j = await r.json().catch(() => ({}));
      if (minha !== corrida.current) return;
      if (!r.ok) { setD(null); setErro(j.error ?? "Não foi possível carregar a comunicação."); return; }
      setD(j as ComunicacaoDto); setErro("");
    } catch { if (minha === corrida.current) setErro("Sem conexão com o servidor. Tente novamente."); }
  }, [empresaId]);
  useEffect(() => { void carregar(); return () => { corrida.current += 1; }; }, [carregar]);

  if (!d) return (
    <div className="space-y-3" data-testid="comunicacao-aba">
      <p role={erro ? "alert" : "status"} className={`concave-3d rounded-lg p-4 text-sm ${erro ? "text-red-600" : ""}`}>{erro || "Carregando a comunicação…"}</p>
      {erro && <button type="button" onClick={() => void carregar()} className="btn-3d-soft min-h-[44px] px-4 text-[10px] font-black uppercase tracking-widest">Tentar novamente</button>}
    </div>);

  const por = (c: Canal) => d.canais.find((x) => x.canal === c)!;
  const cartao = (c: Canal) => <CartaoCanal key={c} empresaId={empresaId} empresaNome={d.empresaNome} canal={por(c)} credenciais={credenciais?.[c]} aoSalvar={setD} />;

  return (
    <div className="mx-auto max-w-5xl space-y-5" data-testid="comunicacao-aba">
      <header className="space-y-1">
        <p className="bevel-3d inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Comunicação de {d.empresaNome}</p>
        <p className="m-0 text-xs text-muted-foreground">Os canais oficiais pertencem à empresa, não a um cadastro de cliente. O telefone do cliente é outro assunto: ele pode ter vários e nenhum precisa ser o da empresa.</p>
      </header>

      <VisaoGeral d={d} />

      <div className="space-y-3">
        <h2 className="bevel-3d m-0 inline-flex items-center gap-2 rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest"><MessageCircle className="h-3.5 w-3.5" />WhatsApp</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{cartao("whatsapp_meta")}{cartao("whatsapp_api")}</div>
      </div>

      <div className="space-y-3">
        <h2 className="bevel-3d m-0 inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Redes e mensagens</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{cartao("telegram")}{cartao("instagram")}</div>
      </div>

      <div className="space-y-3">
        <h2 className="bevel-3d m-0 inline-block rounded px-2 py-1 text-[10px] font-black uppercase tracking-widest">Voz</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{cartao("telefone_voz")}</div>
      </div>
    </div>
  );
}
