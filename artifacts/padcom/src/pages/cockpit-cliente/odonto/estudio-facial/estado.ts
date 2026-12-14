// Estado do Estúdio Facial. Com cliente identificado, cada importação válida também é guardada em
// armazenamento privado (por clínica e cliente, no servidor). Se a gravação falhar, o arquivo continua
// só na prévia local e a tela avisa. O modelo de demonstração nunca é gravado.
import { useCallback, useEffect, useRef, useState } from "react";
import { ehMp4, LIMITE_IMAGEM, LIMITE_VIDEO, tipoImagem } from "./validacao";
import { carregarDemonstracao, carregarModelo } from "./modelos";
import * as api from "./api";
import type { Conteudo, ConfigPainel, EstadoEstudio, Midia, Vista } from "./tipos";

export type ChaveFotos = "antes" | "depois" | "cenario" | "exame";

const painel = (ativo: boolean, conteudo: Conteudo): ConfigPainel => ({ ativo, conteudo, vista: "frente", zoom: 1, reinicio: 0 });
export const inicial = (): EstadoEstudio => ({
  antes: {}, depois: {}, cenario: {}, exame: {}, referencia: null, modelo: null, demo: null, camadaImplante: null,
  implante: { opacidade: 0.6, modo: "ambos", lateralidade: "nao_informada" },
  // Painel 1 = Antes real, Painel 2 = Depois real (ligados); Painel 3 disponível, desligado e vazio.
  paineis: [painel(true, "antes"), painel(true, "depois"), painel(false, "vazio")],
  vincular: false, expandido: null, regioes: [],
});

export type Persistencia = { estado: "sem_cliente" | "carregando" | "ok" | "falha"; mensagem: string | null };

export function useEstudio(clienteId: number | null, ativo = true) {
  const [est, setEst] = useState<EstadoEstudio>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [persist, setPersist] = useState<Persistencia>({ estado: clienteId ? "carregando" : "sem_cliente", mensagem: null });
  const urls = useRef<Set<string>>(new Set());
  useEffect(() => { const u = urls.current; return () => { u.forEach((x) => URL.revokeObjectURL(x)); }; }, []);

  const novaUrl = (bytes: ArrayBuffer, tipo: string) => { const u = URL.createObjectURL(new Blob([bytes], { type: tipo })); urls.current.add(u); return u; };
  const solta = (m?: Midia | null) => { if (m) { URL.revokeObjectURL(m.url); urls.current.delete(m.url); } };

  // Carrega o que já está guardado para este cliente, uma vez por abertura do prontuário.
  const carregado = useRef(false);
  useEffect(() => {
    if (!clienteId || !ativo || carregado.current) return;
    carregado.current = true;
    (async () => {
      try {
        const lista = await api.listar(clienteId);
        const novo = inicial();
        const base = { ...novo };
        for (const a of lista) {
          const bytes = await api.baixar(clienteId, a.id);
          if (a.tipo === "modelo3d") {
            const m = { ...(await carregarModelo(bytes, a.nome, "cliente")), id: a.id };
            if (a.slot === "modelo") base.modelo = m; else if (a.slot === "implante") base.camadaImplante = m;
            continue;
          }
          const midia: Midia = { id: a.id, nome: a.nome, url: novaUrl(bytes, a.mime), tipo: a.tipo === "video" ? "video" : "imagem", data: a.tomadaEm ?? "", origem: a.origem };
          if (a.slot === "referencia") base.referencia = midia;
          else if (a.slot === "antes" || a.slot === "depois" || a.slot === "cenario" || a.slot === "exame") base[a.slot] = { ...base[a.slot], [a.vista]: midia };
        }
        setEst((e) => ({ ...e, antes: base.antes, depois: base.depois, cenario: base.cenario, exame: base.exame, referencia: base.referencia, modelo: base.modelo, camadaImplante: base.camadaImplante }));
        setPersist({ estado: "ok", mensagem: lista.length ? `${lista.length} arquivo(s) guardado(s) carregado(s).` : null });
      } catch (x) {
        carregado.current = false;
        setPersist({ estado: "falha", mensagem: `Arquivos guardados não carregados: ${(x as Error).message}` });
      }
    })();
  }, [clienteId, ativo]);

  const guardar = useCallback(async (slot: api.SlotApi, vista: Vista | "unica", bytes: ArrayBuffer, nome: string, extra?: { tomadaEm?: string; origem?: string }): Promise<number | undefined> => {
    if (!clienteId) return undefined;
    try { const r = await api.enviar(clienteId, slot, vista, bytes, nome, extra); setPersist({ estado: "ok", mensagem: `Guardado com segurança: ${nome}.` }); return r.id; }
    catch (x) { setPersist({ estado: "falha", mensagem: `Não foi guardado (${nome}): ${(x as Error).message} Ele continua só na prévia local.` }); return undefined; }
  }, [clienteId]);

  const importarFoto = useCallback(async (chave: ChaveFotos, vista: Vista, f: File | undefined) => {
    if (!f) return;
    setErro(null);
    try {
      const bytes = await f.arrayBuffer();
      if (bytes.byteLength > LIMITE_IMAGEM) throw new Error("acima de 25 MB.");
      const tipo = tipoImagem(new Uint8Array(bytes));
      if (!tipo) throw new Error("o conteúdo não é JPG, PNG ou WEBP (a extensão sozinha não basta).");
      const m: Midia = { nome: f.name, url: novaUrl(bytes, tipo), tipo: "imagem", data: "", origem: "Importação local" };
      setEst((e) => { const antigo = e[chave][vista]; if (antigo) { solta(antigo); } return { ...e, [chave]: { ...e[chave], [vista]: m } }; });
      const id = await guardar(chave, vista, bytes, f.name);
      if (id) setEst((e) => (e[chave][vista]?.url === m.url ? { ...e, [chave]: { ...e[chave], [vista]: { ...m, id } } } : e));
    } catch (x) { setErro(`${f.name}: ${(x as Error).message}`); }
  }, [guardar]);

  const importarReferencia = useCallback(async (f: File | undefined) => {
    if (!f) return;
    setErro(null);
    try {
      const bytes = await f.arrayBuffer();
      const u8 = new Uint8Array(bytes);
      const img = tipoImagem(u8);
      let m: Midia;
      if (img) {
        if (bytes.byteLength > LIMITE_IMAGEM) throw new Error("foto acima de 25 MB.");
        m = { nome: f.name, url: novaUrl(bytes, img), tipo: "imagem", data: "", origem: "Importação local" };
      } else if (ehMp4(u8)) {
        if (bytes.byteLength > LIMITE_VIDEO) throw new Error("vídeo acima de 100 MB.");
        m = { nome: f.name, url: novaUrl(bytes, "video/mp4"), tipo: "video", data: "", origem: "Importação local" };
      } else throw new Error("o conteúdo não é foto (JPG, PNG, WEBP) nem vídeo MP4.");
      setEst((e) => { solta(e.referencia); return { ...e, referencia: m }; });
      const id = await guardar("referencia", "unica", bytes, f.name);
      if (id) setEst((e) => (e.referencia?.url === m.url ? { ...e, referencia: { ...m, id } } : e));
    } catch (x) { setErro(`${f.name}: ${(x as Error).message}`); }
  }, [guardar]);

  const importarModelo = useCallback(async (f: File | undefined, destino: "modelo" | "camadaImplante") => {
    if (!f) return;
    setErro(null);
    try {
      const bytes = await f.arrayBuffer();
      const m = await carregarModelo(bytes, f.name, "cliente");
      setEst((e) => ({ ...e, [destino]: m }));
      const id = await guardar(destino === "modelo" ? "modelo" : "implante", "unica", bytes, f.name);
      if (id) setEst((e) => (e[destino]?.objeto === m.objeto ? { ...e, [destino]: { ...m, id } } : e));
    } catch (x) { setErro((x as Error).message); }
  }, [guardar]);

  const abrirDemo = useCallback(async () => {
    setErro(null);
    try { const m = await carregarDemonstracao(); setEst((e) => ({ ...e, demo: m })); setAviso("Modelo de demonstração aberto. Não é anatomia de nenhum cliente e não foi gravado."); }
    catch (x) { setErro((x as Error).message); }
  }, []);

  const meta = useCallback((chave: ChaveFotos | "referencia", vista: Vista | null, p: Partial<Pick<Midia, "data" | "origem">>) => {
    const alvo = chave === "referencia" ? est.referencia : est[chave][vista!];
    setEst((e) => chave === "referencia"
      ? { ...e, referencia: e.referencia ? { ...e.referencia, ...p } : null }
      : { ...e, [chave]: { ...e[chave], [vista!]: { ...e[chave][vista!]!, ...p } } });
    if (clienteId && alvo?.id) {
      const corpo: { tomadaEm?: string; origem?: string } = {};
      if (p.data !== undefined) corpo.tomadaEm = p.data;
      if (p.origem !== undefined && p.origem.trim()) corpo.origem = p.origem;
      if (Object.keys(corpo).length) void api.atualizar(clienteId, alvo.id, corpo).catch((x) => setPersist({ estado: "falha", mensagem: `Alteração não guardada: ${(x as Error).message}` }));
    }
  }, [clienteId, est]);

  const remover = useCallback((chave: ChaveFotos | "referencia", vista: Vista | null) => {
    const alvo = chave === "referencia" ? est.referencia : est[chave][vista!];
    if (clienteId && alvo?.id) void api.remover(clienteId, alvo.id).catch((x) => setPersist({ estado: "falha", mensagem: `Remoção não guardada: ${(x as Error).message}` }));
    setEst((e) => {
      if (chave === "referencia") { solta(e.referencia); return { ...e, referencia: null }; }
      solta(e[chave][vista!]);
      const { [vista!]: _x, ...resto } = e[chave];
      return { ...e, [chave]: resto };
    });
  }, [clienteId, est]);

  return { est, setEst, erro, setErro, aviso, setAviso, persist, importarFoto, importarReferencia, importarModelo, abrirDemo, meta, remover };
}
export type Estudio = ReturnType<typeof useEstudio>;
