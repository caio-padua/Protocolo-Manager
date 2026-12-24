// PX-ODONTO-08-R3 / Kaizen (PREPARADO, NÃO ATIVADO): ANTES de fresar, conferir espessura, raio da broca, acesso e material contra o perfil da máquina.
// Não liga fabricação (isso é a E2). Só devolve verificações. Medida ausente (null) = "não medido" = BLOQUEIA, igual à regra do manifesto.
// O perfil da máquina vem de tabela de parâmetros (fase futura, com tela). Aqui o perfil é argumento: nenhum valor de máquina fica escrito no código.
import type { Verificacao } from "../manifesto-tipos";

export interface PerfilFresagem {
  perfil: string; versao: number; sintetico: boolean;
  /** Raio da menor broca que precisa entrar nas concavidades. */
  raioBrocaMm: number;
  /** Espessura mínima por material. Material fora da lista = não cadastrado = bloqueia. */
  espessuraMinimaPorMaterialMm: Readonly<Record<string, number>>;
  /** Folga mínima de acesso da ferramenta ao redor da peça. */
  acessoMinimoMm: number;
}
export interface PecaParaFresar {
  material: string;
  espessuraMinimaMm: number | null;
  /** Menor raio de curvatura côncava do projeto (onde a broca precisa entrar). */
  raioConcavidadeMinimoMm: number | null;
  acessoLivreMm: number | null;
}
const f = (n: number) => n.toFixed(3).replace(".", ",");

export function conferirViabilidadeFresagem(peca: PecaParaFresar, perfil: PerfilFresagem): { viavel: boolean; verificacoes: Verificacao[] } {
  const v: Verificacao[] = [], ver = (codigo: string, ok: boolean | null, detalhe: string) => { v.push({ codigo, ok, detalhe }); };
  const min = perfil.espessuraMinimaPorMaterialMm[peca.material];
  if (min === undefined) ver("fresagem_material", false, `Material "${peca.material}" não cadastrado no perfil ${perfil.perfil} v${perfil.versao}: sem espessura mínima conhecida, não fresa.`);
  else ver("fresagem_material", true, `Material "${peca.material}" cadastrado no perfil ${perfil.perfil} v${perfil.versao}.`);
  if (peca.espessuraMinimaMm === null) ver("fresagem_espessura", false, "Não medido: espessura mínima da peça ausente.");
  else if (min === undefined) ver("fresagem_espessura", false, "Não conferida: material sem espessura mínima cadastrada.");
  else ver("fresagem_espessura", peca.espessuraMinimaMm >= min, `Espessura mínima da peça ${f(peca.espessuraMinimaMm)} mm; mínimo do material ${f(min)} mm.`);
  if (peca.raioConcavidadeMinimoMm === null) ver("fresagem_raio_broca", false, "Não medido: menor raio côncavo do projeto ausente.");
  else ver("fresagem_raio_broca", peca.raioConcavidadeMinimoMm >= perfil.raioBrocaMm, `Menor raio côncavo ${f(peca.raioConcavidadeMinimoMm)} mm; a broca tem raio ${f(perfil.raioBrocaMm)} mm (concavidade menor que a broca não é fresável).`);
  if (peca.acessoLivreMm === null) ver("fresagem_acesso", false, "Não medido: folga de acesso da ferramenta ausente.");
  else ver("fresagem_acesso", peca.acessoLivreMm >= perfil.acessoMinimoMm, `Folga de acesso ${f(peca.acessoLivreMm)} mm; mínimo do perfil ${f(perfil.acessoMinimoMm)} mm.`);
  return { viavel: v.every((x) => x.ok === true), verificacoes: v };
}
