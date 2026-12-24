// PX-E1-24G: perfil GLB2 de PARTIÇÃO fiel do STL2 (adaptado da bancada do Dr. Caio). Coordenadas já no mesmo referencial e na mesma unidade do STL2 (o chamador valida escala antes).
// Cada face do STL2 aparece UMA vez, em exatamente uma camada (dente ou gengiva): sem face repetida, sem face compartilhada, sem face estranha, sem lacuna, mesmo reordenando faces e vértices.
// O chamador obtém papéis e ids do manifesto autenticado (registro feito pelo servidor). NOMES de nós ou de malhas NÃO são prova.
// Não aplicar a objetos auxiliares, recortes remalhados nem a glb1/glb3/glb4.
export type Coords = Float64Array | Float32Array;
export type PapelParticao = "dente" | "gengiva";
export interface CamadaParticao { id: string; papel: PapelParticao; xyz: Coords }
export type ResultadoParticao = { ok: true; faces: number } | { ok: false; motivo: string };
export function conferirParticao(fonte: Coords, partes: CamadaParticao[], tetoFaces: number): ResultadoParticao {
  const falha = (motivo: string) => ({ ok: false as const, motivo });
  if (!Number.isSafeInteger(tetoFaces) || tetoFaces < 1 || !fonte.length || fonte.length % 9 || fonte.length / 9 > tetoFaces) return falha("fonte_ou_limite");
  if (!partes.some((m) => m.papel === "dente") || !partes.some((m) => m.papel === "gengiva") || partes.some((m) => !m.id || !["dente", "gengiva"].includes(m.papel) || !m.xyz.length || m.xyz.length % 9) || new Set(partes.map((m) => m.id)).size !== partes.length) return falha("camadas");
  if (partes.reduce((n, m) => n + m.xyz.length, 0) > 9 * tetoFaces) return falha("limite");
  const id = new Map<string, number>();
  function key(v: Coords, i: number): string | null {
    for (let k = 0; k < 9; k++) if (!Number.isFinite(v[i + k]!)) return null;
    const ax = v[i]!, ay = v[i + 1]!, az = v[i + 2]!, bx = v[i + 3]!, by = v[i + 4]!, bz = v[i + 5]!, cx = v[i + 6]!, cy = v[i + 7]!, cz = v[i + 8]!;
    const area = Math.hypot((by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
    if (!Number.isFinite(area) || area === 0) return null;
    return [[ax, ay, az], [bx, by, bz], [cx, cy, cz]].map((a) => a.join(",")).sort().join("|");
  }
  for (let i = 0; i < fonte.length; i += 9) {
    const k = key(fonte, i);
    if (k === null || id.has(k)) return falha("fonte_degenerada_ou_repetida");
    id.set(k, 0);
  }
  for (let j = 0; j < partes.length; j++) {
    const v = partes[j]!.xyz;
    for (let i = 0; i < v.length; i += 9) {
      const k = key(v, i);
      if (k === null || !id.has(k)) return falha("face_invalida_ou_estranha");
      if (id.get(k)) return falha(id.get(k) === j + 1 ? "repetida_na_camada" : "face_compartilhada");
      id.set(k, j + 1);
    }
  }
  if (partes.reduce((n, m) => n + m.xyz.length, 0) !== fonte.length) return falha("cobertura_incompleta");
  return { ok: true as const, faces: id.size };
}
