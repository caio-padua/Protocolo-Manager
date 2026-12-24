import { useCallback, useEffect, useRef, useState } from "react";

// PAX MEMBER > Cadastro progressivo (PM-MED-01). Uma seção por vez; só pede o que falta; nada vem marcado.
// Opções, unidades, finalidades e prazos vêm do servidor (catálogos no banco), nunca de constantes aqui.
const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api`;
const BASE = `${API}/area-paciente/pax-member/cadastro-progressivo`;

type Opc = { valor: string; rotulo: string };
type Campo = { chave: string; rotulo: string; unidadeBase: string; min: number; max: number; unidades: string[] };
type Fin = { chave: string; rotulo: string; descricao: string; campos: string[]; validadeMaxDias: number; validadePadraoDias: number };
export type Decisoes = { autorizar: string[]; recusar: string[]; versoesDados: Record<string, number>; validadeDias: number };
type Medida = { versao: number; valor: number; unidade: string; valorBase: number; data: string; origem: string };
type Aut = { id: number; empresaId: number; empresa: string; campo: string; estado: string; expiraEm: string; recibo: string };
type Vinc = { id: number; empresaId: number; empresa: string; status: string; versao: number };
export type Interop = { destino: string; versaoContrato: string; titulo: string; finalidade: string; campos: string[]; descricao: string; bloqueado: boolean; motivo: string; ativo: boolean; aceiteDesatualizado?: boolean };
export type Revisao = {
  obrigatoriasCompletas?: boolean;
  secoes: { id: string; obrigatoria: boolean; completa: boolean; faltando: string[] }[];
  cadastro: { contatoPrincipalVerificado: boolean; nome: string; cpfMascarado: string | null; nascimento: string | null; email: string; telefone: string; pais: string; endereco: string };
  contatos: { id: number; versao: number; tipo: string; valor: string; mesmoCelular: boolean; verificado: boolean }[];
  preferencias: { versao: number; nomeUso: string; idioma: string; aprender: string; canal: string; horario: string; modalidade: string; textoAmpliado: boolean; interesses: string[] };
  medidas: Record<string, Medida[]>; rascunhos: Record<string, { dados: Record<string, string> }>;
  catalogos: { aprender: Opc[]; idioma: Opc[]; canal: Opc[]; horario: Opc[]; modalidade: Opc[]; interesse: Opc[]; campos: Campo[]; finalidades: Fin[] };
  vinculos: Vinc[]; autorizacoes: Aut[]; recusas: { empresaId: number; finalidade: string; campos: string[]; recibo: string }[];
};
const TITULOS: Record<string, string> = { identificacao: "Identificação", contatos: "Contatos extras", localizacao: "Onde você está", preferencias: "Preferências de atendimento", medidas: "Altura, peso e cintura", autorizacao: "O que cada clínica pode ler", servicos: "Outros serviços PAX" };
const FALTA: Record<string, string> = { nome: "nome", cpf: "CPF", nascimento: "nascimento", contato: "um contato", contato_adicional: "nenhum contato extra", pais: "país", endereco: "endereço", idioma: "idioma", canal: "canal", horario: "horário", modalidade: "modalidade", altura: "altura", peso: "peso", cintura: "cintura" };
const TIPOS: Opc[] = [{ valor: "email", rotulo: "E-mail secundário" }, { valor: "celular", rotulo: "Celular" }, { valor: "whatsapp", rotulo: "WhatsApp" }, { valor: "fixo", rotulo: "Telefone fixo" }];
const dataBR = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10).split("-").reverse().join("/") : d);
const ESTADO: Record<string, string> = { ativa: "Ativa", revogada: "Revogada", expirada: "Expirada", dado_mudou: "Dado mudou: peça novo aceite" };

/** Tela pura: recebe dados e ações; não faz requisição (por isso serve também para a prévia estática). */
export function CadastroProgressivoView({ r, secao, setSecao, msg, erro, ocupado, acoes, comCartaoCadastral = true, chaveReinicio = "", interop = [], simulacao = null }: {
  comCartaoCadastral?: boolean; chaveReinicio?: string; interop?: Interop[]; simulacao?: { destino: string; texto: string } | null;
  r: Revisao; secao: string; setSecao: (s: string) => void; msg: string; erro: string; ocupado: boolean;
  acoes: {
    addContato: (tipo: string, valor: string, mesmo: boolean) => void; rmContato: (id: number, versao: number) => void;
    salvarPref: (p: Revisao["preferencias"]) => void; salvarMedida: (campo: string, valor: string, unidade: string, data: string) => void;
    conceder: (v: Vinc, fin: Fin, d: Decisoes) => void; revogar: (id: number) => void; revogarVinculo: (id: number) => void; rascunho: (secao: string, dados: Record<string, string>) => void;
    editContato: (id: number, versao: number, valor: string) => void; interopEscolha: (d: Interop, ativo: boolean) => void; interopVer: (destino: string) => void;
  } | null;
}) {
  const [tipo, setTipo] = useState("email"); const [valor, setValor] = useState(""); const [mesmo, setMesmo] = useState(false);
  const [pref, setPref] = useState(r.preferencias);
  const [edit, setEdit] = useState<{ id: number; valor: string } | null>(null);
  const topoRef = useRef<HTMLDivElement>(null); const primeira = useRef(true);
  // No celular a etapa nova abre no topo da seção (não deixa a pessoa no meio da página anterior).
  useEffect(() => { if (primeira.current) { primeira.current = false; return; } topoRef.current?.scrollIntoView({ block: "start", behavior: "auto" }); }, [secao]);
  const [mc, setMc] = useState(r.rascunhos["medidas"]?.dados ?? { campo: "", valor: "", unidade: "", data: "" });
  // decisão por campo e por clínica: "" = sem decisão (nada muda), "autorizar", "recusar". Nada vem decidido.
  const [dec, setDec] = useState<Record<string, Record<string, string>>>({});
  const [prazo, setPrazo] = useState<Record<string, number>>({});
  const assinaturaMedidas = JSON.stringify(Object.entries(r.medidas).map(([k, v]) => [k, v[0]?.versao]));
  useEffect(() => { setDec({}); }, [assinaturaMedidas, chaveReinicio]);
  useEffect(() => setPref(r.preferencias), [r.preferencias]);
  const cat = r.catalogos; const fin = cat.finalidades[0];
  const campoSel = cat.campos.find((c) => c.chave === mc.campo);
  const ordem = ["identificacao", "contatos", "localizacao", "preferencias", "medidas", "autorizacao", "servicos"];
  const sel = (g: Opc[], v: string, f: (v: string) => void, rot: string) => (
    <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">{rot}</span>
      <select value={v} onChange={(e) => f(e.target.value)} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent"><option value="">Prefiro não informar</option>{g.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}</select></label>);
  const falta = (id: string) => r.secoes.find((s) => s.id === id)?.faltando ?? [];

  return (
    <section className="panel-3d rounded-xl overflow-hidden" data-testid="pm-cadastro-progressivo" aria-label="Cadastro progressivo PAX Member">
      <div className="login-card-topbar px-4 py-3"><p className="rotulo-ouro text-[9px] font-black uppercase tracking-widest" data-testid="pm-rotulo-marca">PAX MEMBER</p>
        <h2 className="text-primary font-black text-xl" style={{ fontFamily: "'EB Garamond', serif" }}>Seu cadastro, uma etapa por vez</h2></div>
      <div className="p-4 space-y-3" ref={topoRef} style={{ scrollMarginTop: 8 }}>
        {r.obrigatoriasCompletas && <p className="text-sm font-bold text-emerald-900" data-testid="pm-concluido">Cadastro obrigatório concluído. As etapas opcionais continuam abertas: faça agora ou depois.</p>}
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
          {falta("identificacao").length > 0 && <p className="text-sm text-red-700">Falta: {falta("identificacao").map((f) => FALTA[f] ?? f).join(", ")}.{comCartaoCadastral ? " Use “Dados cadastrais” acima para corrigir no local." : ""}</p>}
          <p className="text-xs text-muted-foreground" data-testid="pm-contato-verificacao">{r.cadastro.contatoPrincipalVerificado ? "Contato principal verificado." : "Contato principal informado; a verificação ainda não foi feita."}</p>
          {comCartaoCadastral && <p className="text-xs text-muted-foreground">Para corrigir nome, e-mail ou celular principais, use o cartão “Dados cadastrais” acima: a correção vale em todo o sistema.</p>}
        </div>}

        {secao === "contatos" && <div className="space-y-3" data-testid="pm-sec-contatos">
          <p className="text-xs">Contatos extras: e-mail, WhatsApp (igual ao celular ou outro) ou telefone fixo. Servem só para atendimento. Não entram em login nem em recuperação de senha, e nenhuma mensagem é enviada por aqui.</p>
          <ul className="space-y-2">{r.contatos.length === 0 && <li className="text-sm">Nenhum contato extra. Você pode pular esta etapa.</li>}
            {r.contatos.map((c) => <li key={c.id} className="concave-3d rounded-lg p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"><span className="text-sm break-all min-w-0"><b>{TIPOS.find((t) => t.valor === c.tipo)?.rotulo}</b>: {c.valor} {c.mesmoCelular ? "(mesmo número do celular)" : ""} · {c.verificado ? "verificado" : "não verificado"}</span>
              {acoes && (edit?.id === c.id
                ? <span className="flex flex-col gap-2 w-full sm:w-auto sm:flex-row sm:items-center min-w-0"><input aria-label="Novo valor do contato" value={edit.valor} onChange={(e) => setEdit({ id: c.id, valor: e.target.value })} className="concave-3d w-full min-w-0 sm:min-w-[260px] min-h-[44px] rounded-lg px-3 text-sm bg-transparent" />
                    <span className="flex gap-2 flex-wrap"><button type="button" onClick={() => { acoes.editContato(c.id, c.versao, edit.valor); setEdit(null); }} className="btn-3d min-h-[44px] px-4 text-[10px] font-black uppercase">Salvar</button>
                    <button type="button" onClick={() => setEdit(null)} className="bevel-3d min-h-[44px] px-4 text-[10px] font-black uppercase">Cancelar</button></span></span>
                : <span className="flex gap-2 flex-wrap"><button type="button" onClick={() => setEdit({ id: c.id, valor: c.valor })} className="bevel-3d min-h-[44px] px-3 text-[10px] font-black uppercase" aria-label={`Editar contato ${c.valor}`}>Editar</button>
                    <button type="button" onClick={() => acoes.rmContato(c.id, c.versao)} className="bevel-3d min-h-[44px] px-3 text-[10px] font-black uppercase" aria-label={`Remover contato ${c.valor}`}>Remover</button></span>)}</li>)}</ul>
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
          <p className="text-xs text-muted-foreground">Etapa opcional. Informe primeiro o país; endereço completo só quando precisar. {comCartaoCadastral ? "Edite no cartão “Dados cadastrais” acima." : ""}</p>
        </div>}

        {secao === "preferencias" && <div className="space-y-3" data-testid="pm-sec-preferencias">
          <p className="text-xs">Tudo opcional. Estas escolhas são só de atendimento e não mudam suas preferências de ofertas.</p>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block"><span className="text-[9px] font-black uppercase tracking-widest">Como prefere ser chamado(a)</span><input value={pref.nomeUso} onChange={(e) => setPref({ ...pref, nomeUso: e.target.value })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
            {sel(cat.idioma, pref.idioma, (v) => setPref({ ...pref, idioma: v }), "Idioma")}
            {sel(cat.aprender, pref.aprender, (v) => setPref({ ...pref, aprender: v }), "Como prefere aprender")}
            {sel(cat.canal, pref.canal, (v) => setPref({ ...pref, canal: v }), "Canal preferido")}
            {sel(cat.horario, pref.horario, (v) => setPref({ ...pref, horario: v }), "Melhor horário")}
            {sel(cat.modalidade, pref.modalidade, (v) => setPref({ ...pref, modalidade: v }), "Modalidade")}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pref.textoAmpliado} onChange={(e) => setPref({ ...pref, textoAmpliado: e.target.checked })} className="w-5 h-5" />Acessibilidade: preciso de texto ampliado</label>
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
          <p className="text-xs">{fin.descricao} Nada vem decidido: campo sem escolha continua exatamente como está. Você pode autorizar, recusar ou deixar como está, e revogar quando quiser.</p>
          {r.vinculos.length === 0 && <p className="text-sm">Você ainda não tem clínica vinculada.</p>}
          {r.vinculos.map((v) => { const ok = v.status === "ativo"; const d = dec[v.empresaId] ?? {}; const rec = r.recusas.find((x) => x.empresaId === v.empresaId);
            const autorizar = fin.campos.filter((c) => d[c] === "autorizar"); const recusar = fin.campos.filter((c) => d[c] === "recusar");
            const dias = prazo[v.empresaId] ?? fin.validadePadraoDias; const diasOk = Number.isInteger(dias) && dias >= 1 && dias <= fin.validadeMaxDias;
            const rot = (c: string) => cat.campos.find((k) => k.chave === c)?.rotulo ?? c;
            const liberados = r.autorizacoes.filter((a) => a.empresaId === v.empresaId && a.estado === "ativa").map((a) => rot(a.campo));
            return <div key={v.id} className="concave-3d rounded-lg p-3 space-y-2" data-testid={`pm-vinculo-${v.empresaId}`}>
              <p className="font-black">{v.empresa} <span className="text-xs font-normal">· vínculo {ok ? "ativo" : "revogado"}</span></p>
              {ok ? <>
                <p className="text-sm" data-testid="pm-continua-liberado">{liberados.length ? `Continua liberado: ${liberados.join(", ")}.` : "Nada liberado para esta clínica."}</p>
                <fieldset><legend className="text-[9px] font-black uppercase tracking-widest">Decisão por campo ({fin.rotulo})</legend>
                  <div className="grid sm:grid-cols-3 gap-3 mt-1">{fin.campos.map((c) => { const m = r.medidas[c]?.[0]; return <label key={c} className="block"><span className="text-sm font-black">{rot(c)}: {m ? `${String(m.valor).replace(".", ",")} ${m.unidade}` : "sem valor"}</span>{m && <span className="block text-[11px]">medido em {dataBR(m.data)}</span>}
                    <select data-testid={`pm-dec-${v.empresaId}-${c}`} value={d[c] ?? ""} onChange={(e) => setDec({ ...dec, [v.empresaId]: { ...d, [c]: e.target.value } })} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent"><option value="">Sem decisão (deixar como está)</option>{m && <option value="autorizar">Autorizar leitura</option>}<option value="recusar">Recusar (encerra o que estiver ativo)</option></select></label>; })}</div></fieldset>
                <label className="block max-w-xs"><span className="text-[9px] font-black uppercase tracking-widest">Prazo em dias (1 a {fin.validadeMaxDias})</span>
                  <input type="number" inputMode="numeric" min={1} max={fin.validadeMaxDias} value={dias} onChange={(e) => setPrazo({ ...prazo, [v.empresaId]: Number(e.target.value) })} aria-invalid={!diasOk} className="concave-3d w-full min-h-[44px] rounded-lg px-3 text-sm bg-transparent" /></label>
                {!diasOk && <p className="text-xs text-red-700">Use um prazo entre 1 e {fin.validadeMaxDias} dias.</p>}
                {acoes && <div className="flex flex-wrap gap-2"><button type="button" disabled={ocupado || !diasOk || autorizar.length + recusar.length === 0} onClick={() => acoes.conceder(v, fin, { autorizar, recusar, validadeDias: dias, versoesDados: Object.fromEntries(autorizar.map((c) => [c, r.medidas[c]![0]!.versao])) })} className="btn-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Confirmar decisões</button>
                  <button type="button" onClick={() => acoes.revogarVinculo(v.id)} className="bevel-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Revogar vínculo com {v.empresa}</button></div>}
              </> : <p className="text-sm">Revogado. Reativar o vínculo não devolve nenhuma autorização: será preciso autorizar de novo.</p>}
              {rec && rec.campos.length > 0 && <p className="text-xs">Recusado por você: {rec.campos.map(rot).join(", ")}.</p>}
              <ul className="text-sm">{r.autorizacoes.filter((a) => a.empresaId === v.empresaId).map((a) => <li key={a.id} data-testid="pm-aut-linha">{rot(a.campo)}: <b>{ESTADO[a.estado] ?? a.estado}</b> · até {dataBR(a.expiraEm)} · recibo {a.recibo.slice(0, 14)}
                {a.estado === "ativa" && acoes && <button type="button" onClick={() => acoes.revogar(a.id)} className="ml-2 underline min-h-[44px]">Revogar este campo</button>}</li>)}</ul>
            </div>; })}
        </div>}
        {secao === "servicos" && <div className="space-y-3" data-testid="pm-sec-servicos">
          <p className="text-xs">Cada serviço recebe somente o que está no contrato abaixo, só se você escolher, e você revoga quando quiser. CPF, exames, medidas, dados de saúde e dinheiro nunca saem daqui. Nada é enviado: o consumidor é simulado neste ambiente.</p>
          {interop.map((d) => <div key={d.destino} className="concave-3d rounded-lg p-3 space-y-2" data-testid={`pm-interop-${d.destino}`}>
            <p className="font-black">{d.titulo} <span className="text-xs font-normal">· contrato {d.versaoContrato}</span></p>
            <p className="text-sm">{d.descricao}</p>
            <p className="text-xs">Finalidade: {d.finalidade}. Campos: {d.campos.join(", ")}.</p>
            {d.bloqueado ? <p className="text-sm font-bold" data-testid={`pm-interop-bloqueio-${d.destino}`}>{d.motivo}</p>
              : <div className="flex flex-wrap gap-2 items-center"><p className="text-sm font-bold">{d.ativo ? "Compartilhamento autorizado por você." : d.aceiteDesatualizado ? "O contrato mudou desde o seu aceite. Leia de novo e autorize outra vez." : "Não compartilhado."}</p>
                {acoes && <button type="button" disabled={ocupado} onClick={() => acoes.interopEscolha(d, !d.ativo)} className={`min-h-[44px] px-4 text-xs font-black uppercase tracking-widest ${d.ativo ? "bevel-3d" : "btn-3d"}`}>{d.ativo ? "Revogar compartilhamento" : "Autorizar compartilhamento"}</button>}
                {acoes && d.ativo && <button type="button" onClick={() => acoes.interopVer(d.destino)} className="bevel-3d min-h-[44px] px-4 text-xs font-black uppercase tracking-widest">Ver o que seria entregue</button>}</div>}
            {!d.bloqueado && d.ativo && simulacao?.destino === d.destino && <pre className="text-xs overflow-x-auto concave-3d rounded p-2" data-testid="pm-interop-simulacao">{simulacao.texto}</pre>}
          </div>)}
        </div>}
      </div>
    </section>
  );
}

/** Container: carrega, grava de verdade e recarrega. `token` é o token real do titular (PAXCARE). */
export default function PaxMemberCadastroProgressivo({ token, somenteLeitura = false, comCartaoCadastral = true, onAlterou }: { token: string; somenteLeitura?: boolean; comCartaoCadastral?: boolean; onAlterou?: () => void }) {
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const [r, setR] = useState<Revisao | null>(null); const [secao, setSecao] = useState("identificacao");
  const [msg, setMsg] = useState(""); const [erro, setErro] = useState(""); const [ocupado, setOcupado] = useState(false); const [reinicio, setReinicio] = useState(0);
  const [interop, setInterop] = useState<Interop[]>([]); const [simulacao, setSimulacao] = useState<{ destino: string; texto: string } | null>(null); const aberto = useRef(false); const simSeq = useRef(0);
  // Prévia e resposta atrasada valem só para a sessão e a escolha atuais: trocar token ou escolha invalida os dois.
  useEffect(() => { simSeq.current++; setSimulacao(null); }, [token]);
  const carregar = useCallback(async () => {
    const x = await fetch(BASE, { headers: h, cache: "no-store" }); const j = await x.json().catch(() => ({}));
    if (!x.ok) { setErro(j.error ?? "Não foi possível carregar."); return; } setR(j);
    const io = await fetch(`${BASE}/interop`, { headers: h, cache: "no-store" }); if (io.ok) setInterop((await io.json()).destinos ?? []);
    // Retomada: na primeira abertura volta para a última etapa gravada; sem ela, para a primeira obrigatória incompleta.
    if (!aberto.current) { aberto.current = true; const salva = j.rascunhos?.progresso?.dados?.secao; const pend = j.secoes.find((x: { obrigatoria: boolean; completa: boolean }) => x.obrigatoria && !x.completa)?.id; const alvo = pend ?? salva; if (alvo) setSecao(alvo); }
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void carregar(); }, [carregar]);
  async function agir(met: string, url: string, corpo: unknown, ok: string | ((j: any) => string)) {
    setOcupado(true); setErro(""); setMsg("");
    try {
      const x = await fetch(url, { method: met, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) }); const j = await x.json().catch(() => ({}));
      if (!x.ok) {
        setErro(j.error ?? "Não foi possível concluir.");
        // Conflito (dado ou vínculo mudou): recarrega, descarta as decisões e exige nova leitura e nova confirmação.
        if (x.status === 409 && ["versao_dado", "versao_vinculo", "vinculo_inativo", "idempotencia_conflito", "conflito_edicao", "contrato_mudou"].includes(j.codigo)) { setReinicio((n) => n + 1); await carregar(); onAlterou?.(); }
      } else { setMsg(j.repetido ? "Esta decisão já estava registrada." : typeof ok === "function" ? ok(j) : ok); await carregar(); onAlterou?.(); }
    } finally { setOcupado(false); }
  }
  if (!r) return <section className="panel-3d rounded-xl p-4" data-testid="pm-cadastro-progressivo"><p role="status">{erro || "Carregando seu cadastro…"}</p></section>;
  const acoes = somenteLeitura ? null : {
    addContato: (tipo: string, valor: string, mesmo: boolean) => void agir("POST", `${BASE}/contatos`, { tipo, valor, mesmoCelular: mesmo }, "Contato adicionado."),
    rmContato: (id: number, versao: number) => void agir("DELETE", `${BASE}/contatos/${id}?versao=${versao}`, undefined, "Contato removido."),
    salvarPref: (p: Revisao["preferencias"]) => void agir("PUT", `${BASE}/preferencias-atendimento`, { ...p, versao: r.preferencias.versao }, "Preferências salvas."),
    salvarMedida: (campo: string, valor: string, unidade: string, data: string) => void agir("POST", `${BASE}/medidas`, { campo, valor, unidade, data }, "Medida registrada."),
    conceder: (v: Vinc, fin: Fin, d: Decisoes) => void agir("POST", `${BASE}/autorizacoes`, { empresaId: v.empresaId, finalidade: fin.chave, campos: d.autorizar, recusados: d.recusar, versoesDados: d.versoesDados, validadeDias: d.validadeDias, versaoVinculo: v.versao, chaveIdem: `${crypto.randomUUID()}` },
      (j) => { const rot = (c: string) => r.catalogos.campos.find((k) => k.chave === c)?.rotulo ?? c; const partes = [...d.autorizar.map((c) => `${rot(c)}: autorizado`), ...d.recusar.map((c) => `${rot(c)}: ${(j.encerradas ?? []).includes(c) ? "recusado e encerrado" : "recusado"}`)]; return `${partes.join("; ")}. Recibo ${String(j.recibo).slice(0, 14)}. Campos sem decisão não mudaram.`; }),
    revogar: (id: number) => void agir("DELETE", `${BASE}/autorizacoes/${id}`, undefined, "Autorização revogada."),
    revogarVinculo: (id: number) => void agir("DELETE", `${API}/area-paciente/paxcare/vinculos/${id}`, undefined, "Vínculo revogado. Nenhuma autorização continua valendo."),
    editContato: (id: number, versao: number, valor: string) => void agir("PATCH", `${BASE}/contatos/${id}`, { valor, versao }, "Contato atualizado."),
    interopEscolha: (d: Interop, ativo: boolean) => { simSeq.current++; setSimulacao(null); void agir("PUT", `${BASE}/interop/${d.destino}`, { ativo, versaoContrato: d.versaoContrato, finalidade: d.finalidade }, ativo ? "Compartilhamento autorizado." : "Compartilhamento revogado."); },
    interopVer: (destino: string) => void (async () => { const meu = ++simSeq.current; const x = await fetch(`${BASE}/interop/${destino}/simulacao`, { headers: h, cache: "no-store" }); const j = await x.json().catch(() => ({})); if (meu !== simSeq.current) return; if (!x.ok) { setErro(j.error ?? "Não foi possível simular."); return; } setSimulacao({ destino, texto: JSON.stringify(j.payload, null, 2) + "\n// simulado: nada foi enviado" }); })(),
    rascunho: (s: string, d: Record<string, string>) => void agir("PUT", `${BASE}/rascunho/${s}`, d, "Rascunho guardado só para você."),
  };
  return <CadastroProgressivoView r={r} secao={secao} setSecao={(s2) => { setSecao(s2); void fetch(`${BASE}/rascunho/progresso`, { method: "PUT", headers: h, body: JSON.stringify({ secao: s2 }) }); }} msg={msg} erro={erro} ocupado={ocupado} acoes={acoes} comCartaoCadastral={comCartaoCadastral} chaveReinicio={String(reinicio)} interop={interop} simulacao={simulacao} />;
}
