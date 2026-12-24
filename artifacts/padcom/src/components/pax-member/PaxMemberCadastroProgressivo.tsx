import { useCallback, useEffect, useState } from "react";

// PAX MEMBER > Cadastro progressivo (PM-MED-01). Uma seção por vez; só pede o que falta; nada vem marcado.
// Opções, unidades, finalidades e prazos vêm do servidor (catálogos no banco), nunca de constantes aqui.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const BASE = `${API}/area-paciente/pax-member/cadastro-progressivo`;

type Opc = { valor: string; rotulo: string };
type Campo = { chave: string; rotulo: string; unidadeBase: string; min: number; max: number; unidades: string[] };
type Fin = { chave: string; rotulo: string; descricao: string; campos: string[]; validadeMaxDias: number };
type Medida = { versao: number; valor: number; unidade: string; valorBase: number; data: string; origem: string };
type Aut = { id: number; empresaId: number; empresa: string; campo: string; estado: string; expiraEm: string; recibo: string };
type Vinc = { id: number; empresaId: number; empresa: string; status: string; versao: number };
export type Revisao = {
  secoes: { id: string; obrigatoria: boolean; completa: boolean; faltando: string[] }[];
  cadastro: { nome: string; cpfMascarado: string | null; nascimento: string | null; email: string; telefone: string; pais: string; endereco: string };
  contatos: { id: number; tipo: string; valor: string; mesmoCelular: boolean; verificado: boolean }[];
  preferencias: { nomeUso: string; idioma: string; canal: string; horario: string; modalidade: string; textoAmpliado: boolean; interesses: string[] };
  medidas: Record<string, Medida[]>; rascunhos: Record<string, { dados: Record<string, string> }>;
  catalogos: { idioma: Opc[]; canal: Opc[]; horario: Opc[]; modalidade: Opc[]; interesse: Opc[]; campos: Campo[]; finalidades: Fin[] };
  vinculos: Vinc[]; autorizacoes: Aut[]; recusas: { empresaId: number; finalidade: string; campos: string[]; recibo: string }[];
};
const TITULOS: Record<string, string> = { identificacao: "Identificação", contatos: "Contatos extras", localizacao: "Onde você está", preferencias: "Preferências de atendimento", medidas: "Altura, peso e cintura", autorizacao: "O que cada clínica pode ler" };
const FALTA: Record<string, string> = { nome: "nome", cpf: "CPF", nascimento: "nascimento", contato: "um contato", contato_adicional: "nenhum contato extra", pais: "país", endereco: "endereço", idioma: "idioma", canal: "canal", horario: "horário", modalidade: "modalidade", altura: "altura", peso: "peso", cintura: "cintura" };
const TIPOS: Opc[] = [{ valor: "email", rotulo: "E-mail secundário" }, { valor: "celular", rotulo: "Celular" }, { valor: "whatsapp", rotulo: "WhatsApp" }, { valor: "fixo", rotulo: "Telefone fixo" }];
const dataBR = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d);
const ESTADO: Record<string, string> = { ativa: "Ativa", revogada: "Revogada", expirada: "Expirada", dado_mudou: "Dado mudou: peça novo aceite" };

/** Tela pura: recebe dados e ações; não faz requisição (por isso serve também para a prévia estática). */
export function CadastroProgressivoView({ r, secao, setSecao, msg, erro, ocupado, acoes }: {
  r: Revisao; secao: string; setSecao: (s: string) => void; msg: string; erro: string; ocupado: boolean;
  acoes: {
    addContato: (tipo: string, valor: string, mesmo: boolean) => void; rmContato: (id: number) => void;
    salvarPref: (p: Revisao["preferencias"]) => void; salvarMedida: (campo: string, valor: string, unidade: string, data: string) => void;
    conceder: (v: Vinc, fin: Fin, aceitos: string[]) => void; revogar: (id: number) => void; revogarVinculo: (id: number) => void; rascunho: (secao: string, dados: Record<string, string>) => void;
  } | null;
}) {
  const [tipo, setTipo] = useState("email"); const [valor, setValor] = useState(""); const [mesmo, setMesmo] = useState(false);
  const [pref, setPref] = useState(r.preferencias);
  const [mc, setMc] = useState(r.rascunhos["medidas"]?.dados ?? { campo: "", valor: "", unidade: "", data: "" });
  const [aceitos, setAceitos] = useState<Record<string, string[]>>({});
  useEffect(() => setPref(r.preferencias), [r.preferencias]);
  const cat = r.catalogos; const fin = cat.finalidades[0];
  const campoSel = cat.campos.find((c) => c.chave === mc.campo);
  const ordem = ["identificacao", "contatos", "localizacao", "preferencias", "medidas", "autorizacao"];
  const sel = (g: Opc[], v: string, f: (v: string) => void, rot: string) => (
    <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">{rot}</span>
      <select value={v} onChange={(e) => f(e.target.value)} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent"><option value="">Prefiro não informar</option>{g.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}</select></label>);
  const falta = (id: string) => r.secoes.find((s) => s.id === id)?.faltando ?? [];

  return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="pm-cadastro-progressivo" aria-label="Cadastro progressivo PAX Member">
      <div className="login-card-topbar px-4 py-3"><p className="text-accent text-[9px] font-black uppercase tracking-widest">PAX MEMBER</p>
        <h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Seu cadastro, uma etapa por vez</h2></div>
      <div className="p-4 space-y-3">
        <div role="status" aria-live="polite" className="text-sm min-h-[20px]" data-testid="pm-status"><span className="text-red-700">{erro}</span><span className="text-emerald-800">{msg}</span></div>
        <nav aria-label="Etapas" className="flex flex-wrap gap-2">{ordem.map((id) => {
          const s = r.secoes.find((x) => x.id === id);
          return <button key={id} type="button" aria-current={secao === id ? "step" : undefined} data-testid={`pm-aba-${id}`} onClick={() => setSecao(id)}
            className={`min-h-[44px] px-3 text-[10px] font-black uppercase tracking-widest ${secao === id ? "btn-3d" : "bevel-3d"}`}>{TITULOS[id]}{s && (s.completa ? " (ok)" : s.obrigatoria ? " (falta)" : "")}</button>;
        })}</nav>

        {secao === "identificacao" && <div className="space-y-2" data-testid="pm-sec-identificacao">
          <p className="text-xs">Confira uma vez. Nome, CPF e nascimento são obrigatórios; o restante é opcional.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {([["Nome", r.cadastro.nome], ["CPF (não muda)", r.cadastro.cpfMascarado], ["Nascimento (não muda)", r.cadastro.nascimento ? dataBR(r.cadastro.nascimento) : ""], ["E-mail principal", r.cadastro.email], ["Celular principal", r.cadastro.telefone]] as [string, string | null][]).map(([k, v]) =>
              <div key={k} className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">{k}</p><p className="font-black break-words">{v || "Falta informar"}</p></div>)}
          </div>
          {falta("identificacao").length > 0 && <p className="text-sm text-red-700">Falta: {falta("identificacao").map((f) => FALTA[f] ?? f).join(", ")}. Use “Dados cadastrais” acima para corrigir no local.</p>}
          <p className="text-xs text-muted-foreground">Para corrigir nome, e-mail ou celular principais, use o cartão “Dados cadastrais” acima: a correção vale em todo o sistema.</p>
        </div>}

        {secao === "contatos" && <div className="space-y-3" data-testid="pm-sec-contatos">
          <p className="text-xs">Contatos extras servem só para atendimento. Eles não entram em login nem em recuperação de senha.</p>
          <ul className="space-y-2">{r.contatos.length === 0 && <li className="text-sm">Nenhum contato extra. Você pode pular esta etapa.</li>}
            {r.contatos.map((c) => <li key={c.id} className="concave-3d rounded-lg p-3 flex items-center justify-between gap-2"><span className="text-sm break-all"><b>{TIPOS.find((t) => t.valor === c.tipo)?.rotulo}</b>: {c.valor} {c.mesmoCelular ? "(mesmo número do celular)" : ""} · {c.verificado ? "verificado" : "não verificado"}</span>
              {acoes && <button type="button" onClick={() => acoes.rmContato(c.id)} className="bevel-3d min-h-[44px] px-3 text-[10px] font-black uppercase" aria-label={`Remover contato ${c.valor}`}>Remover</button>}</li>)}</ul>
          {acoes && <div className="grid sm:grid-cols-3 gap-3 items-end">
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Tipo</span><select value={tipo} onChange={(e) => setTipo(e.target.value)} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent">{TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}</select></label>
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Contato</span><input value={mesmo ? r.cadastro.telefone : valor} disabled={mesmo} onChange={(e) => setValor(e.target.value)} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
            <button type="button" disabled={ocupado} onClick={() => { acoes.addContato(tipo, valor, mesmo); setValor(""); }} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Adicionar contato</button>
            {tipo === "whatsapp" && <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" checked={mesmo} onChange={(e) => setMesmo(e.target.checked)} className="w-5 h-5" />O WhatsApp é o mesmo número do meu celular</label>}
          </div>}
        </div>}

        {secao === "localizacao" && <div className="space-y-2" data-testid="pm-sec-localizacao">
          <div className="grid sm:grid-cols-2 gap-3"><div className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">País</p><p className="font-black">{r.cadastro.pais || "Falta informar"}</p></div>
            <div className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">Endereço</p><p className="font-black break-words">{r.cadastro.endereco || "Falta informar"}</p></div></div>
          <p className="text-xs text-muted-foreground">Etapa opcional. Informe primeiro o país; endereço completo só quando precisar. Edite no cartão “Dados cadastrais” acima.</p>
        </div>}

        {secao === "preferencias" && <div className="space-y-3" data-testid="pm-sec-preferencias">
          <p className="text-xs">Tudo opcional. Estas escolhas são só de atendimento e não mudam suas preferências de ofertas.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Como prefere ser chamado(a)</span><input value={pref.nomeUso} onChange={(e) => setPref({ ...pref, nomeUso: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
            {sel(cat.idioma, pref.idioma, (v) => setPref({ ...pref, idioma: v }), "Idioma")}
            {sel(cat.canal, pref.canal, (v) => setPref({ ...pref, canal: v }), "Canal preferido")}
            {sel(cat.horario, pref.horario, (v) => setPref({ ...pref, horario: v }), "Melhor horário")}
            {sel(cat.modalidade, pref.modalidade, (v) => setPref({ ...pref, modalidade: v }), "Modalidade")}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pref.textoAmpliado} onChange={(e) => setPref({ ...pref, textoAmpliado: e.target.checked })} className="w-5 h-5" />Preciso de texto ampliado</label>
          <fieldset><legend className="text-[9px] font-black uppercase tracking-widest">Interesses</legend><div className="flex flex-wrap gap-3 mt-1">{cat.interesse.map((o) => <label key={o.valor} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pref.interesses.includes(o.valor)} onChange={(e) => setPref({ ...pref, interesses: e.target.checked ? [...pref.interesses, o.valor] : pref.interesses.filter((x) => x !== o.valor) })} className="w-5 h-5" />{o.rotulo}</label>)}</div></fieldset>
          {acoes && <button type="button" disabled={ocupado} onClick={() => acoes.salvarPref(pref)} className="btn-3d min-h-[44px] px-5 text-xs font-black uppercase tracking-widest">Salvar preferências</button>}
        </div>}

        {secao === "medidas" && <div className="space-y-3" data-testid="pm-sec-medidas">
          <p className="text-xs">Etapa opcional. Cada medida guarda unidade, data e origem. Uma nova medida não apaga a anterior.</p>
          {cat.campos.map((c) => <div key={c.chave} className="concave-3d rounded-lg p-3"><p className="text-[9px] font-black uppercase tracking-widest">{c.rotulo}</p>
            {(r.medidas[c.chave] ?? []).length === 0 ? <p className="text-sm">Ainda não informado.</p> : <ul className="text-sm">{r.medidas[c.chave]!.map((m) => <li key={m.versao}>{String(m.valor).replace(".", ",")} {m.unidade} em {dataBR(m.data)} ({m.origem === "relato_titular" ? "informado por você" : "medido por profissional"}){m.versao === r.medidas[c.chave]![0]!.versao ? " · atual" : ""}</li>)}</ul>}</div>)}
          {acoes && <div className="grid sm:grid-cols-4 gap-3 items-end">
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Medida</span><select value={mc.campo} onChange={(e) => { setMc({ ...mc, campo: e.target.value, unidade: cat.campos.find((c) => c.chave === e.target.value)?.unidades[0] ?? "" }); }} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent"><option value="">Escolha</option>{cat.campos.map((c) => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}</select></label>
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Valor</span><input inputMode="decimal" value={mc.valor} onChange={(e) => setMc({ ...mc, valor: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Unidade</span><select value={mc.unidade} onChange={(e) => setMc({ ...mc, unidade: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent">{(campoSel?.unidades ?? []).map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Data da medida</span><input type="date" value={mc.data} onChange={(e) => setMc({ ...mc, data: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
            <button type="button" disabled={ocupado || !mc.campo} onClick={() => acoes.salvarMedida(mc.campo!, mc.valor!, mc.unidade!, mc.data!)} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest sm:col-span-2">Salvar medida</button>
            <button type="button" onClick={() => acoes.rascunho("medidas", mc)} className="bevel-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest sm:col-span-2">Guardar rascunho privado</button>
          </div>}
        </div>}

        {secao === "autorizacao" && fin && <div className="space-y-3" data-testid="pm-sec-autorizacao">
          <p className="text-xs">{fin.descricao} Nada vem marcado. Você escolhe campo por campo e pode revogar quando quiser.</p>
          {r.vinculos.length === 0 && <p className="text-sm">Você ainda não tem clínica vinculada.</p>}
          {r.vinculos.map((v) => { const ok = v.status === "ativo"; const esc = aceitos[v.empresaId] ?? []; const rec = r.recusas.find((x) => x.empresaId === v.empresaId);
            return <div key={v.id} className="concave-3d rounded-lg p-3 space-y-2" data-testid={`pm-vinculo-${v.empresaId}`}>
              <p className="font-black">{v.empresa} <span className="text-xs font-normal">· vínculo {ok ? "ativo" : "revogado"}</span></p>
              {ok ? <>
                <fieldset><legend className="text-[9px] font-black uppercase tracking-widest">Campos que esta clínica pode ler ({fin.rotulo})</legend>
                  <div className="flex flex-wrap gap-3 mt-1">{fin.campos.map((c) => <label key={c} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!r.medidas[c]?.length} checked={esc.includes(c)} onChange={(e) => setAceitos({ ...aceitos, [v.empresaId]: e.target.checked ? [...esc, c] : esc.filter((x) => x !== c) })} className="w-5 h-5" />{cat.campos.find((k) => k.chave === c)?.rotulo}{!r.medidas[c]?.length ? " (registre antes)" : ""}</label>)}</div></fieldset>
                {acoes && <div className="flex flex-wrap gap-2"><button type="button" disabled={ocupado || esc.length === 0} onClick={() => acoes.conceder(v, fin, esc)} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Autorizar por {Math.min(90, fin.validadeMaxDias)} dias</button>
                  <button type="button" onClick={() => acoes.revogarVinculo(v.id)} className="bevel-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Revogar vínculo com {v.empresa}</button></div>}
              </> : <p className="text-sm">Revogado. Reativar o vínculo não devolve nenhuma autorização: será preciso autorizar de novo.</p>}
              {rec && rec.campos.length > 0 && <p className="text-xs">Recusado por você: {rec.campos.map((c) => cat.campos.find((k) => k.chave === c)?.rotulo ?? c).join(", ")}.</p>}
              <ul className="text-sm">{r.autorizacoes.filter((a) => a.empresaId === v.empresaId).map((a) => <li key={a.id} data-testid="pm-aut-linha">{cat.campos.find((k) => k.chave === a.campo)?.rotulo}: <b>{ESTADO[a.estado] ?? a.estado}</b> · até {dataBR(a.expiraEm)} · recibo {a.recibo.slice(0, 14)}
                {a.estado === "ativa" && acoes && <button type="button" onClick={() => acoes.revogar(a.id)} className="ml-2 underline min-h-[44px]">Revogar este campo</button>}</li>)}</ul>
            </div>; })}
        </div>}
      </div>
    </section>
  );
}

/** Container: carrega, grava de verdade e recarrega. `token` é o token real do titular (PAXCARE). */
export default function PaxMemberCadastroProgressivo({ token, somenteLeitura = false }: { token: string; somenteLeitura?: boolean }) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const [r, setR] = useState<Revisao | null>(null); const [secao, setSecao] = useState("identificacao");
  const [msg, setMsg] = useState(""); const [erro, setErro] = useState(""); const [ocupado, setOcupado] = useState(false);
  const carregar = useCallback(async () => {
    const x = await fetch(BASE, { headers: h, cache: "no-store" }); const j = await x.json().catch(() => ({}));
    if (!x.ok) { setErro(j.error ?? "Não foi possível carregar."); return; } setR(j);
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void carregar(); }, [carregar]);
  async function agir(met: string, url: string, corpo: unknown, ok: string) {
    setOcupado(true); setErro(""); setMsg("");
    try {
      const x = await fetch(url, { method: met, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); const j = await x.json().catch(() => ({}));
      if (!x.ok) setErro(j.error ?? "Não foi possível concluir."); else { setMsg(j.repetido ? "Esta autorização já estava registrada." : ok); await carregar(); }
    } finally { setOcupado(false); }
  }
  if (!r) return <section className="panel-3d rounded-xl p-4" data-testid="pm-cadastro-progressivo"><p role="status">{erro || "Carregando seu cadastro…"}</p></section>;
  const acoes = somenteLeitura ? null : {
    addContato: (tipo: string, valor: string, mesmo: boolean) => void agir("POST", `${BASE}/contatos`, { tipo, valor, mesmoCelular: mesmo }, "Contato adicionado."),
    rmContato: (id: number) => void agir("DELETE", `${BASE}/contatos/${id}`, undefined, "Contato removido."),
    salvarPref: (p: Revisao["preferencias"]) => void agir("PUT", `${BASE}/preferencias-atendimento`, p, "Preferências salvas."),
    salvarMedida: (campo: string, valor: string, unidade: string, data: string) => void agir("POST", `${BASE}/medidas`, { campo, valor, unidade, data }, "Medida registrada."),
    conceder: (v: Vinc, fin: Fin, aceitos: string[]) => void agir("POST", `${BASE}/autorizacoes`, { empresaId: v.empresaId, finalidade: fin.chave, campos: aceitos, recusados: fin.campos.filter((c) => !aceitos.includes(c)), validadeDias: Math.min(90, fin.validadeMaxDias), versaoVinculo: v.versao, chaveIdem: `${crypto.randomUUID()}` }, "Autorização registrada com recibo."),
    revogar: (id: number) => void agir("DELETE", `${BASE}/autorizacoes/${id}`, undefined, "Autorização revogada."),
    revogarVinculo: (id: number) => void agir("DELETE", `${API}/area-paciente/paxcare/vinculos/${id}`, undefined, "Vínculo revogado. Nenhuma autorização continua valendo."),
    rascunho: (s: string, d: Record<string, string>) => void agir("PUT", `${BASE}/rascunho/${s}`, d, "Rascunho guardado só para você."),
  };
  return <CadastroProgressivoView r={r} secao={secao} setSecao={setSecao} msg={msg} erro={erro} ocupado={ocupado} acoes={acoes} />;
}
