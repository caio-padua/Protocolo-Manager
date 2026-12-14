// Estado local do Estúdio Facial. Tudo vive no navegador (URLs temporárias); nada é gravado em prontuário.
import { useCallback, useEffect, useRef, useState } from "react";
import { ehMp4, LIMITE_IMAGEM, LIMITE_VIDEO, tipoImagem } from "./validacao";
import { carregarDemonstracao, carregarModelo } from "./modelos";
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

export function useEstudio() {
  const [est, setEst] = useState<EstadoEstudio>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const urls = useRef<Set<string>>(new Set());
  useEffect(() => { const u = urls.current; return () => { u.forEach((x) => URL.revokeObjectURL(x)); }; }, []);

  const novaUrl = (bytes: ArrayBuffer, tipo: string) => { const u = URL.createObjectURL(new Blob([bytes], { type: tipo })); urls.current.add(u); return u; };
  const solta = (m?: Midia | null) => { if (m) { URL.revokeObjectURL(m.url); urls.current.delete(m.url); } };

  const importarFoto = useCallback(async (chave: ChaveFotos, vista: Vista, f: File | undefined) => {
    if (!f) return;
    setErro(null);
    try {
      const bytes = await f.arrayBuffer();
      if (bytes.byteLength > LIMITE_IMAGEM) throw new Error("acima de 25 MB.");
      const tipo = tipoImagem(new Uint8Array(bytes));
      if (!tipo) throw new Error("o conteúdo não é JPG, PNG ou WEBP (a extensão sozinha não basta).");
      const m: Midia = { nome: f.name, url: novaUrl(bytes, tipo), tipo: "imagem", data: "", origem: "Importação local" };
      setEst((e) => { solta(e[chave][vista]); return { ...e, [chave]: { ...e[chave], [vista]: m } }; });
    } catch (x) { setErro(`${f.name}: ${(x as Error).message}`); }
  }, []);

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
        if (bytes.byteLength > LIMITE_VIDEO) throw new Error("vídeo acima de 200 MB.");
        m = { nome: f.name, url: novaUrl(bytes, "video/mp4"), tipo: "video", data: "", origem: "Importação local" };
      } else throw new Error("o conteúdo não é foto (JPG, PNG, WEBP) nem vídeo MP4.");
      setEst((e) => { solta(e.referencia); return { ...e, referencia: m }; });
    } catch (x) { setErro(`${f.name}: ${(x as Error).message}`); }
  }, []);

  const importarModelo = useCallback(async (f: File | undefined, destino: "modelo" | "camadaImplante") => {
    if (!f) return;
    setErro(null);
    try { const m = await carregarModelo(await f.arrayBuffer(), f.name, "cliente"); setEst((e) => ({ ...e, [destino]: m })); }
    catch (x) { setErro((x as Error).message); }
  }, []);

  const abrirDemo = useCallback(async () => {
    setErro(null);
    try { const m = await carregarDemonstracao(); setEst((e) => ({ ...e, demo: m })); setAviso("Modelo de demonstração aberto. Não é anatomia de nenhum cliente e não foi gravado."); }
    catch (x) { setErro((x as Error).message); }
  }, []);

  const meta = useCallback((chave: ChaveFotos | "referencia", vista: Vista | null, p: Partial<Pick<Midia, "data" | "origem">>) => {
    setEst((e) => chave === "referencia"
      ? { ...e, referencia: e.referencia ? { ...e.referencia, ...p } : null }
      : { ...e, [chave]: { ...e[chave], [vista!]: { ...e[chave][vista!]!, ...p } } });
  }, []);

  const remover = useCallback((chave: ChaveFotos | "referencia", vista: Vista | null) => {
    setEst((e) => {
      if (chave === "referencia") { solta(e.referencia); return { ...e, referencia: null }; }
      solta(e[chave][vista!]);
      const { [vista!]: _x, ...resto } = e[chave];
      return { ...e, [chave]: resto };
    });
  }, []);

  return { est, setEst, erro, setErro, aviso, setAviso, importarFoto, importarReferencia, importarModelo, abrirDemo, meta, remover };
}
export type Estudio = ReturnType<typeof useEstudio>;
