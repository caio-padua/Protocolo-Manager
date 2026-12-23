// PAX-MASTER-05, frente B5: o STL de escaneamento é geometria pura. Cor vai em arquivo separado (PLY ou OBJ).
// STL binário não tem campo de cor oficial, mas alguns programas escondem cor nos 2 bytes de atributo de cada triângulo (ou no cabeçalho "COLOR=").
// Qualquer atributo diferente de zero é tratado como "não é só geometria" e o arquivo é recusado: nada é alterado em silêncio.
export interface InspecaoStl { formato: "binario" | "ascii" | "invalido"; triangulos: number; temCor: boolean; motivo: string | null }

export function inspecionarStl(bytes: Buffer): InspecaoStl {
  if (bytes.length >= 84) {
    const n = bytes.readUInt32LE(80);
    if (n > 0 && bytes.length === 84 + n * 50) {
      if (bytes.subarray(0, 80).toString("latin1").toUpperCase().includes("COLOR=")) return { formato: "binario", triangulos: n, temCor: true, motivo: "cabeçalho com marca de cor (COLOR=)" };
      for (let i = 0; i < n; i++) if (bytes.readUInt16LE(84 + i * 50 + 48) !== 0) return { formato: "binario", triangulos: n, temCor: true, motivo: `triângulo ${i + 1} com atributo diferente de zero (cor ou dado extra)` };
      return { formato: "binario", triangulos: n, temCor: false, motivo: null };
    }
  }
  const t = bytes.toString("latin1");
  if (/^\s*solid\b/i.test(t) && /endsolid/i.test(t)) return { formato: "ascii", triangulos: (t.match(/\bfacet\s+normal\b/gi) ?? []).length, temCor: false, motivo: null };
  return { formato: "invalido", triangulos: 0, temCor: false, motivo: "não é um STL completo" };
}

export const MENSAGEM_STL_COM_COR = "Este STL traz cor ou atributo extra e não foi gravado. Envie o STL sem cor (só geometria) e o arquivo colorido separado, em PLY ou OBJ.";
