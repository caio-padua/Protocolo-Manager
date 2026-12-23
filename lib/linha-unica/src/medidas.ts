// Medidas e validação da Linha Única. Distingue falha mecânica (bloqueia), aviso clínico (informa) e "não medido".
import { autoInterseccao, comprimento3D, curvaturas, finito, viradaMaxima, viradas } from "./geometria";
import { denteDe } from "./caso";
import type { CasoLinha, Contato, Dente, Falha, MedidasTermino, ParametrosLinha, PontoTermino, Superficie, Trecho, Validacao } from "./tipos";

const EPS = 1e-9;

/** Trechos do término: INFERIDO onde o contorno observado correspondente tem confiança abaixo do limiar (âmbar). */
export function trechosDoDente(d: Dente, termino: PontoTermino[], p: ParametrosLinha): Trecho[] {
  const r: Trecho[] = [];
  for (let i = 0; i + 1 < termino.length; i++) {
    const tipo = Math.min(d.observado[i]!.confianca, d.observado[i + 1]!.confianca) < p.limiarObservadoConfianca ? "inferido" : "observado";
    const c = Math.hypot(termino[i + 1]!.u - termino[i]!.u, termino[i + 1]!.v - termino[i]!.v, termino[i + 1]!.z - termino[i]!.z);
    const ult = r[r.length - 1];
    if (ult && ult.tipo === tipo) { ult.ate = i + 1; ult.comprimentoMm += c; } else r.push({ de: i, ate: i + 1, tipo, comprimentoMm: c });
  }
  return r;
}

export function medirTermino(d: Dente, termino: PontoTermino[], p: ParametrosLinha, concavidadeMm = d.concavidadeMm): MedidasTermino {
  const tr = trechosDoDente(d, termino, p);
  const soma = (t: "observado" | "inferido") => tr.filter((x) => x.tipo === t).reduce((s, x) => s + x.comprimentoMm, 0);
  let prof = 0;
  for (let i = 0; i < termino.length; i++) prof = Math.max(prof, d.observado[i]!.v - termino[i]!.v);
  return { comprimentoMm: comprimento3D(termino), curvaturaMaxPorMm: curvaturas(termino).reduce((m, x) => Math.max(m, x), 0), viradaMaxGraus: viradaMaxima(termino), trechoInferidoMm: soma("inferido"), trechoObservadoMm: soma("observado"), profundidadeSubgengivalMm: prof, concavidadeMm };
}

/** Falhas MECÂNICAS de um término (sem olhar papila nem vizinho). */
export function validarTermino(d: Dente, termino: PontoTermino[], p: ParametrosLinha, sup: Superficie | null): Falha[] {
  const f: Falha[] = [];
  const n = termino.length;
  if (n < 3 || n !== d.observado.length) { f.push({ codigo: "tamanho_incoerente", fdi: d.fdi, detalhe: `Término com ${String(n)} pontos para ${String(d.observado.length)} observados.` }); return f; }
  for (let i = 0; i < n; i++) if (!finito(termino[i]!.u, termino[i]!.v, termino[i]!.z)) { f.push({ codigo: "valor_nao_finito", fdi: d.fdi, indice: i, detalhe: "Coordenada não numérica." }); return f; }
  const u0 = termino[0]!.u, un = termino[n - 1]!.u;
  const invade = new Set<number>();
  for (let i = 1; i < n - 1; i++) if (termino[i]!.u < u0 - EPS || termino[i]!.u > un + EPS) { invade.add(i); f.push({ codigo: "invade_vizinho", fdi: d.fdi, indice: i, detalhe: `Ponto ${String(i)} passou do limite do dente (papila).` }); }
  for (let i = 1; i < n; i++) {
    if (invade.has(i) || invade.has(i - 1)) continue;
    const du = termino[i]!.u - termino[i - 1]!.u;
    if (du < -EPS) f.push({ codigo: "ordem_u_invertida", fdi: d.fdi, indice: i, detalhe: `Pontos ${String(i - 1)} e ${String(i)} em ordem invertida.` });
    else if (du < p.passoMinimoUMm - EPS) f.push({ codigo: "passo_u_minimo", fdi: d.fdi, indice: i, detalhe: `Pontos ${String(i - 1)} e ${String(i)} a menos de ${String(p.passoMinimoUMm)} mm.` });
  }
  viradas(termino).forEach((g, j) => { if (g > p.viradaMaximaGraus + EPS) f.push({ codigo: "curvatura_excessiva", fdi: d.fdi, indice: j + 1, detalhe: `Virada de ${g.toFixed(0)} graus no ponto ${String(j + 1)}, acima de ${String(p.viradaMaximaGraus)}.` }); });
  const cruz = autoInterseccao(termino);
  if (cruz) f.push({ codigo: "auto_interseccao", fdi: d.fdi, indice: cruz[0], detalhe: `Segmentos ${String(cruz[0])} e ${String(cruz[1])} se cruzam.` });
  for (let i = 0; i < n; i++) {
    const fundo = d.observado[i]!.v - termino[i]!.v;
    if (fundo > p.profundidadeSubgengivalMaxMm + EPS) f.push({ codigo: "profundidade_subgengival_excessiva", fdi: d.fdi, indice: i, detalhe: `Término ${fundo.toFixed(2)} mm abaixo do contorno observado.` });
    if (sup && Math.abs(termino[i]!.z - sup.z(termino[i]!.u, termino[i]!.v)) > 1e-6) f.push({ codigo: "fora_da_superficie", fdi: d.fdi, indice: i, detalhe: "Ponto fora da superfície." });
  }
  return f;
}

/** Contatos entre pares que compartilham papila. */
export function medirContatos(caso: CasoLinha): Contato[] {
  const p = caso.parametros;
  const r: Contato[] = [];
  for (const pa of caso.papilas) {
    const A = caso.dentes.find((d) => d.fdi === pa.fdis[0]), B = caso.dentes.find((d) => d.fdi === pa.fdis[1]);
    if (!A || !B) continue;
    const vContato = ((A.vIncisal - p.fracaoContatoIncisal * A.alturaCoroaMm) + (B.vIncisal - p.fracaoContatoIncisal * B.alturaCoroaMm)) / 2;
    const folga = B.uQuinaInicioIncisal - A.uQuinaFimIncisal;
    const dist = vContato - pa.v;
    const estado: Contato["estado"] = folga < -p.sobreposicaoMaximaMm ? "sobreposicao" : folga > p.folgaContatoMaxMm ? "folga" : dist > p.limiteEmbrasuraMm ? "embrasura_aberta" : "ok";
    r.push({ papilaId: pa.id, fdiA: A.fdi, fdiB: B.fdi, vPapila: pa.v, vContato, distanciaContatoPapilaMm: dist, folgaMm: folga, estado });
  }
  return r;
}

export const NAO_MEDIDO_PADRAO: readonly string[] = Object.freeze([
  "espessura_minima_da_peca (exige volume da peça)",
  "eixo_de_insercao (exige peça e preparo em 3D)",
  "folga_de_cimentacao (exige peça e preparo em 3D)",
  "contato_oclusal_dinamico (exige arcada antagonista)",
]);

export function validarCaso(caso: CasoLinha, sup: Superficie | null): Validacao {
  const falhas: Falha[] = [];
  const avisos: Falha[] = [];
  for (const d of caso.dentes) falhas.push(...validarTermino(d, d.termino, caso.parametros, sup));
  for (const pa of caso.papilas) {
    for (const fdi of pa.fdis) {
      let d: Dente;
      try { d = denteDe(caso, fdi); } catch { falhas.push({ codigo: "papila_desalinhada", fdi, detalhe: `Papila ${pa.id} cita dente ausente.` }); continue; }
      const ponta = d.papilaFimId === pa.id ? d.termino[d.termino.length - 1] : d.papilaInicioId === pa.id ? d.termino[0] : undefined;
      if (!ponta || Math.abs(ponta.u - pa.u) > 1e-9 || Math.abs(ponta.v - pa.v) > 1e-9 || Math.abs(ponta.z - pa.z) > 1e-9)
        falhas.push({ codigo: "papila_desalinhada", fdi, detalhe: `Extremidade do ${String(fdi)} não coincide com ${pa.id}.` });
    }
  }
  const contatos = medirContatos(caso);
  const q = caso.parametros;
  for (const c of contatos) {
    if (c.folgaMm < -q.sobreposicaoMaximaMm) avisos.push({ codigo: "contato_sobreposto", fdi: c.fdiA, detalhe: `Sobreposição de ${(-c.folgaMm).toFixed(2)} mm entre ${String(c.fdiA)} e ${String(c.fdiB)}.` });
    if (c.folgaMm > q.folgaContatoMaxMm) avisos.push({ codigo: "contato_com_folga", fdi: c.fdiA, detalhe: `Folga de ${c.folgaMm.toFixed(2)} mm entre ${String(c.fdiA)} e ${String(c.fdiB)}.` });
    if (c.distanciaContatoPapilaMm > q.limiteEmbrasuraMm) avisos.push({ codigo: "embrasura_aberta", fdi: c.fdiA, detalhe: `Contato a ${c.distanciaContatoPapilaMm.toFixed(2)} mm da papila ${c.papilaId} (parâmetro de estudo ${String(q.limiteEmbrasuraMm)} mm).` });
  }
  const naoMedido = [...NAO_MEDIDO_PADRAO];
  if (!sup) naoMedido.push("z_sobre_superficie_real (superfície de malha não disponível neste cálculo)");
  return { ok: falhas.length === 0, falhas, avisos, liberadoParaFabricacao: falhas.length === 0 && naoMedido.length === 0, naoMedido, contatos };
}
