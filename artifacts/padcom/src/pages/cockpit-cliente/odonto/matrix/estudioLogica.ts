// Lógica pura e ganchos do ESTÚDIO do MATRIX. A tela é nova (padrão Paxter); o cálculo é o do motor DRESTEVES, sem edição.
// Nada aqui grava, cobra ou envia: lente e proposta são estimativas geradas no navegador.
import { useEffect, useRef, useState } from "react";
import { fonteDeModelo } from "@/motor-dresteves/components/odontogram/anatomy-assets";
import { loadDesignedLens, type DesignedLens } from "@/motor-dresteves/components/odontogram/reformed-lens";
import { draftVersion, type Draft } from "@/motor-dresteves/components/odontogram/piece-state";
import type { JawScan } from "@/motor-dresteves/components/odontogram/real-tooth";
import { jawLabels } from "@/motor-dresteves/lib/scan-marking";
import { pendingReview, type ReviewInput } from "@/motor-dresteves/lib/review-delivery";
import { BASE_REFORM, type VeneerReform } from "@/motor-dresteves/lib/veneer-reform";
import { baixarModelo } from "../atlas/atlasCarga";

export const MODOS: ReadonlyArray<readonly [VeneerReform["mode"], number, string]> = [["preserve", 0, "Preservar"], ["soften", 50, "Suavizar"], ["repair", 100, "Reparar"]];
export const QUINAS: ReadonlyArray<readonly [VeneerReform["contour"], string]> = [["natural", "Natural"], ["square", "Reta"], ["round", "Redonda"], ["point", "Ponta"]];
export const ABRACOS: ReadonlyArray<VeneerReform["wrap"]> = [0, 0.4, 0.8];
/** Espessuras estudadas: as mesmas dos perfis do motor (veneerProfiles). */
export const ESPESSURAS: ReadonlyArray<readonly [number, string]> = [[0.2, "Ultrafina"], [0.4, "Porcelana"], [0.6, "Resina"]];
export const COR_LENTE = "#f4efe6";

export const mm = (x: number): string => x.toFixed(2).replace(".", ",") + " mm";

/** Os modelos de dente do atlas vêm do servidor (sessão do colaborador). Idempotente. */
export const falhaDoAtlas: { ultima: string | null } = { ultima: null };
export function ligarAtlasDoServidor(): void {
  if (fonteDeModelo.bytes !== null) return;
  fonteDeModelo.bytes = async (id: number): Promise<ArrayBuffer | null> => {
    try { const b = await baixarModelo(`tooth-${String(id)}.glb`); falhaDoAtlas.ultima = null; return b; }
    catch (e) { falhaDoAtlas.ultima = e instanceof Error ? e.message : "Modelo do atlas indisponível."; return null; }
  };
}

export const arcadaDoDente = (fdi: number): "upper" | "lower" => (fdi < 30 ? "upper" : "lower");
export const unidadeDoDente = (fdi: number): number => fdi % 10;

/** FDI esperados da arcada que o motor NÃO reconstruiu (ausentes ou não separados). */
export function dentesSemCorpo(scan: JawScan): number[] {
  return jawLabels(scan.jaw).slice(1).filter((f) => !scan.bodies.has(f));
}

export type EstadoLente = { fase: "ocioso" | "calculando" | "pronto" | "recusado"; lente: DesignedLens | null };

/** Calcula a lente do dente (cache do motor por arcada/dente/espessura/desenho). Cancela resposta velha. */
export function useLente(scan: JawScan | null, fdi: number, espessura: number, design: VeneerReform, ativo: boolean): EstadoLente {
  const [r, setR] = useState<{ chave: string; lente: DesignedLens | null } | null>(null);
  const chave = scan && ativo && fdi > 0 ? [fdi, espessura, design.mode, design.strength, design.contour, design.wrap].join("/") : "";
  const ultima = useRef("");
  useEffect(() => {
    ultima.current = chave;
    if (!scan || chave === "") return;
    let vivo = true;
    const t = window.setTimeout(() => {
      loadDesignedLens(scan, fdi, espessura, design)
        .then((lente) => { if (vivo) setR({ chave, lente }); })
        .catch(() => { if (vivo) setR({ chave, lente: null }); });
    }, design.mode === "preserve" ? 0 : 65);
    return () => { vivo = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave resume os campos usados de `design`
  }, [scan, chave]);
  if (chave === "") return { fase: "ocioso", lente: null };
  if (r?.chave !== chave) return { fase: "calculando", lente: null };
  return r.lente === null ? { fase: "recusado", lente: null } : { fase: "pronto", lente: r.lente };
}

export const RASCUNHO_VAZIO: Draft = { design: BASE_REFORM, versions: [] };
export const chaveRascunho = (fdi: number, espessura: number): string => `${String(fdi)}/${String(espessura)}`;
export { draftVersion };

export function entradaDeEntrega(lente: DesignedLens, fdi: number, espessura: number, design: VeneerReform, versao: string, aviso: string | null): ReviewInput {
  return { mesh: lente.mesh, toArch: lente.toArch.toArray(), tooth: fdi, coverage: lente.coverage, warning: lente.warning ?? aviso, design, thickness: espessura, version: versao, color: COR_LENTE };
}
export const pendenciaDaEntrega = (i: ReviewInput): string | null => pendingReview(i);

export function baixarBytes(bytes: Uint8Array<ArrayBuffer>, nome: string, tipo: string): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
  try { const a = document.createElement("a"); a.href = url; a.download = nome; a.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}
export const nomeSeguro = (v: string): string => v.replaceAll(/[^A-Za-z0-9_-]/gu, "_").slice(0, 32);

// ---- Dente ausente: proposta própria > espelhada (dente do lado oposto) > atlas (motor DRESTEVES, anatomical-proposal) ----
import type { Matrix4 } from "three";
import { loadAnatomicalCrown, type Proposal } from "@/motor-dresteves/components/odontogram/anatomical-proposal";
import { crownArchMatrix, proposalInArch } from "@/motor-dresteves/components/odontogram/anatomical-export";
import { binaryStl } from "@/motor-dresteves/lib/scan-restorations";

export type EstadoProposta = { fase: "ocioso" | "calculando" | "pronta" | "indisponivel"; proposta: Proposal | null; matriz: Matrix4 | null };
export function useProposta(scan: JawScan | null, fdi: number, ativo: boolean): EstadoProposta {
  const [r, setR] = useState<{ chave: string; proposta: Proposal | null } | null>(null);
  const chave = scan && ativo && fdi > 0 ? String(fdi) : "";
  useEffect(() => {
    if (!scan || chave === "") return;
    let vivo = true;
    loadAnatomicalCrown(scan, fdi).then((proposta) => { if (vivo) setR({ chave, proposta }); }).catch(() => { if (vivo) setR({ chave, proposta: null }); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan, chave]);
  if (chave === "") return { fase: "ocioso", proposta: null, matriz: null };
  if (r?.chave !== chave) return { fase: "calculando", proposta: null, matriz: null };
  if (r.proposta === null || !scan) return { fase: "indisponivel", proposta: null, matriz: null };
  const matriz = crownArchMatrix(scan, fdi);
  return matriz === null ? { fase: "indisponivel", proposta: null, matriz: null } : { fase: "pronta", proposta: r.proposta, matriz };
}
export const ORIGEM_PROPOSTA: Record<Proposal["source"], string> = { own: "coroa do próprio paciente", mirror: "espelhada do dente do lado oposto", atlas: "referência anatômica do atlas" };
/** STL (mm, quadro da arcada) da proposta. Falha explícita se a coroa não fechar. */
export function stlDaProposta(p: Proposal, matriz: Matrix4): Uint8Array<ArrayBuffer> {
  const m = proposalInArch(p, matriz);
  return binaryStl(m.positions, m.index);
}
