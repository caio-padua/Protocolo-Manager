// Importação de escaneamentos (ZIP ou STL soltos) na prévia da Minha Arcada.
// Tudo no navegador: o ZIP é aberto aqui, cada arquivo é renomeado no padrão do sistema e nada é enviado.
import JSZip from "jszip";

export const LIMITE_ZIP_BYTES = 150 * 1024 * 1024;
export const LIMITE_DESCOMPACTADO_BYTES = 300 * 1024 * 1024;
export const LIMITE_ENTRADAS = 60;

export type Papel =
  | "ARCADA SUPERIOR" | "ARCADA INFERIOR" | "MORDIDA 1" | "MORDIDA 2" | "MORDIDA 3" | "MORDIDA"
  | "FOLHA DO PEDIDO" | "ARQUIVO";
export type FonteData = "data gravada no ZIP" | "data de modificação do arquivo";

export interface ItemImportado {
  id: string;
  nomeOriginal: string;       // nome exato dentro do ZIP (ou do arquivo solto)
  origem: string;             // nome do ZIP de onde saiu, ou "arquivo solto"
  nomeNovo: string;           // padrão AA.MM.DD ... MAIÚSCULO
  papel: Papel;
  extensao: string;
  bytes: ArrayBuffer;
  dataExame: string;          // AA.MM.DD
  fonteData: FonteData;
}

export interface ResultadoImportacao {
  itens: ItemImportado[];
  zipOriginal: { nome: string; bytes: ArrayBuffer } | null;
  ignorados: string[];
}

/** AA.MM.DD a partir dos campos de data já em UTC (o ZIP guarda data sem fuso, o JSZip a devolve em UTC). */
export function formatarDataAAMMDD(d: Date, fuso: "utc" | "local"): string {
  const a = fuso === "utc" ? d.getUTCFullYear() : d.getFullYear();
  const m = (fuso === "utc" ? d.getUTCMonth() : d.getMonth()) + 1;
  const dia = fuso === "utc" ? d.getUTCDate() : d.getDate();
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${p2(a % 100)}.${p2(m)}.${p2(dia)}`;
}

export function classificarArquivo(nome: string): { papel: Papel; extensao: string } {
  const base = nome.split("/").pop()!.toLowerCase();
  const ponto = base.lastIndexOf(".");
  const extensao = ponto >= 0 ? base.slice(ponto + 1) : "";
  const raiz = ponto >= 0 ? base.slice(0, ponto) : base;
  if (extensao === "pdf") return { papel: "FOLHA DO PEDIDO", extensao };
  if (extensao === "stl") {
    if (/(^|[^a-z])(upper|superior|maxila)/.test(raiz)) return { papel: "ARCADA SUPERIOR", extensao };
    if (/(^|[^a-z])(lower|inferior|mandibula|mandíbula)/.test(raiz)) return { papel: "ARCADA INFERIOR", extensao };
    const m = /bite\s*([123])/.exec(raiz);
    if (m) return { papel: `MORDIDA ${m[1]}` as Papel, extensao };
    if (/bite|mordida/.test(raiz)) return { papel: "MORDIDA", extensao };
  }
  return { papel: "ARQUIVO", extensao };
}

/** Padrão do sistema: "AA.MM.DD ESCANEAMENTO 3D BÁSICO SEM COR <PAPEL> <NOME DO CLIENTE>.EXT" */
export function montarNomePadrao(o: { data: string; papel: Papel; extensao: string; cliente: string; original: string }): string {
  const cliente = o.cliente.trim().replace(/\s+/g, " ").toUpperCase();
  const limpo = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim();
  const meio = o.papel === "FOLHA DO PEDIDO" ? "FOLHA DO PEDIDO DO ESCANEAMENTO 3D"
    : o.papel === "ARQUIVO" ? `ARQUIVO ${limpo(o.original.replace(/\.[^.]+$/, "")).toUpperCase()}`
    : `ESCANEAMENTO 3D BÁSICO SEM COR ${o.papel}`;
  return limpo(`${o.data} ${meio} ${cliente}`) + "." + o.extensao.toUpperCase();
}

const basename = (n: string) => n.split("/").pop()!.trim();
const ehLixo = (n: string) => /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db)/i.test(n) || basename(n).startsWith("._");

function dataMaisFrequente(datas: string[]): string | null {
  const c = new Map<string, number>();
  for (const d of datas) c.set(d, (c.get(d) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Abre ZIPs e arquivos soltos, desmembra, classifica e renomeia. Nunca altera o ZIP original. */
export async function importarArquivos(arquivos: File[], cliente: string): Promise<ResultadoImportacao> {
  const itens: ItemImportado[] = [];
  const ignorados: string[] = [];
  let zipOriginal: ResultadoImportacao["zipOriginal"] = null;
  let seq = 0;

  for (const f of arquivos) {
    if (/\.zip$/i.test(f.name)) {
      if (f.size > LIMITE_ZIP_BYTES) throw new Error(`${f.name}: ZIP acima de 150 MB.`);
      const bytes = await f.arrayBuffer();
      let zip: JSZip;
      try { zip = await JSZip.loadAsync(bytes.slice(0)); } catch { throw new Error(`${f.name}: ZIP inválido ou corrompido.`); }
      zipOriginal = { nome: f.name, bytes };
      const entradas = Object.values(zip.files).filter((e) => !e.dir && !ehLixo(e.name));
      if (entradas.length === 0) throw new Error(`${f.name}: ZIP sem arquivos.`);
      if (entradas.length > LIMITE_ENTRADAS) throw new Error(`${f.name}: ZIP com mais de ${LIMITE_ENTRADAS} arquivos.`);
      const dataZip = dataMaisFrequente(entradas.filter((e) => /\.stl$/i.test(e.name)).map((e) => formatarDataAAMMDD(e.date, "utc")))
        ?? dataMaisFrequente(entradas.map((e) => formatarDataAAMMDD(e.date, "utc")))!;
      let total = 0;
      for (const e of entradas) {
        const { papel, extensao } = classificarArquivo(e.name);
        if (papel === "ARQUIVO" && extensao !== "stl") { ignorados.push(`${basename(e.name)} (tipo não reconhecido, mantido apenas no ZIP original)`); continue; }
        const dados = await e.async("arraybuffer");
        total += dados.byteLength;
        if (total > LIMITE_DESCOMPACTADO_BYTES) throw new Error(`${f.name}: conteúdo descompactado acima de 300 MB.`);
        const data = formatarDataAAMMDD(e.date, "utc") || dataZip;
        itens.push({
          id: `i${++seq}`, nomeOriginal: basename(e.name), origem: f.name, papel, extensao, bytes: dados,
          dataExame: data, fonteData: "data gravada no ZIP",
          nomeNovo: montarNomePadrao({ data, papel, extensao, cliente, original: basename(e.name) }),
        });
      }
    } else if (/\.(stl|pdf)$/i.test(f.name)) {
      const { papel, extensao } = classificarArquivo(f.name);
      const data = formatarDataAAMMDD(new Date(f.lastModified), "local");
      itens.push({
        id: `i${++seq}`, nomeOriginal: f.name, origem: "arquivo solto", papel, extensao, bytes: await f.arrayBuffer(),
        dataExame: data, fonteData: "data de modificação do arquivo",
        nomeNovo: montarNomePadrao({ data, papel, extensao, cliente, original: f.name }),
      });
    } else {
      ignorados.push(`${f.name} (só ZIP, STL ou PDF)`);
    }
  }

  // Nomes repetidos ganham sufixo (2), (3): nunca sobrescrevem.
  const usados = new Map<string, number>();
  for (const it of itens) {
    const k = it.nomeNovo.toLowerCase();
    const n = (usados.get(k) ?? 0) + 1;
    usados.set(k, n);
    if (n > 1) it.nomeNovo = it.nomeNovo.replace(/(\.[^.]+)$/, ` (${n})$1`);
  }
  // Ordem estável: superior, inferior, mordidas, folha.
  const ordem: Papel[] = ["ARCADA SUPERIOR", "ARCADA INFERIOR", "MORDIDA 1", "MORDIDA 2", "MORDIDA 3", "MORDIDA", "FOLHA DO PEDIDO", "ARQUIVO"];
  itens.sort((a, b) => ordem.indexOf(a.papel) - ordem.indexOf(b.papel));
  return { itens, zipOriginal, ignorados };
}
