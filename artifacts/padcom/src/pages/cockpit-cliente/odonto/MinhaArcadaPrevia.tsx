// Prévia privada do Odontograma 3D em "Minha Arcada". Roda 100% no navegador do Dr. Caio:
// o STL escolhido NÃO é enviado, copiado nem gravado. Fundo = risca de giz oficial do Paxter.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Object3D } from "three";
import { Download, FileUp } from "lucide-react";
import { VitrineGrade } from "./VitrineGrade";
import { BotaoMatrix } from "./matrix/BotaoMatrix";
import { ClienteOdontoContexto } from "./matrix/estudoGravado";
import { ProvedorMatrix, useMatrixEstado } from "./matrix/MatrixControle";
import {
  lerGlb, lerStl, provarIdaEVolta, type Arcada, type StlLido,
} from "./arcadaPrevia";
import { baixarSalvo, gravarImportacao, listarSalvos, type ExameSalvo } from "./odontoApi";
import { importarArquivos, type ResultadoImportacao } from "./importacaoArcada";
import { conferirIdentidade, formatarCpf, formatarDataBr, normalizarNascimento } from "./conferenciaIdentidade";

type Selo = "verificado" | "nao_verificado";
interface Prova { rotulo: string; selo: Selo; detalhe: string }

const fmt = (n: number): string => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const lerArquivo = (f: File): Promise<ArrayBuffer> => f.arrayBuffer();

function baixarBytes(bytes: ArrayBuffer, nome: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  const a = document.createElement("a");
  a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function MinhaArcadaPrevia({ escuro, clienteNome = "", clienteId, clienteCpf = null, clienteNascimento = null, vista = "paineis" }: { escuro: boolean; clienteNome?: string; clienteId?: number; clienteCpf?: string | null; clienteNascimento?: string | null; vista?: "paineis" | "arquivos" }) {
  const [salvos, setSalvos] = useState<ExameSalvo[] | null>(null);
  const [gravacao, setGravacao] = useState<string | null>(null);
  const recarregar = () => { if (clienteId) listarSalvos(clienteId).then(setSalvos).catch((e: Error) => setErro(`Não consegui ler os exames gravados: ${e.message}`)); };
  useEffect(recarregar, [clienteId]); // eslint-disable-line react-hooks/exhaustive-deps
  async function gravar(alvo: ResultadoImportacao | null = importado) {
    if (!clienteId || !alvo) return;
    setErro(null); setGravacao("Gravando 0 de ...");
    try {
      const r = await gravarImportacao(clienteId, alvo.zipOriginal, alvo.itens, (f, t) => setGravacao(`Gravando ${f} de ${t}`));
      setGravacao(`Gravado: ${r.gravados} novo(s), ${r.jaExistiam} já existia(m).${r.falhas.length ? ` NÃO gravados (${r.falhas.length}).` : ""}`);
      if (r.falhas.length) setErro(`Estes arquivos não foram gravados: ${r.falhas.join(" | ")}`);
      recarregar();
    } catch (e) { setGravacao(null); setErro(`Gravação interrompida: ${(e as Error).message}. O que já foi gravado continua salvo.`); }
  }
  async function baixarGravado(x: ExameSalvo) {
    try { baixarBytes(await baixarSalvo(x.id), x.file_name ?? x.title, "application/octet-stream"); } catch (e) { setErro((e as Error).message); }
  }
  async function abrirGravado(x: ExameSalvo) {
    setErro(null);
    const turno = ++abertura.current;
    const nome = (x.file_name ?? x.title).toUpperCase();
    const arc: Arcada | null = /SUPERIOR|UPPER/.test(nome) ? "superior" : /INFERIOR|LOWER/.test(nome) ? "inferior" : null;
    if (!/\.STL$/.test(nome) || !arc) { setErro("Só abro do prontuário um STL de arcada superior ou inferior."); return; }
    try {
      const bytes = await baixarSalvo(x.id);
      if (turno !== abertura.current) return;
      const lido = lerStl(bytes);
      setStl((atual) => { atual[arc]?.geometria.dispose(); return { ...atual, [arc]: { ...lido, nome: x.file_name ?? x.title } }; });
    } catch (e) { setErro(`${x.file_name}: ${(e as Error).message}`); }
  }
  const [importado, setImportado] = useState<ResultadoImportacao | null>(null);
  const [conferencia, setConferencia] = useState<ReturnType<typeof conferirIdentidade> | null>(null);
  const refImp = useRef<HTMLInputElement>(null);

  const abertura = useRef(0);
  async function reabrirZip(x: ExameSalvo) {
    const turno = ++abertura.current;
    setErro(null);
    try {
      const bytes = await baixarSalvo(x.id);
      if (turno !== abertura.current) return;
      const arquivo = new File([bytes], x.file_name ?? x.title, { type: "application/zip" });
      const r = await importarArquivos([arquivo], clienteNome || "CLIENTE");
      if (turno !== abertura.current) return;
      aplicarImportacao(r, true);
    } catch (e) {
      if (turno === abertura.current) setErro("Falha ao reabrir ZIP: " + (e as Error).message);
    }
  }
  async function importar(lista: FileList | null) {
    if (!lista || lista.length === 0) return;
    const turno = ++abertura.current;
    setErro(null);
    try {
      const r = await importarArquivos([...lista], clienteNome || "CLIENTE");
      if (turno === abertura.current) aplicarImportacao(r);
    } catch (e) { setErro((e as Error).message); }
  }
  function aplicarImportacao(r: ResultadoImportacao, jaSalvo = false) {
    abertura.current++;
    if (r.zipOriginal) {
      setStl({});
      setGlb(null);
      setIda(null);
      setGravacao(jaSalvo ? "ZIP reaberto sem nova gravação." : null);
    }
    setImportado(r);
    // Conferência de identidade: confirmado = grava sozinho, sem botão. Não confirmado = segue o processo e avisa.
    const c = conferirIdentidade({ nomesArquivos: [...r.itens.map((i) => i.nomeOriginal), ...(r.zipOriginal ? [r.zipOriginal.nome] : [])], clienteNome, clienteCpf, clienteNascimento });
    setConferencia(c);
    if (!jaSalvo && c.status === "confirmado" && clienteId) void gravar(r);
    else if (!jaSalvo && c.status === "nao_confirmado") setGravacao("Arcada NÃO confirmada para este cliente: não gravei sozinho.");
    {
      for (const arc of ["superior", "inferior"] as Arcada[]) {
        const papel = arc === "superior" ? "ARCADA SUPERIOR" : "ARCADA INFERIOR";
        const it = r.itens.find((i) => i.papel === papel && i.extensao === "stl");
        if (!it) continue;
        try {
          const lido = lerStl(it.bytes.slice(0));
          setStl((atual) => { atual[arc]?.geometria.dispose(); return { ...atual, [arc]: { ...lido, nome: it.nomeNovo } }; });
        } catch (e) { setErro(`${it.nomeOriginal}: ${(e as Error).message}`); }
      }
    }
  }

  // Carga automática: o que já foi gravado no prontuário volta sozinho para a ferramenta.
  const cargaFeita = useRef<number | null>(null);
  useEffect(() => {
    if (!clienteId || !salvos || salvos.length === 0 || cargaFeita.current === clienteId) return;
    cargaFeita.current = clienteId;
    if (abertura.current > 0) return;
    void (async () => {
      try {
        const casa = (x: ExameSalvo, arc: Arcada) => /\.stl$/i.test(x.file_name ?? "") && (x.papel === (arc === "superior" ? "ARCADA SUPERIOR" : "ARCADA INFERIOR") || new RegExp(arc === "superior" ? "SUPERIOR|UPPER" : "INFERIOR|LOWER", "i").test(x.file_name ?? ""));
        const ultimo = salvos.find(s => /\.(zip|stl)$/i.test(s.file_name ?? s.title));
        if (ultimo && /\.zip$/i.test(ultimo.file_name ?? ultimo.title) && import.meta.env.DEV) { await reabrirZip(ultimo); return; }
        let achou = false;
        for (const arc of ["superior", "inferior"] as Arcada[]) {
          const x = salvos.find((s) => casa(s, arc));
          if (x) { achou = true; await abrirGravado(x); }
        }
        if (achou) return;
        const zip = salvos.find((s) => s.papel === "ZIP ORIGINAL" || /\.zip$/i.test(s.file_name ?? ""));
        if (!zip) return;
        const nome = zip.file_name ?? zip.title;
        const bytes = await baixarSalvo(zip.id);
        aplicarImportacao(await importarArquivos([new File([bytes], nome, { type: "application/zip" })], clienteNome || "CLIENTE"), true);
      } catch (e) { setErro(`Não consegui reabrir o que já estava gravado: ${(e as Error).message}`); }
    })();
  }, [salvos, clienteId]); // eslint-disable-line react-hooks/exhaustive-deps

  const [stl, setStl] = useState<Partial<Record<Arcada, StlLido & { nome: string }>>>({});
  const [glb, setGlb] = useState<{ nome: string; cena: Object3D; temCor: boolean; triangulos: number } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ida, setIda] = useState<Awaited<ReturnType<typeof provarIdaEVolta>> | null>(null);
  const refSup = useRef<HTMLInputElement>(null);
  const refInf = useRef<HTMLInputElement>(null);
  const refGlb = useRef<HTMLInputElement>(null);

  const matrix = useMatrixEstado();
  const descartarMatrix = matrix.descartar;
  const geometrias = useMemo(() => (["superior", "inferior"] as Arcada[]).flatMap((a) => stl[a] ? [stl[a]!.geometria] : []), [stl]);

  useEffect(() => () => { Object.values(stl).forEach((s) => s?.geometria.dispose()); }, [stl]);
  // Trocou o exame (ou nenhum STL): o resultado antigo não pode ser reaproveitado sobre outro scan.
  useEffect(() => { descartarMatrix(); }, [geometrias, descartarMatrix]);

  // Prova de exportação real: roda sempre que há STL, sem enviar nada ao servidor.
  useEffect(() => {
    let vivo = true;
    setIda(null);
    if (geometrias.length === 0) return;
    provarIdaEVolta(geometrias).then((r) => { if (vivo) setIda(r); }).catch((e: unknown) => { if (vivo) setErro(`Exportação GLB falhou: ${(e as Error).message}`); });
    return () => { vivo = false; };
  }, [geometrias]);

  async function abrirStl(arcada: Arcada, f: File | undefined) {
    if (!f) return;
    const turno = ++abertura.current;
    setErro(null);
    try {
      const bytes = await lerArquivo(f);
      if (turno !== abertura.current) return;
      const lido = lerStl(bytes);
      setStl((atual) => { atual[arcada]?.geometria.dispose(); return { ...atual, [arcada]: { ...lido, nome: f.name } }; });
    } catch (e) { setErro(`${f.name}: ${(e as Error).message}`); }
  }
  async function abrirGlb(f: File | undefined) {
    if (!f) return;
    const turno = ++abertura.current;
    setErro(null);
    try {
      const { cena, info } = await lerGlb(await lerArquivo(f));
      if (turno !== abertura.current) return;
      setGlb({ nome: f.name, cena, temCor: info.temCor, triangulos: info.estatistica.triangulos });
    } catch (e) { setErro(`${f.name}: ${(e as Error).message}`); }
  }
  function baixarGlb() {
    if (!ida) return;
    const url = URL.createObjectURL(new Blob([ida.glb], { type: "model/gltf-binary" }));
    const a = document.createElement("a");
    a.href = url; a.download = "arcada-sem-acabamento.glb"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  const provas: Prova[] = [];
  for (const a of ["superior", "inferior"] as Arcada[]) {
    const s = stl[a];
    provas.push(s
      ? { rotulo: `STL ${a}`, selo: "verificado", detalhe: `${s.nome}: ${fmt(s.estatistica.triangulos)} triângulos, ${s.formato}, ${fmt(s.bytes / 1024)} KB, caixa ${fmt(s.estatistica.largura)} x ${fmt(s.estatistica.profundidade)} x ${fmt(s.estatistica.altura)} (${s.estatistica.unidade})` }
      : { rotulo: `STL ${a}`, selo: "nao_verificado", detalhe: "Nenhum arquivo aberto." });
  }
  provas.push(ida
    ? { rotulo: "Exportação GLB (código portado)", selo: ida.ok ? "verificado" : "nao_verificado", detalhe: ida.ok ? `GLB gerado (${fmt(ida.glb.byteLength / 1024)} KB), reaberto e com os mesmos ${fmt(ida.obtido)} triângulos. Sem cor: o STL não traz cor.` : `Divergência: esperado ${ida.esperado}, reaberto ${ida.obtido}.` }
    : { rotulo: "Exportação GLB (código portado)", selo: "nao_verificado", detalhe: "Abra um STL para provar." });
  provas.push(glb
    ? { rotulo: "GLB aberto", selo: "verificado", detalhe: `${glb.nome}: ${fmt(glb.triangulos)} triângulos. ${glb.temCor ? "Traz cor ou textura no arquivo." : "Sem cor nem textura no arquivo: não é GLB colorido."}` }
    : { rotulo: "GLB aberto", selo: "nao_verificado", detalhe: "Nenhum GLB aberto." });
  provas.push({ rotulo: "Acabamento colorido, lentes, gengiva, implantes, IA", selo: "nao_verificado", detalhe: "Ainda não portados: dependem do restante da integração e, no caso da IA, de decisão e créditos." });

  const emArquivos = vista === "arquivos";
  return (
    <div className="space-y-3" data-testid="arcada-previa">
      <div className={emArquivos ? "space-y-3" : "hidden"} data-testid="arquivos-grupo">
      <div className="panel-3d-sub flex flex-wrap items-center gap-2 p-3">
        <strong className="mr-auto text-xs uppercase tracking-wide">Prévia privada — roda só neste navegador, nada é enviado</strong>
        <input ref={refSup} type="file" accept=".stl" hidden data-testid="arcada-input-superior" onChange={(e) => { void abrirStl("superior", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refInf} type="file" accept=".stl" hidden data-testid="arcada-input-inferior" onChange={(e) => { void abrirStl("inferior", e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refGlb} type="file" accept=".glb" hidden data-testid="arcada-input-glb" onChange={(e) => { void abrirGlb(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={refImp} type="file" accept=".zip,.stl,.pdf" multiple hidden data-testid="arcada-input-importar" onChange={(e) => { void importar(e.target.files); e.target.value = ""; }} />
        <button type="button" data-testid="arcada-importar" className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refImp.current?.click()}><FileUp size={14} />Importar ZIP ou STL</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refSup.current?.click()}><FileUp size={14} />Abrir STL superior</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refInf.current?.click()}><FileUp size={14} />Abrir STL inferior</button>
        <button type="button" className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => refGlb.current?.click()}><FileUp size={14} />Abrir GLB</button>
        <button type="button" disabled={!ida?.ok} className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50" onClick={baixarGlb}><Download size={14} />Baixar GLB sem acabamento</button>
      </div>

      </div>
      {erro && <div role="alert" data-testid="arcada-erro" className="panel-3d-sub p-3 text-xs font-bold text-red-600">{erro}</div>}

      <div className={emArquivos ? "space-y-3" : "hidden"} data-testid="arquivos-grupo-2">
      <div className="panel-3d-sub space-y-2 p-3" data-testid="arcada-conferencia">
        <strong className="text-xs uppercase tracking-wide">Conferência de identidade do exame</strong>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Nome no arquivo", conferencia?.nomeNoArquivo ?? null, "cf-nome-arquivo"],
            ["CPF no arquivo", conferencia?.cpfNoArquivo ?? null, "cf-cpf-arquivo"],
            ["Nascimento no arquivo", conferencia?.nascimentoNoArquivo ?? null, "cf-nasc-arquivo"],
            ["Resultado da conferência", conferencia ? (conferencia.status === "confirmado" ? "CONFIRMADA" : conferencia.status === "nao_confirmado" ? "NÃO CONFIRMADA" : null) : null, "cf-resultado"],
            ["Nome no cadastro", clienteNome || null, "cf-nome-cadastro"],
            ["CPF no cadastro", formatarCpf(clienteCpf), "cf-cpf-cadastro"],
            ["Nascimento no cadastro", formatarDataBr(normalizarNascimento(clienteNascimento)), "cf-nasc-cadastro"],
            ["Gravação no prontuário", gravacao, "cf-gravacao"],
          ].map(([titulo, valor, id]) => (
            <div key={id} className="bevel-3d flex min-h-[64px] flex-col gap-1 p-2" data-testid={id}>
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{titulo}</span>
              <span className={`break-words text-xs font-black ${id === "cf-resultado" && valor === "NÃO CONFIRMADA" ? "text-red-600" : ""}`}>{valor ?? "—"}</span>
            </div>
          ))}
        </div>
        {conferencia && conferencia.motivos.length > 0 && (
          <div className="bevel-3d p-2 text-[11px] font-bold" data-testid="cf-motivos">{conferencia.motivos.join(" ")}</div>
        )}
      </div>

      <div className="panel-3d-sub space-y-2 p-3" data-testid="arcada-importados">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="mr-auto text-xs uppercase tracking-wide">Arquivos importados ({importado?.itens.length ?? 0}) — renomeados no padrão AA.MM.DD</strong>
          <button type="button" data-testid="arcada-baixar-zip" disabled={!importado?.zipOriginal} className="btn-3d-soft flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50"
            onClick={() => importado?.zipOriginal && baixarBytes(importado.zipOriginal.bytes, importado.zipOriginal.nome, "application/zip")}>
            <Download size={14} />Baixar o ZIP original inteiro
          </button>
        </div>
        {!importado || importado.itens.length === 0 ? (
          <div className="bevel-3d p-2 text-xs text-muted-foreground">Nenhum arquivo importado nesta sessão.</div>
        ) : (
          <ul className="space-y-2">
            {importado.itens.map((it) => (
              <li key={it.id} data-testid="arcada-item" className="bevel-3d flex flex-wrap items-center gap-2 p-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-black" data-testid="arcada-nome-novo">{it.nomeNovo}</div>
                  <div className="text-[11px] text-muted-foreground" data-testid="arcada-origem">
                    Origem: {it.nomeOriginal} — dentro de {it.origem} — data do exame: {it.dataExame} ({it.fonteData})
                  </div>
                </div>
                <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs"
                  onClick={() => baixarBytes(it.bytes, it.nomeNovo, it.extensao === "pdf" ? "application/pdf" : "model/stl")}>
                  <Download size={12} />Baixar
                </button>
              </li>
            ))}
          </ul>
        )}
        {importado && importado.ignorados.length > 0 && (
          <p className="text-[11px] text-muted-foreground">Não renomeados: {importado.ignorados.join("; ")}.</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" data-testid="arcada-gravar" disabled={!clienteId || !importado || (gravacao?.startsWith("Gravando") ?? false)} className="btn-3d flex items-center gap-1 px-3 py-1.5 text-xs disabled:opacity-50" onClick={() => void gravar()}>
            <Download size={14} />Gravar no prontuário deste cliente
          </button>
          <span className="text-xs font-bold" data-testid="arcada-gravacao">{gravacao ?? ""}</span>
        </div>
      </div>

      <div className="panel-3d-sub space-y-2 p-3" data-testid="arcada-salvos">
        <strong className="text-xs uppercase tracking-wide">Já gravados no prontuário ({salvos?.length ?? 0})</strong>
        {!salvos || salvos.length === 0 ? (
          <div className="bevel-3d p-2 text-xs text-muted-foreground">Nada gravado ainda para este cliente.</div>
        ) : (
          <ul className="space-y-2">
            {salvos.map((x) => (
              <li key={x.id} data-testid="arcada-salvo" className="bevel-3d flex flex-wrap items-center gap-2 p-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-xs font-black">{x.file_name ?? x.title}</div>
                  <div className="text-[11px] text-muted-foreground">{x.nome_origem ? `Origem: ${x.nome_origem}` : "Origem: envio direto"}{x.data_exame ? ` — data do exame: ${x.data_exame}` : ""}</div>
                </div>
                <button type="button" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs" onClick={() => void baixarGravado(x)}><Download size={12} />Baixar</button>
                {import.meta.env.DEV && /\.zip$/i.test(x.file_name ?? x.title) && <button type="button" className="btn-3d-soft px-2 py-1 text-xs" onClick={() => void reabrirZip(x)}>Abrir conteúdo</button>}
                {/\.stl$/i.test(x.file_name ?? "") && <button type="button" data-testid="arcada-abrir-gravado" className="btn-3d-soft flex items-center gap-1 px-2 py-1 text-xs" onClick={() => void abrirGravado(x)}><FileUp size={12} />Abrir</button>}
              </li>
            ))}
          </ul>
        )}
      </div>

      </div>

      <div className={emArquivos ? "hidden" : "space-y-2"} data-testid="paineis-grupo">
        <ProvedorMatrix valor={matrix}>
          {import.meta.env.DEV && <BotaoMatrix temExame={geometrias.length > 0} controle={matrix} />}
          <ClienteOdontoContexto.Provider value={clienteId ?? null}><VitrineGrade escuro={escuro} dados={{ stl, glb }} /></ClienteOdontoContexto.Provider>
        </ProvedorMatrix>
        <p className="text-[11px] text-muted-foreground">Arraste para girar. Role ou pince para aproximar. Importar, abrir e baixar arquivos fica na aba Arquivos. <a data-testid="atlas-link-direto" className="font-bold underline" href={`${import.meta.env.BASE_URL}atlas-4d`} target="_blank" rel="noreferrer">Abrir o Atlas 4D em tela cheia</a>.</p>
      </div>

      <div className={emArquivos ? "panel-3d-sub overflow-x-auto p-0" : "hidden"} data-testid="arcada-provas">
        <table className="w-full text-left text-xs">
          <thead><tr><th className="p-2">Item</th><th className="p-2">Situação</th><th className="p-2">O que foi visto</th></tr></thead>
          <tbody>
            {provas.map((p) => (
              <tr key={p.rotulo} data-selo={p.selo} className="border-t border-border/50 align-top">
                <td className="p-2 font-bold">{p.rotulo}</td>
                <td className="p-2 font-black">{p.selo === "verificado" ? "VERIFICADO" : "NÃO VERIFICADO"}</td>
                <td className="p-2">{p.detalhe}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
