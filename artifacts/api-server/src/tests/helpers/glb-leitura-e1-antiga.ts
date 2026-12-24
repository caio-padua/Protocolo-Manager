// CÓPIA CONGELADA da leitura de GLB do E1 (antes da correção do R3). Existe SÓ para repetir o teste "antes" e mostrar que ele falha na versão antiga. Não importar em código de produção.
// PX-ODONTO-08 (E1): leitura estrita de GLB (glTF 2.0 binário) para o manifesto. Só LÊ e mede; nunca altera os bytes.
// Devolve as camadas (nomes dos nós) e a caixa em coordenadas do arquivo, calculada pelos limites declarados do atributo POSITION.
// Nó com matriz, translação, rotação ou escala torna a posição NÃO verificável aqui: o resultado diz isso em vez de fingir que mediu.
export interface LeituraGlb {
  valido: boolean; motivo: string | null;
  camadas: string[]; caixa: { min: [number, number, number]; max: [number, number, number] } | null; temTransformacao: boolean;
}
const ruim = (motivo: string): LeituraGlb => ({ valido: false, motivo, camadas: [], caixa: null, temTransformacao: false });
const num3 = (v: unknown): [number, number, number] | null => (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === "number" && Number.isFinite(x)) ? [v[0] as number, v[1] as number, v[2] as number] : null);

export function lerGlb(b: Buffer): LeituraGlb {
  if (b.length < 28) return ruim("arquivo menor que o cabeçalho mínimo de um GLB");
  if (b.toString("ascii", 0, 4) !== "glTF") return ruim("não é um GLB (assinatura glTF ausente)");
  if (b.readUInt32LE(4) !== 2) return ruim(`versão ${b.readUInt32LE(4)} do glTF não é suportada (só 2)`);
  if (b.readUInt32LE(8) !== b.length) return ruim("tamanho declarado no cabeçalho não confere com o arquivo (GLB truncado ou com sobra)");
  const tamJson = b.readUInt32LE(12);
  if (b.toString("ascii", 16, 20) !== "JSON") return ruim("primeiro bloco do GLB não é JSON");
  if (20 + tamJson > b.length) return ruim("bloco JSON maior que o arquivo");
  let j: any;
  try { j = JSON.parse(b.toString("utf8", 20, 20 + tamJson)); } catch { return ruim("bloco JSON do GLB ilegível"); }
  if (!j || typeof j !== "object" || j.asset?.version !== "2.0") return ruim("asset.version precisa ser 2.0");
  const nos: any[] = Array.isArray(j.nodes) ? j.nodes : [];
  const camadas = nos.map((n) => (typeof n?.name === "string" ? n.name : "")).filter((n) => n !== "");
  const temTransformacao = nos.some((n) => n && (n.matrix !== undefined || n.translation !== undefined || n.rotation !== undefined || n.scale !== undefined));
  const acessores: any[] = Array.isArray(j.accessors) ? j.accessors : [];
  const idx = new Set<number>();
  for (const m of Array.isArray(j.meshes) ? j.meshes : []) for (const p of Array.isArray(m?.primitives) ? m.primitives : []) if (Number.isInteger(p?.attributes?.POSITION)) idx.add(p.attributes.POSITION);
  if (idx.size === 0) return { ...ruim("GLB sem atributo POSITION em nenhuma malha"), camadas, temTransformacao };
  const min: [number, number, number] = [Infinity, Infinity, Infinity], max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const i of idx) {
    const a = acessores[i], lo = num3(a?.min), hi = num3(a?.max);
    if (!lo || !hi) return { ...ruim(`acessor ${i} sem limites mínimo e máximo declarados`), camadas, temTransformacao };
    for (let k = 0; k < 3; k++) { if (lo[k]! < min[k]!) min[k] = lo[k]!; if (hi[k]! > max[k]!) max[k] = hi[k]!; }
  }
  return { valido: true, motivo: null, camadas, caixa: { min, max }, temTransformacao };
}
