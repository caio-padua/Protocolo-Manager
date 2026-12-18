// PAX Odonto 4D — CARA (dentista) e COROA (protético). HOMOLOGAÇÃO, dados sintéticos persistidos no banco.
// Geometria exibida é ESQUEMÁTICA (perfil paramétrico); a geometria anatômica do DRESTEVES ainda não foi portada.
import { useCallback, useEffect, useState } from "react";
import { PAPEIS, chamar, type Papel } from "./api";
import { Painel3D, VISTA_INICIAL, temWebGL, type Vista } from "./Painel3D";

const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mm = (n: unknown) => Number(n).toFixed(2).replace(".", ",");
const ORDEM = [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26];
type Est = any;

function Sorriso({ sel, onTocar, marca, destaque }: { sel: number[]; onTocar?: (f: number) => void; marca?: (f: number) => string; destaque?: number | null }) {
  return (
    <svg viewBox="0 0 360 110" className="w-full" role="group" aria-label="Sorriso ilustrado">
      {ORDEM.map((f, i) => {
        const x = 8 + i * 28.5, front = f % 10 <= 3, w = front ? 24 : 26, y = 14 + Math.abs(i - 5.5) * 4.2 - (front ? 6 : 0);
        const cor = marca?.(f) ?? (sel.includes(f) ? "#d4af37" : "#f4f1ea");
        return (<g key={f} onClick={() => onTocar?.(f)} className={onTocar ? "cursor-pointer" : ""} data-testid={`dente-${f}`}>
          <rect x={x} y={y} width={w} height={front ? 62 : 48} rx={front ? 10 : 7} fill={cor} stroke={destaque === f ? "#c0392b" : "#0b2a4a"} strokeWidth={destaque === f ? 3 : 1.4} />
          <text x={x + w / 2} y={y + (front ? 82 : 68)} textAnchor="middle" fontSize="9" fill="currentColor">{f}</text></g>);
      })}
    </svg>);
}
function Corte({ p, ver }: { p: any; ver?: any }) {
  const v = (par: any) => ({ i: +par.espessuraIncisalMm, m: +par.espessuraMeioMm, c: +par.espessuraCervicalMm, d: +par.margemDistalMm });
  const a = v(p.versoes[p.versoes.length - 1].parametros), b = ver ? v(ver) : null;
  const cor = (t: number) => (t < 0.3 ? "#c0392b" : t < 0.45 ? "#e0a800" : "#2e8b57");
  const S = 90;
  const poly = (o: typeof a, off: number) => `${40 + off},10 ${40 + off + o.i * S},10 ${40 + off + o.m * S},80 ${40 + off + o.c * S},150 ${40 + off},150`;
  return (<svg viewBox="0 0 220 170" className="w-full" aria-label={`Peça isolada em corte, dente ${p.fdi}`}>
    <polygon points={poly(a, 0)} fill="#0b2a4a22" stroke="#0b2a4a" />
    {[[10, a.i, "incisal"], [80, a.m, "meio"], [150, a.c, "cervical"]].map(([y, t, n]) => (
      <g key={String(n)}><rect x={40} y={+y - 6} width={+t * S} height={12} fill={cor(+t)} opacity={0.85} /><text x={150} y={+y + 4} fontSize="9" fill="currentColor">{String(n)} {mm(t)} mm</text></g>))}
    {b && <polygon points={poly(b, 0)} fill="none" stroke="#c0392b" strokeDasharray="4 3" />}
    <line x1={40 + 0.6 * S + a.d * S} y1={4} x2={40 + 0.6 * S + a.d * S} y2={160} stroke="#2e6cc0" strokeDasharray="2 3" /><text x={4} y={166} fontSize="8" fill="currentColor">margem distal {mm(a.d)} mm</text>
  </svg>);
}
const Botao = ({ onClick, children, forte, desab, id }: any) => (
  <button type="button" disabled={desab} onClick={onClick} data-testid={id} className={`${forte ? "btn-3d" : "btn-3d-soft"} px-3 py-2 text-xs font-bold uppercase disabled:opacity-40`}>{children}</button>);

export function CaraCoroaDemo() {
  const [papel, setPapel] = useState<Papel>("dentista");
  const [e, setE] = useState<Est | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sim, setSim] = useState<"sim" | "nao" | "nao_sei" | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [det, setDet] = useState({ data: "", material: "", evid: "" });
  const [foco, setFoco] = useState<number | null>(null);
  const [aba, setAba] = useState(0);
  const [ed, setEd] = useState<Record<string, string>>({});
  const [nota, setNota] = useState({ texto: "ajuste só a distal do 11, mantenha o 21", prop: "0.2" });
  const [conf, setConf] = useState<any>(null);
  const [vista, setVista] = useState<Vista>(VISTA_INICIAL);
  const [webgl] = useState(() => temWebGL());
  const [cot, setCot] = useState<any[] | null>(null);
  const [pacote, setPacote] = useState<any>(null);
  const [nivel, setNivel] = useState("essencial");

  const carregar = useCallback(async (p: Papel = papel) => {
    try { setE(await chamar(p, "GET", "estado")); } catch (x) { setMsg({ ok: false, t: (x as Error).message }); }
  }, [papel]);
  useEffect(() => { void carregar(papel); }, [papel, carregar]);
  const agir = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, t: ok }); } catch (x) { setMsg({ ok: false, t: (x as Error).message }); }
    await carregar(); setBusy(false);
  };
  if (!e) return <div className="panel-3d-sub p-4 text-sm" role="status">Carregando o caso demonstrativo…{msg && <p className="text-red-600">{msg.t}</p>}</div>;
  const dent = e.carteiras.find((w: any) => w.dono === "dentista");
  const pecas: any[] = e.pecas;
  const peca = pecas.find((p) => p.fdi === foco) ?? pecas[0];
  const ordem = e.ordem;
  const rel = (f: number) => e.relatos.find((r: any) => r.fdi === f);
  const corRel = (f: number) => { const r = rel(f); if (!r) return "#f4f1ea"; if (r.confirmacao === "ausente" && r.elegivel) return "#9ad1a5"; if (r.relato === "sim") return "#e8b4a0"; if (r.relato === "nao_sei") return "#f1e08a"; return "#f4f1ea"; };
  const marcaProj = (f: number) => (pecas.some((p) => p.fdi === f) ? "#8fb8e8" : "#f4f1ea");
  const notas: any[] = ordem?.anotacoes ?? [];

  return (
    <div className="space-y-3 text-sm" data-testid="cara-coroa-demo">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-3" role="tablist" aria-label="Sessões de demonstração">
        <strong className="mr-2 uppercase">Sessão de demonstração:</strong>
        {PAPEIS.map((p) => <Botao key={p.id} id={`papel-${p.id}`} forte={papel === p.id} onClick={() => setPapel(p.id)}>{p.rotulo}</Botao>)}
        <span className="ml-auto text-xs">Só altera a visão dentro deste caso fictício; não dá privilégio em contas reais.</span>
      </div>
      <div className="panel-3d-sub flex flex-wrap items-center gap-4 p-3" data-testid="barra-creditos">
        <span>PAX CREDITS — saldo disponível: <b data-testid="saldo-disponivel">{dent ? (dent.saldo - dent.reservado).toLocaleString("pt-BR") : "—"}</b></span>
        {dent && <span>reservado: <b>{dent.reservado}</b></span>}
        <span>custo previsto: <b>150 por lente</b> (pagador: carteira do dentista)</span>
        <span className="ml-auto"><Botao id="restaurar" desab={busy} onClick={() => agir(() => chamar(papel, "POST", "restaurar", {}), "Cenário de demonstração restaurado.")}>Restaurar cenário</Botao></span>
      </div>
      {msg && <div role="alert" data-testid="mensagem" className={`panel-3d-sub p-2 ${msg.ok ? "text-emerald-700" : "text-red-700"}`}>{msg.t}</div>}

      {(papel === "paciente" || papel === "dentista") && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="questionario">
          <h3 className="font-black uppercase">1. Relato do paciente</h3>
          <p>Você já colocou lentes de contato dentais ou facetas em algum dente?</p>
          <div className="flex flex-wrap gap-2">{([["sim", "Sim"], ["nao", "Não"], ["nao_sei", "Não sei"]] as const).map(([k, t]) => <Botao key={k} id={`resp-${k}`} forte={sim === k} onClick={() => { setSim(k); setSel([]); }}>{t}</Botao>)}</div>
          {sim && <p className="text-xs">{sim === "sim" ? "Toque nos dentes do sorriso (pode marcar vários). Não precisa saber o número." : sim === "nao" ? "Toque nos dentes que o paciente garante não ter peça (opcional)." : "Toque nos dentes em dúvida. Ausência de resposta não significa ausência de lente."}</p>}
          {sim && <Sorriso sel={sel} marca={(f) => (sel.includes(f) ? "#d4af37" : corRel(f))} onTocar={(f) => setSel((s) => (s.includes(f) ? s.filter((x) => x !== f) : [...s, f]))} />}
          {sim === "sim" && <div className="grid gap-2 sm:grid-cols-3">
            <input aria-label="Data aproximada" placeholder="Data aproximada (ex.: 2019)" className="well-3d p-2" value={det.data} onChange={(x) => setDet({ ...det, data: x.target.value })} />
            <input aria-label="Material, se souber" placeholder="Material, se souber" className="well-3d p-2" value={det.material} onChange={(x) => setDet({ ...det, material: x.target.value })} />
            <input aria-label="Foto ou documento (opcional)" placeholder="Foto/documento (opcional): descrição" className="well-3d p-2" value={det.evid} onChange={(x) => setDet({ ...det, evid: x.target.value })} /></div>}
          <div className="flex flex-wrap gap-2">
            <Botao id="salvar-relato" forte desab={busy || !sim || !sel.length} onClick={() => agir(() => chamar(papel, "POST", "relato", { relato: sim, dentes: sel, dataAprox: det.data || undefined, material: det.material || undefined, evidencia: det.evid || undefined }), "Relato gravado no caso.")}>Salvar relato</Botao>
            <Botao id="nao-lembro" desab={busy} onClick={() => agir(() => chamar(papel, "POST", "relato", { relato: "nao_lembro_onde" }), "Registrado: tenho lente mas não sei onde. Exige conferência antes de criar em lote.")}>Tenho, mas não lembro onde</Botao>
          </div>
          {e.etapa === "conferencia_em_lote" && <p className="text-amber-700" role="status">Conferência em lote pendente: o dentista precisa verificar dente a dente antes de qualquer criação automática.</p>}
        </section>)}

      {(papel === "dentista" || papel === "gestor") && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="confirmacao">
          <h3 className="font-black uppercase">2. Confirmação do dentista</h3>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="bg-[#fff3d6]"><th className="p-1 text-left">Dente</th><th>Relato</th><th>Suspeita (simulada)</th><th>Confirmação</th><th>Elegível</th><th>Ação</th></tr></thead><tbody>
            {ORDEM.map((f) => { const r = rel(f); return (<tr key={f} className="border-t" data-testid={`linha-${f}`}><td className="p-1 font-bold">{f}</td><td>{r?.relato ?? "sem resposta"}</td>
              <td title={r?.suspeita_motivo ?? ""}>{r?.suspeita ?? "—"}</td><td>{r?.confirmacao ?? "—"}</td><td>{r?.elegivel ? "sim" : "não"}</td>
              <td className="space-x-1 whitespace-nowrap">{papel === "dentista" && <>
                <Botao id={`conf-ausente-${f}`} desab={busy} onClick={() => agir(() => chamar(papel, "POST", "confirmar", { fdi: f, confirmacao: "ausente", elegivel: true }), `Dente ${f}: ausência de peça confirmada; elegível.`)}>Sem peça, elegível</Botao>
                <Botao id={`conf-presente-${f}`} desab={busy} onClick={() => agir(() => chamar(papel, "POST", "confirmar", { fdi: f, confirmacao: "presente", elegivel: false }), `Dente ${f}: peça existente confirmada; excluído.`)}>Tem peça</Botao></>}</td></tr>); })}
          </tbody></table></div>
          <p className="text-xs">Dentes com relato de lente ou dúvida ficam fora da criação automática até a revisão do dentista. Troca de lente é um fluxo separado (não incluído nesta demonstração).</p>
          {papel === "dentista" && <div className="flex flex-wrap gap-2"><Botao id="projetar" forte desab={busy} onClick={() => agir(async () => { const r = await chamar(papel, "POST", "projetar", { chave: "demo-1" }); setFoco(r.alvo[0] ?? null); }, "Lentes propostas (modo SIMULADO). Créditos liquidados uma única vez.")}>Projetar lentes (150 créditos por dente)</Botao>
            <Botao id="projetar-ia" desab={busy} onClick={() => agir(() => chamar(papel, "POST", "projetar", { chave: "demo-ia-1", modo: "ia_real" }), "Revisão por IA real concluída (parâmetros sintéticos). Créditos liquidados uma única vez.")}>Projetar com revisão de IA real (150 por dente)</Botao>
            <Botao id="projetar-saldo-baixo" desab={busy} onClick={() => agir(() => chamar(papel, "POST", "projetar", { chave: "demo-falha", falharMotor: true }), "")}>Testar falha do motor</Botao></div>}
        </section>)}

      {pecas.length > 0 && papel !== "lab_b" && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="paineis-3">
          <h3 className="font-black uppercase">3. Três painéis sincronizados {foco ? `— dente ${foco}` : ""}</h3>
          <div className="flex gap-1 md:hidden">{["Original", "Projeto", "Peça em corte"].map((t, i) => <Botao key={t} id={`aba-${i}`} forte={aba === i} onClick={() => setAba(i)}>{t}</Botao>)}</div>
          {webgl ? (
            <div className="grid gap-2 md:grid-cols-3" data-testid="tres-paineis-3d">
              {(["original", "projeto", "peca"] as const).map((m, i) => (
                <div key={m} className={aba === i ? "" : "hidden md:block"}>
                  <Painel3D modo={m} titulo={["Arcada original (ilustrativa)", "Sorriso projetado (proposto)", "Peça isolada em corte"][i]!} pecas={pecas} foco={foco} onTocar={(f) => pecas.some((p) => p.fdi === f) && setFoco(f)} vista={vista} setVista={setVista} />
                </div>))}
            </div>
          ) : (
          <div className="grid gap-2 md:grid-cols-3" data-testid="tres-paineis-2d">
            <p className="text-xs text-amber-700 md:col-span-3" role="status">Este navegador não oferece WebGL: mostrando o desenho 2D esquemático.</p>
            <div className={aba === 0 ? "" : "hidden md:block"}><b className="text-xs uppercase">Arcada original (observada)</b><Sorriso sel={[]} destaque={foco} marca={() => "#f4f1ea"} onTocar={(f) => pecas.some((p) => p.fdi === f) && setFoco(f)} /></div>
            <div className={aba === 1 ? "" : "hidden md:block"}><b className="text-xs uppercase">Sorriso projetado (proposto)</b><Sorriso sel={[]} destaque={foco} marca={marcaProj} onTocar={(f) => pecas.some((p) => p.fdi === f) && setFoco(f)} /></div>
            <div className={aba === 2 ? "" : "hidden md:block"}><b className="text-xs uppercase">Peça isolada em corte</b>{peca && <Corte p={peca} ver={peca.versoes.length > 1 ? peca.versoes[peca.versoes.length - 2].parametros : undefined} />}</div>
          </div>)}
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="controles-vista">
            <span data-testid="vista-valores">Vista: azimute {Math.round(vista.az)}°, elevação {Math.round(vista.el)}°, corte {vista.corte.toFixed(2).replace(".", ",")}</span>
            <label className="flex items-center gap-1">Corte<input data-testid="corte" type="range" min={0.05} max={1} step={0.05} value={vista.corte} onChange={(x) => setVista({ ...vista, corte: Number(x.target.value) })} /></label>
            <Botao id="reiniciar-vista" onClick={() => setVista(VISTA_INICIAL)}>Reiniciar vista</Botao>
            <span>Arraste para girar; roda do mouse ou dois dedos para aproximar. A mesma câmera vale nos três painéis.</span>
          </div>
          {peca && <div className="max-w-sm"><b className="text-xs uppercase">Perfil de espessura (mm)</b><Corte p={peca} ver={peca.versoes.length > 1 ? peca.versoes[peca.versoes.length - 2].parametros : undefined} /></div>}
          <p className="text-xs">Geometria ILUSTRATIVA, não clínica: arcada em blocos e casca de lente gerada das espessuras. Rotação, zoom e corte são reais e sincronizados. Verde = acima de 0,45 mm; amarelo = 0,30 a 0,45; vermelho = abaixo de 0,30 mm (limite da máquina).</p>
          <div className="flex flex-wrap gap-2">{pecas.map((p) => <Botao key={p.fdi} id={`peca-${p.fdi}`} forte={peca?.fdi === p.fdi} onClick={() => setFoco(p.fdi)}>Dente {p.fdi} (v{p.versaoAtual})</Botao>)}</div>
          {peca && <div className="grid gap-2 sm:grid-cols-2" data-testid="detalhe-peca">
            <div>Medidas da versão atual: volume <b>{mm(peca.medidas.volumeMm3)} mm³</b>; largura <b>{mm(peca.medidas.caixa.x)} mm</b>; malha {peca.medidas.fechada ? "fechada" : "ABERTA"}.<br />
              Material: {peca.versoes[peca.versoes.length - 1].parametros.material}; cor {peca.versoes[peca.versoes.length - 1].parametros.cor}; translucidez {peca.versoes[peca.versoes.length - 1].parametros.translucidez}; perfil {peca.versoes[peca.versoes.length - 1].parametros.perfil}; textura {peca.versoes[peca.versoes.length - 1].parametros.textura}.<br />
              Aprovações faltantes: <b>{peca.liberacao.faltam.join(", ") || "nenhuma"}</b>. Liberação para fabricação real: <b>bloqueada na demonstração</b>.</div>
            {papel === "dentista" && <div className="space-y-1">{[["espessuraIncisalMm", "Espessura incisal (mm)"], ["espessuraMeioMm", "Espessura meio (mm)"], ["espessuraCervicalMm", "Espessura cervical (mm)"], ["margemDistalMm", "Margem distal (mm)"]].map(([k, t]) => (
              <label key={k} className="flex items-center gap-2 text-xs"><span className="w-44">{t}</span><input data-testid={`ed-${k}`} className="well-3d w-24 p-1" inputMode="decimal" placeholder={String(peca.versoes[peca.versoes.length - 1].parametros[k!])} value={ed[k!] ?? ""} onChange={(x) => setEd({ ...ed, [k!]: x.target.value })} /></label>))}
              <Botao id="salvar-edicao" forte desab={busy} onClick={() => agir(async () => { const m: any = {}; for (const [k, v] of Object.entries(ed)) if (v.trim()) m[k] = Number(v.replace(",", ".")); await chamar(papel, "POST", "editar", { fdi: peca.fdi, versaoBase: peca.versaoAtual, mudanca: m }); setEd({}); }, "Nova versão gravada; versões anteriores preservadas; aprovações da peça invalidadas.")}>Salvar nova versão</Botao></div>}
          </div>}
          <div className="flex flex-wrap gap-2">{(["estetica", "clinica", "tecnica"] as const).map((t) => <Botao key={t} id={`aprovar-${t}`} desab={busy || !peca || (t === "estetica" ? papel !== "paciente" : t === "clinica" ? papel !== "dentista" : papel !== "protetico")} onClick={() => agir(() => chamar(papel, "POST", "aprovar", { fdi: peca.fdi, tipo: t }), `Aprovação ${t} registrada para o dente ${peca.fdi}.`)}>Aprovar {t === "estetica" ? "estética (paciente)" : t === "clinica" ? "clínica (dentista)" : "técnica (protético)"}</Botao>)}</div>
        </section>)}

      {pecas.length > 0 && (papel === "dentista" || papel === "protetico") && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="fabricacao">
          <h3 className="font-black uppercase">4. Conferência de fabricação ({`Fresadora demo FR-4, fictícia`})</h3>
          <div className="flex flex-wrap gap-2"><Botao id="conferir" desab={busy} onClick={() => agir(async () => setConf(await chamar(papel, "GET", "conferir")), "Conferência executada.")}>Conferir compatibilidade</Botao>
            {papel === "dentista" && !ordem && <Botao id="enviar-ordem" forte desab={busy} onClick={() => agir(() => chamar(papel, "POST", "ordem/enviar", {}), "Ordem enviada ao Laboratório Anderson (acesso privado, validade de 7 dias).")}>Enviar ordem ao laboratório</Botao>}</div>
          {(conf ?? Object.fromEntries(pecas.map((p) => [p.fdi, p.fabricacao]))) && Object.entries(conf ?? Object.fromEntries(pecas.map((p) => [p.fdi, p.fabricacao]))).map(([f, r]: any) => (
            <div key={f} data-testid={`conf-${f}`} className={r.ok ? "text-emerald-700" : "text-red-700"}>Dente {f}: {r.ok ? "compatível com os limites validados (itens sem parâmetro contam como não verificados)" : r.problemas.map((p: any) => <div key={p.regiao}>{p.mensagem} Alternativas: {p.alternativas.join("; ")}. Impacto: {brl(p.impactoCustoCentavos)} e {p.impactoPrazoDias} dia(s).</div>)}</div>))}
        </section>)}

      {ordem && (papel === "dentista" || papel === "protetico" || papel === "gestor") && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="ordem">
          <h3 className="font-black uppercase">5. Ordem e laboratório — status: {ordem.status}</h3>
          <p>Prazo {ordem.prazo_dias} dias; valor {brl(ordem.valor_centavos)}. Acesso privado até {new Date(ordem.expira_em).toLocaleDateString("pt-BR")}{ordem.revogada_em ? " (REVOGADO)" : ""}. Sem prontuário completo: só as peças da ordem.</p>
          {papel === "protetico" && (<div className="space-y-1">
            <input aria-label="Anotação" className="well-3d w-full p-2" value={nota.texto} onChange={(x) => setNota({ ...nota, texto: x.target.value })} />
            <label className="flex items-center gap-2 text-xs">Margem distal proposta (mm)<input data-testid="prop-margem" className="well-3d w-20 p-1" value={nota.prop} onChange={(x) => setNota({ ...nota, prop: x.target.value })} /></label>
            <div className="flex flex-wrap gap-2"><Botao id="anotar" forte desab={busy} onClick={() => agir(() => chamar(papel, "POST", "ordem/anotar", { fdi: foco ?? 11, texto: nota.texto, propostaMargemDistalMm: nota.prop.trim() ? Number(nota.prop.replace(",", ".")) : undefined, vista: { azimute: Math.round(vista.az), elevacao: Math.round(vista.el), corte: Number(vista.corte.toFixed(2)) } }), "Anotação gravada com o ângulo e o corte atuais.")}>Anotar na margem distal</Botao>
              <Botao id="audio" desab={busy} onClick={() => agir(async () => {
                const fluxo = await navigator.mediaDevices.getUserMedia({ audio: true }); const rec = new MediaRecorder(fluxo); const parts: Blob[] = [];
                rec.ondataavailable = (ev) => parts.push(ev.data); const fim = new Promise<void>((r) => { rec.onstop = () => r(); }); rec.start(); await new Promise((r) => setTimeout(r, 3000)); rec.stop(); await fim; fluxo.getTracks().forEach((t) => t.stop());
                const blob = new Blob(parts, { type: rec.mimeType }); const b64 = btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
                await chamar(papel, "POST", "ordem/audio", { fdi: foco ?? 11, mime: rec.mimeType || "audio/webm", base64: b64, vista: { azimute: Math.round(vista.az), elevacao: Math.round(vista.el), corte: Number(vista.corte.toFixed(2)) } });
              }, "Áudio de 3 segundos gravado com o ângulo atual (sem transcrição automática).")}>Gravar áudio (3 s)</Botao>
              <Botao id="devolver" desab={busy} onClick={() => agir(() => chamar(papel, "POST", "ordem/devolver", {}), "Ordem devolvida ao dentista.")}>Devolver ao dentista</Botao></div></div>)}
          {notas.map((n, i) => (<div key={i} className="well-3d p-2 text-xs" data-testid={`nota-${i}`}>Dente {n.fdi}, região {n.regiao ?? "—"}: “{n.texto}”. Vista salva: azimute {n.vista.azimute}°, elevação {n.vista.elevacao}°, corte {n.vista.corte}. Proposta: {n.propostaMargemDistalMm === null ? "sem medida (pede esclarecimento)" : `${mm(n.propostaMargemDistalMm)} mm`}. Impacto: {brl(0)} e 0 dia(s).
            {papel === "dentista" && ordem.status !== "ajuste_aceito" && <span className="ml-2 space-x-1"><Botao id={`aceitar-${i}`} forte desab={busy} onClick={() => { setFoco(n.fdi); void agir(() => chamar(papel, "POST", "ordem/decidir", { decisao: "aceitar", notaIndice: i }), `Ajuste aceito só no dente ${n.fdi}; o outro dente permanece intacto.`); }}>Aceitar ajuste</Botao>
              <Botao id={`pedir-${i}`} desab={busy} onClick={() => agir(() => chamar(papel, "POST", "ordem/decidir", { decisao: "pedir_ajuste", notaIndice: i }), "Pedido de novo ajuste registrado.")}>Devolver</Botao></span>}</div>))}
          {papel === "dentista" && <Botao id="revogar" desab={busy || !!ordem.revogada_em} onClick={() => agir(() => chamar(papel, "POST", "ordem/revogar", {}), "Acesso do laboratório revogado.")}>Revogar acesso do laboratório</Botao>}
        </section>)}
      {papel === "lab_b" && <section className="panel-3d-sub p-3" data-testid="lab-b">Laboratório B (fictício): nenhuma ordem concedida. Sem acesso a casos, pacientes ou arquivos.</section>}

      {pecas.length > 0 && papel === "dentista" && (
        <section className="panel-3d-sub space-y-2 p-3" data-testid="cotacao-pacote">
          <h3 className="font-black uppercase">Cotação, pacote e plano (valores fictícios)</h3>
          <div className="flex flex-wrap gap-2">
            <Botao id="cotar" desab={busy} onClick={() => agir(async () => setCot(await chamar(papel, "GET", "cotacao")), "Cotação calculada.")}>Cotar laboratórios</Botao>
            <Botao id="gerar-pacote" desab={busy} onClick={() => agir(async () => setPacote(await chamar(papel, "GET", "pacote")), "Pacote STL e GLB gerado com manifesto.")}>Gerar pacote (STL, GLB e manifesto)</Botao>
            <Botao id="assinar-plano" desab={busy} onClick={() => agir(async () => { await chamar(papel, "POST", "plano/assinar", { nivel }); await chamar(papel, "POST", "plano/renovar", { competencia: new Date().toISOString().slice(0, 7) }); }, `Plano ${nivel} assinado e competência atual renovada (sem cobrança real).`)}>Assinar plano e renovar mês</Botao>
            <select aria-label="Nível" data-testid="nivel" className="well-3d p-1 text-xs" value={nivel} onChange={(x) => setNivel(x.target.value)}><option value="essencial">Essencial (1x)</option><option value="avancado">Avançado (1,5x)</option><option value="premium">Premium (2x)</option></select>
          </div>
          {cot && <table className="w-full text-xs" data-testid="tabela-cotacao"><thead><tr className="bg-[#fff3d6]"><th className="text-left">Laboratório</th><th>Atende</th><th>Total</th><th>Prazo</th><th className="text-left">Motivo</th></tr></thead><tbody>{cot.map((c) => <tr key={c.lab}><td>{c.nome}</td><td>{c.atende ? "sim" : "não"}</td><td>{brl(c.totalCentavos)}</td><td>{c.prazoDias} dia(s)</td><td>{c.motivo ?? c.observacao}</td></tr>)}</tbody></table>}
          {pacote && <ul className="text-xs" data-testid="manifesto">{pacote.manifesto.arquivos.map((a: any) => <li key={a.nome}>{a.nome} · {a.bytes} bytes · SHA-256 {a.sha256.slice(0, 16)}…</li>)}<li>{pacote.manifesto.aviso}</li></ul>}
        </section>)}
      <section className="panel-3d-sub space-y-1 p-3" data-testid="financeiro">
        <h3 className="font-black uppercase">6. Créditos e valores (sem cobrança real)</h3>
        {e.extratoMonetario && <p data-testid="extrato-monetario">Comissão por serviço (exemplo editável 3% e 5%): clínica paga <b>{brl(e.extratoMonetario.clinicaPagaCentavos)}</b>; laboratório recebe <b>{brl(e.extratoMonetario.laboratorioRecebeCentavos)}</b>; plataforma bruto <b>{brl(e.extratoMonetario.plataformaBrutoCentavos)}</b>.</p>}
        {e.dono && <div data-testid="painel-dono"><p>{e.dono.pacoteSimulado.creditos} créditos por {brl(e.dono.pacoteSimulado.precoCentavos)}. {e.dono.pacoteSimulado.observacao}</p>
          <table className="w-full text-xs"><thead><tr className="bg-[#fff3d6]"><th className="text-left">Operação</th><th>Créditos</th><th>Custo real</th><th>Preço +200%</th><th>Preço +300%</th></tr></thead><tbody>
            {e.dono.custos.map((c: any) => <tr key={c.operacao}><td>{c.rotulo}</td><td>{c.creditos}</td><td>{brl(c.custoRealCentavos)}</td><td>{brl(c.preco200Centavos)}</td><td>{brl(c.preco300Centavos)}</td></tr>)}</tbody></table>
          <p>Créditos consumidos (liquidados): {e.dono.consumoLiquidado}. Custo real de IA medido: R$ 0,00 (nenhuma chamada real feita).</p></div>}
        <details><summary>Extrato de créditos por operação</summary><ul className="text-xs" data-testid="extrato-creditos">{e.extrato.map((x: any, i: number) => <li key={i}>{x.dono} · {x.operacao} · {x.tipo} · {x.valor}</li>)}</ul></details>
      </section>

      {e.medidoIA && e.medidoIA.chamadasReais > 0 && (
        <section className="panel-3d-sub space-y-1 p-3" data-testid="ia-real">
          <h3 className="font-black uppercase">Revisão por IA real (medida)</h3>
          <p>Modelo {e.medidoIA.modelos.join(", ")}; {e.medidoIA.chamadasReais} chamada(s); {e.medidoIA.tokensEntrada} tokens de entrada e {e.medidoIA.tokensSaida} de saída; latência média {e.medidoIA.latenciaMediaMs} ms. Custo em reais não calculado: preço por token não verificado. Entrada: só parâmetros fictícios em texto, sem imagem.</p>
          <ul className="list-disc pl-4 text-xs">{e.revisoesIA.flatMap((r: any) => r.observacoes.map((o: any, i: number) => <li key={`${r.fdi}-${i}`}>Dente {r.fdi}, {o.regiao}, {o.severidade}: {o.texto}</li>))}</ul>
          <p className="text-xs">Observação de engenharia de fabricação; não é diagnóstico.</p>
        </section>)}
      <section className="panel-3d-sub p-3" data-testid="linha-tempo">
        <h3 className="font-black uppercase">7. Linha do tempo do caso (histórico persistido)</h3>
        <ol className="max-h-40 overflow-y-auto text-xs">{e.eventos.map((v: any, i: number) => <li key={i}>{new Date(v.em).toLocaleTimeString("pt-BR")} · {v.papel} · {v.tipo}{v.fdi ? ` · dente ${v.fdi}` : ""}</li>)}</ol>
      </section>
      <section className="panel-3d-sub p-3 text-xs" data-testid="transparencia">
        <h3 className="font-black uppercase">Efetivo, simulado e não verificado</h3>
        <ul className="list-disc pl-4"><li><b>Efetivo:</b> gravação no banco, créditos com reserva e liquidação, versões, aprovações, acesso do laboratório, extrato.</li>
          {Object.entries(e.transparencia).map(([k, v]) => <li key={k}><b>{k}:</b> {String(v)}</li>)}</ul>
      </section>
    </div>);
}
