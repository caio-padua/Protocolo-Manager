import { useEffect, useState } from "react";
import cfg from "./marca-categoria-config.json";
import { collabAuthHeaders } from "./collab-auth";
import { comporMarca, type ParametrosMarca } from "./marca-categoria-render";

export interface ParametrosSalvos extends ParametrosMarca { slug: string }
export interface RespostaMarcas { padrao: { escalaPrefixo: number; escalaComplemento: number; larguraMaxima: number; acabamento: string }; categorias: ParametrosSalvos[] }

let cache: Promise<RespostaMarcas> | null = null;
export function carregarParametrosMarca(forcar = false): Promise<RespostaMarcas> {
  if (!cache || forcar) {
    cache = fetch(`${import.meta.env.BASE_URL}api/marca-categoria`, { headers: collabAuthHeaders() })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<RespostaMarcas>; })
      .catch((e) => { cache = null; throw e; });
  }
  return cache;
}

/** True quando o parametro salvo difere do que gerou a arte estatica (so entao vale desenhar na hora). */
function diferenteDaArteEstatica(s: ParametrosSalvos): boolean {
  const base = (cfg.categorias as Record<string, { complemento?: string }>)[s.slug];
  const pd = cfg.padrao;
  return !base || base.complemento !== s.complemento || s.escalaPrefixo !== pd.escalaPrefixo
    || s.escalaComplemento !== pd.escalaComplemento || s.larguraMaxima !== pd.larguraMaximaPx || s.acabamento !== pd.acabamento;
}

/** Arte desenhada na hora com os parametros do banco; null enquanto nao ha mudanca (usa a arte pronta). */
export function useMarcaRuntime(slug: string | null | undefined): { face: string; limpa: string; complemento: string } | null {
  const [arte, setArte] = useState<{ face: string; limpa: string; complemento: string } | null>(null);
  useEffect(() => {
    let vivo = true;
    setArte(null);
    if (!slug || slug === "medicina") return;
    carregarParametrosMarca().then(async (r) => {
      const s = r.categorias.find((c) => c.slug === slug);
      if (!s || !diferenteDaArteEstatica(s)) return;
      const { face, limpa } = await comporMarca(s);
      if (vivo) setArte({ face: face.toDataURL("image/png"), limpa: limpa.toDataURL("image/png"), complemento: s.complemento });
    }).catch(() => { /* sem banco/erro: continua a arte pronta */ });
    return () => { vivo = false; };
  }, [slug]);
  return arte;
}
