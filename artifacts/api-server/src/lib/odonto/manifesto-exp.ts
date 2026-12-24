// PX-ODONTO-08-R3: conferências do perfil EXP (4 STL + 4 GLB). Funções puras sobre o estado já lido pelo servidor: nada aqui lê banco, arquivo ou rede.
// O perfil LEGADO (4 STL + 2 GLB) NÃO passa por aqui: continua exatamente como no E1.
import { PAPEIS_IA, VERSAO_CONTRATO_IA, type PapelIA } from "../odonto-ia/contratos";
import { compararSuperficies, type DesvioMedido } from "./distancia-superficies";
import { conferirIntegridade } from "./integridade-malha";
import { conferirParticao, type CamadaParticao } from "./particao-glb2";
import { cascaUnica } from "./peca-unica";
import { escalaPlausivelMm } from "./pose-rigida";
import { PAI_DO_GLB, ROTULO_GLB2_EXP, ROTULO_SLOT, SLOTS_GLB, SLOTS_TODOS, fmt, perfis, type Estado, type SlotChave, type SlotLido, type V3, type Verificacao } from "./manifesto-tipos";

type Caixa = { min: V3; max: V3 };
export const rotuloExp = (k: SlotChave): string => (k === "glb2" ? ROTULO_GLB2_EXP : ROTULO_SLOT[k]);

/** Diferença máxima entre cantos correspondentes de duas caixas. */
const difCantos = (a: Caixa, b: Caixa): number => Math.max(...[0, 1, 2].flatMap((k) => [Math.abs(a.min[k]! - b.min[k]!), Math.abs(a.max[k]! - b.max[k]!)]));
/** Quanto a caixa de fora passa da caixa de dentro em cada lado (positivo = passa; negativo = fica aquém). Retorna [maiorExcesso, maiorFalta]. */
function excessoEFalta(dentro: Caixa, fora: Caixa): { excesso: number; falta: number } {
  let excesso = 0, falta = 0;
  for (let k = 0; k < 3; k++) {
    excesso = Math.max(excesso, dentro.min[k]! - fora.min[k]!, fora.max[k]! - dentro.max[k]!);
    falta = Math.max(falta, fora.min[k]! - dentro.min[k]!, dentro.max[k]! - fora.max[k]!);
  }
  return { excesso, falta };
}
interface ResCaixa { ok: boolean | null; detalhe: string }
/** Caixa do GLB contra a do STL de origem. glb1/glb2: cantos iguais. glb3/glb4: contém o STL (com folga) e não passa dele além do excesso permitido (linhas, implantes, gengiva, rosto opcional). */
export function conferirCaixaGlb(s: Estado, k: (typeof SLOTS_GLB)[number]): ResCaixa {
  const g = s.lidos[k]!, pai = s.lidos[PAI_DO_GLB[k]]!, p = s.params;
  if (!g.valido || !g.caixaGlbMm || !pai.valido || !pai.caixaMm) return { ok: false, detalhe: `Não medido: ${rotuloExp(k)} e ${ROTULO_SLOT[PAI_DO_GLB[k]]} precisam estar presentes e válidos.` };
  if (k === "glb1" || k === "glb2") {
    const d = difCantos(g.caixaGlbMm, pai.caixaMm);
    return { ok: d <= p.tolerancia_glb_mm, detalhe: `Maior diferença de canto entre ${k.toUpperCase()} e ${PAI_DO_GLB[k].toUpperCase()}: ${fmt(d)} mm (limite ${fmt(p.tolerancia_glb_mm)}); diferença grande costuma ser unidade (metro x milímetro) ou orientação.` };
  }
  const maxExc = (k === "glb3" ? p.glb3_excesso_max_mm : p.glb4_excesso_max_mm) as number;
  const { excesso, falta } = excessoEFalta(pai.caixaMm, g.caixaGlbMm);
  const ok = falta <= p.tolerancia_glb_mm && excesso <= maxExc;
  return { ok, detalhe: `${k.toUpperCase()} contra ${PAI_DO_GLB[k].toUpperCase()}: falta ${fmt(Math.max(0, falta))} mm para cobrir a caixa do STL (limite ${fmt(p.tolerancia_glb_mm)}); passa ${fmt(Math.max(0, excesso))} mm (limite ${fmt(maxExc)}).` };
}

/** Compara as superfícies de cada GLB com o STL de origem. Só mede se a caixa já confere (evita varrer objetos que estão em outro lugar ou em outra unidade). */
export function prepararSuperficiesExp(s: Estado): void {
  const p = s.params, opcoes = { amostrasMax: p.superficie_amostras_max, triangulosMax: p.superficie_triangulos_max, celulasMapa: p.superficie_celulas_mapa, planejarInterior: true };
  for (const k of SLOTS_GLB) {
    const g = s.lidos[k]!, pai = s.lidos[PAI_DO_GLB[k]]!;
    if (!g.valido || !pai.valido || !g.tri || !pai.tri) continue;
    const c = conferirCaixaGlb(s, k);
    if (c.ok !== true) continue;
    g.superficie = compararSuperficies(g.tri, pai.tri, opcoes);
  }
}
const limiteSuperficie = (s: Estado, k: (typeof SLOTS_GLB)[number]): number => ({ glb1: s.params.tolerancia_superficie_glb1_mm, glb2: s.params.tolerancia_superficie_glb2_mm, glb3: s.params.tolerancia_cobertura_glb3_mm, glb4: s.params.tolerancia_cobertura_glb4_mm })[k] as number;

export function avaliarExp(s: Estado): Verificacao[] {
  const v: Verificacao[] = [], p = s.params;
  const ver = (codigo: string, ok: boolean | null, detalhe: string) => { v.push({ codigo, ok, detalhe }); };
  const faltam = SLOTS_TODOS.filter((k) => !s.lidos[k]);
  ver("perfil_exp_slots", faltam.length === 0 && Object.keys(s.lidos).length === perfis.exp.length, faltam.length === 0 ? "Perfil EXP: as oito posições (4 STL e 4 GLB) estão presentes, nem uma a mais nem a menos." : `Perfil EXP incompleto: faltam ${faltam.join(", ")}.`);
  for (const k of SLOTS_GLB) {
    const g = s.lidos[k]!, pai = s.lidos[PAI_DO_GLB[k]]!;
    // origem específica: o GLB foi gravado PARA esta finalidade, a partir do exame do STL-pai, e o hash do STL-pai de hoje é o mesmo de quando o GLB foi gravado
    let ok = false, detalhe: string;
    if (g.erro !== null || pai.erro !== null) detalhe = `${rotuloExp(k)}: origem não conferida porque um dos arquivos não foi lido.`;
    else if (!g.finalidade) detalhe = `${rotuloExp(k)}: sem finalidade e sem hash de origem gravados pelo servidor (GLB do E1, envio sem finalidade). No perfil EXP cada GLB precisa ser enviado com a finalidade ${k}.`;
    else if (g.finalidade !== k) detalhe = `${rotuloExp(k)}: este GLB foi gravado para a finalidade ${g.finalidade}, não para ${k}.`;
    else if (g.exameId !== pai.exameId) detalhe = `${rotuloExp(k)}: o GLB deriva do exame ${g.exameId}, mas o pai de ${k} é o ${PAI_DO_GLB[k].toUpperCase()} (exame ${pai.exameId}). Exame vinculado a outro STL não basta.`;
    else if (!g.origemSha256 || g.origemSha256 !== pai.sha256) detalhe = `${rotuloExp(k)}: o hash do ${PAI_DO_GLB[k].toUpperCase()} de origem mudou desde que o GLB foi gravado (gravado ${String(g.origemSha256).slice(0, 12)}, agora ${String(pai.sha256).slice(0, 12)}).`;
    else { ok = true; detalhe = `${rotuloExp(k)}: gravado para ${k}, derivado do ${PAI_DO_GLB[k].toUpperCase()} (exame ${pai.exameId}), hash de origem ${pai.sha256!.slice(0, 12)} conferido.`; }
    ver(`proveniencia_${k}`, ok, detalhe);
  }
  if (s.lidos.glb2!.valido) ver("glb2_camadas", (s.lidos.glb2!.camadasReais ?? 0) >= (p.glb2_camadas_minimas), `${s.lidos.glb2!.camadasReais ?? 0} camada(s) REAL(is) (malhas exibidas na cena ativa, não nomes de nós); mínimo ${p.glb2_camadas_minimas}.`);
  // PX-E1-24G: GLB2 = PARTIÇÃO exata do STL2 (cada face uma vez, em dente OU gengiva). Dois rótulos sobre o mesmo buffer não provam separação.
  if (s.lidos.glb2!.valido) { const r = particaoGlb2(s); ver("glb2_particao", r.ok, r.detalhe); }
  // PX-E1-24G: GLB4 com mais de uma camada precisa dos papéis declarados (peça x contexto); a medição usa só a peça.
  if (s.lidos.glb4!.valido) {
    const g4 = s.lidos.glb4!, multi = (g4.camadasReais ?? 0) > 1, declarado = g4.camadaMedida === "peca";
    ver("glb4_camada_peca", !multi || declarado, !multi ? "GLB4 com uma única camada: a peça é a própria camada." : declarado ? "GLB4: papéis declarados no envio autenticado; a superfície é medida SÓ na camada da peça, sem a caixa de contexto." : "GLB4 com mais de uma camada e SEM papéis declarados: não dá para separar a peça do contexto. Reenvie declarando os papéis.");
  }
  for (const k of SLOTS_GLB) {
    const c = conferirCaixaGlb(s, k);
    if (k !== "glb1") ver(`glb_caixa_${k}`, c.ok, c.detalhe); // glb1 já tem a verificação glb1_vs_stl1 do E1
    const sf = s.lidos[k]!.superficie;
    if (!sf) ver(`glb_superficie_${k}`, false, c.ok === true ? `Não medida: faltam triângulos legíveis de ${rotuloExp(k)} ou do STL de origem.` : `Não comparada: a caixa de ${rotuloExp(k)} já não confere com o STL de origem (ou o arquivo é inválido).`);
    else if (!sf.medido) ver(`glb_superficie_${k}`, false, `Não medida: ${sf.motivo}.`);
    else {
      ver(`glb_superficie_interior_${k}`, sf.interiorMedido, sf.interiorMedido ? `${rotuloExp(k)}: interior das faces medido (pior ponto do interior ${fmt(sf.maximoInteriorMm ?? 0)} mm; borda ${fmt(sf.maximoBordaMm)} mm).` : `${rotuloExp(k)}: só vértices e bordas foram medidos (cota de amostras abaixo do necessário para o interior): o interior das faces está NÃO MEDIDO.`);
      const lim = limiteSuperficie(s, k), cobertura = k === "glb3" || k === "glb4";
      const medida = cobertura ? sf.maximoBAMm : sf.maximoMm;
      ver(`glb_superficie_${k}`, medida <= lim, cobertura
        ? `Cobertura do STL pelo GLB (${k.toUpperCase()}): pior ponto do ${PAI_DO_GLB[k].toUpperCase()} a ${fmt(medida)} mm da superfície do GLB (limite ${fmt(lim)}); distância média ${fmt(sf.mediaMm)} mm.`
        : `Distância entre as superfícies de ${k.toUpperCase()} e ${PAI_DO_GLB[k].toUpperCase()}, nos dois sentidos: máximo ${fmt(medida)} mm (limite ${fmt(lim)}); percentil 95 ${fmt(sf.p95Mm)} mm.`);
    }
  }
  // PX-E1-24F: integridade das malhas de STL (STL1 aceita bordas abertas catalogadas; STL4 exige fechamento) e escala plausível em milímetros (conferida uma vez)
  const i1 = conferirIntegridade(s.lidos.stl1?.tri, "arcada_aberta_catalogada"), i4 = conferirIntegridade(s.lidos.stl4?.tri, "peca_fechada");
  ver("malha_stl1_catalogada", i1.ok, i1.detalhe); ver("malha_stl4_fechada", i4.ok, i4.detalhe);
  // PX-E1-24G: STL4 = UMA peça, UMA casca orientada (soma ao fechamento acima; nada do existente foi removido)
  const l4 = s.lidos.stl4;
  if (l4?.valido && l4.tri) { const c = cascaUnica(l4.tri, p.superficie_triangulos_max as number); ver("malha_stl4_casca_unica", c.ok, c.ok ? `Peça (STL4): uma casca orientada, volume ${fmt(c.volumeMm3)} mm3, ${c.faces} faces.` : `Peça (STL4) recusada pelo filtro de casca única: ${c.motivo} (componente extra, face repetida ou invertida, área zero, NaN ou orientação para dentro).`); }
  else ver("malha_stl4_casca_unica", false, "Não medido: triângulos do STL4 ilegíveis.");
  for (const k of ["stl3", "stl4"] as const) { const l = s.lidos[k]; if (l?.valido && l.dimensoesMm) { const m = Math.max(...l.dimensoesMm); ver(`escala_plausivel_${k}`, escalaPlausivelMm(m), `Maior eixo de ${k.toUpperCase()}: ${fmt(m)} mm (plausível de 2 a 200 mm; fora disso a unidade declarada é suspeita).`); } }
  // laboratório ativo na peça de fabricação
  if (s.peca.estado === "na_ordem") ver("laboratorio_ativo", s.peca.vinculoAtivo, s.peca.vinculoAtivo ? `Laboratório ${s.peca.laboratorioEmpresaId} com vínculo ativo com esta clínica.` : `O vínculo entre esta clínica e o laboratório ${s.peca.laboratorioEmpresaId} está desativado: a saída fica bloqueada.`);
  else ver("laboratorio_ativo", false, "Não conferido: não há peça ativa em laboratório para esta ordem e este dente.");
  // cada execução de IA ligada à própria entrada, ao contrato e ao modelo; cadeia visão -> projeto -> auditoria
  for (const papel of PAPEIS_IA) {
    const x = s.papeis[papel];
    if (x.estado === "ausente") continue;
    const ok = x.entradaSha256 !== null && x.contratoVersao === VERSAO_CONTRATO_IA && !!x.modelo;
    ver(`papel_entrada_${papel}`, ok, ok ? `IA de ${papel}: entrada ${x.entradaSha256!.slice(0, 12)}, contrato ${x.contratoVersao}, modelo ${x.modelo}.` : `IA de ${papel}: execução sem hash da entrada, sem versão de contrato vigente (${VERSAO_CONTRATO_IA}) ou sem modelo gravados (execução anterior ao R3).`);
  }
  const cadeia = (papel: PapelIA, de: PapelIA) => {
    const a = s.papeis[papel], b = s.papeis[de];
    if (a.estado === "ausente" || b.estado === "ausente") { ver(`papel_cadeia_${papel}`, false, `Cadeia ${de} -> ${papel} não conferida: IA de ${a.estado === "ausente" ? papel : de} ausente.`); return; }
    const ok = a.origemSha256 !== null && a.origemSha256 === b.saidaSha256;
    ver(`papel_cadeia_${papel}`, ok, ok ? `IA de ${papel} recebeu exatamente a saída ${b.saidaSha256.slice(0, 12)} da IA de ${de}.` : `IA de ${papel} NÃO foi alimentada pela saída gravada da IA de ${de} (recebeu ${String(a.origemSha256).slice(0, 12)}, a saída gravada é ${b.saidaSha256.slice(0, 12)}).`);
  };
  cadeia("projeto", "visao"); cadeia("auditoria", "projeto");
  // PX-E1-24H: a peça que a IA 3 viu é a RECONSTRUÍDA da receita da IA 2; reconstruída de novo agora, precisa dar os mesmos arquivos, medidas e mapas
  if (s.vinculoPeca && s.vinculoPeca.estado !== "sem_rodada") {
    ver("vinculo_peca_ia2", s.vinculoPeca.estado === "ok", s.vinculoPeca.detalhe);
    // L10: os STL4 e GLB4 EFETIVAMENTE LIDOS do armazenamento para este dente precisam ser byte a byte os do vínculo revalidado (arquivo trocado depois da rodada = bloqueio)
    const vp = s.vinculoPeca, meu = vp.estado === "ok" ? vp.pecas?.find((x) => x.fdi === s.fdi) : undefined, l4 = s.lidos.stl4, g4 = s.lidos.glb4;
    if (vp.estado === "ok") {
      const lidoStl = l4 && l4.erro === null ? l4.sha256 : null, lidoGlb = g4 && g4.erro === null ? g4.sha256 : null;
      const ok = !!meu && lidoStl === meu.stl4Sha256 && lidoGlb === meu.glb4Sha256;
      ver("vinculo_peca_arquivos", ok, !meu ? `O vínculo revalidado não traz o dente ${s.fdi}.` : ok ? `STL4 ${lidoStl!.slice(0, 12)} e GLB4 ${lidoGlb!.slice(0, 12)} lidos agora são exatamente os do vínculo da rodada ${vp.rodadaId} (revisão ${vp.revisao}).`
        : `Arquivo da peça diferente do vínculo da rodada ${vp.rodadaId}: STL4 lido ${String(lidoStl).slice(0, 12)} x vinculado ${meu.stl4Sha256.slice(0, 12)}; GLB4 lido ${String(lidoGlb).slice(0, 12)} x vinculado ${meu.glb4Sha256.slice(0, 12)}.`);
    }
  }
  return v;
}

const resumoDesvio = (d: DesvioMedido) => ({ maximoMm: d.maximoMm, p95Mm: d.p95Mm, mediaMm: d.mediaMm, maximoGlbParaStlMm: d.maximoABMm, maximoStlParaGlbMm: d.maximoBAMm, amostras: d.amostrasAB + d.amostrasBA, piores: d.mapa.slice(0, 8) });
export const resumoSlotExp = (l: SlotLido) => ({
  finalidade: l.finalidade ?? null, origemSha256: l.origemSha256 ?? null, camadasReais: l.camadasReais, estadoLeitura: l.estadoGlb,
  superficie: l.superficie ? (l.superficie.medido ? resumoDesvio(l.superficie) : { medido: false, motivo: l.superficie.motivo }) : undefined,
});

/** Conteúdo EXTRA que entra no selo do perfil EXP (o selo do LEGADO não ganha nenhuma chave). */
export function conteudoSeladoExp(s: Estado) {
  return {
    perfil: "exp", contratoVersao: 2,
    glbs: Object.fromEntries(SLOTS_GLB.map((k) => [k, { finalidade: s.lidos[k]!.finalidade ?? null, origemSha256: s.lidos[k]!.origemSha256 ?? null, paiSha256: s.lidos[PAI_DO_GLB[k]]!.sha256 }])),
    papeisVinculo: Object.fromEntries(PAPEIS_IA.map((p) => { const x = s.papeis[p]; return [p, x.estado === "presente" ? { entradaSha256: x.entradaSha256, contratoVersao: x.contratoVersao, modelo: x.modelo, origemSha256: x.origemSha256 } : null]; })),
    ...(s.vinculoPeca && s.vinculoPeca.estado === "ok" ? { vinculoPecaSha256: s.vinculoPeca.resumoSha256 } : {}),
    pecaLab: s.peca.estado === "na_ordem" ? { casoId: s.peca.casoId, laboratorioEmpresaId: s.peca.laboratorioEmpresaId, vinculoAtivo: s.peca.vinculoAtivo } : null,
  };
}

/** PX-E1-24G: partição exata GLB2 x STL2 com papéis do envio autenticado. Exige mesmo referencial e mesma precisão (unidade do GLB = milímetro). */
function particaoGlb2(s: Estado): { ok: boolean; detalhe: string } {
  const g = s.lidos.glb2!, pai = s.lidos.stl2!;
  if (!pai?.valido || !pai.tri) return { ok: false, detalhe: "Não medido: STL2 precisa estar presente e legível." };
  if (s.params.glb_unidade_para_mm !== 1) return { ok: false, detalhe: "Partição exata exige o mesmo referencial e a mesma precisão do STL2: GLB2 em outra unidade não é comparado face a face (não medido)." };
  if (!Array.isArray(g.camadasPapeis) || !g.malhasTri) return { ok: false, detalhe: "Papéis das camadas NÃO declarados no envio autenticado do GLB2: nomes de nós não são prova. Reenvie declarando dente e gengiva." };
  const partes: CamadaParticao[] = [];
  for (const x of g.camadasPapeis) {
    const m = g.malhasTri.find((y) => y.malha === x.malha);
    if (!m || (x.papel !== "dente" && x.papel !== "gengiva")) return { ok: false, detalhe: `Papel declarado inválido ou camada ${x.malha} ausente no arquivo.` };
    partes.push({ id: `malha-${x.malha}`, papel: x.papel, xyz: m.tri });
  }
  const r = conferirParticao(pai.tri, partes, s.params.superficie_triangulos_max as number);
  return r.ok ? { ok: true, detalhe: `GLB2: ${r.faces} faces do STL2, cada uma exatamente uma vez entre dente e gengiva, sem sobreposição nem lacuna.` } : { ok: false, detalhe: `GLB2 NÃO é partição fiel do STL2: ${r.motivo}.` };
}
