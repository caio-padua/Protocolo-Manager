// Classificação das 27 fotos do pacote WhatsApp (exames 69 a 95) por LEITURA VISUAL DIRETA de cada foto pelo Dr. Replit, a pedido do Dr. Caio (26/12/2026). Sem chamada paga.
// Usa o mesmo caminho da IA 1: grava a proposta com evidência em odonto_fotos_propostas_vista e só aplica a vista quando a regra decidirProposta manda (confiança >= 80 e não ambígua).
// Foto sem vista no catálogo (nuca, parte de trás da cabeça, só dentes inferiores) fica "indefinida" em revisão humana: vista nunca é inventada. Nada é apagado; reclassificar é possível.
// Convenção de lado: lado ANATÔMICO do cliente, lido na foto como foi enviada (nariz para a esquerda da imagem = vemos o lado esquerdo do rosto). Se a câmera frontal espelhou, o lado troca.
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { classificarFotoClinica } from "../src/lib/odonto/fotos-clinicas";
import { decidirProposta } from "../src/lib/odonto-ia/classificacao-fotos-ia1";
const EMPRESA = 5, CLIENTE = 1924;
type P = [id: number, vista: string, conf: number, ambigua: boolean, alt: string | null, evidencia: string];
const ESP = "Lado anatômico lido na foto como enviada; se a câmera frontal espelhou a imagem, o lado troca.";
const PROPOSTAS: P[] = [
  [69, "sorriso-posado", 85, false, "sorriso-largo", "Rosto de frente, olhar para a câmera, sorriso moderado com dentes superiores à mostra."],
  [72, "sorriso-posado", 85, false, "sorriso-largo", "Rosto de frente, sorriso moderado com dentes superiores à mostra."],
  [84, "sorriso-largo", 85, false, "sorriso-posado", "Rosto de frente, sorriso aberto com dentes superiores e inferiores à mostra e bochechas elevadas."],
  [85, "sorriso-largo", 88, false, "sorriso-posado", "Rosto de frente, sorriso muito aberto, olhos fechados, dentes superiores e inferiores à mostra."],
  [94, "sorriso-largo", 70, true, "frontal-oclusao", "Sorriso muito aberto, mas há dedo de outra pessoa sobre o lábio inferior: pode ser vista de dentes e não de sorriso."],
  [70, "giro-esquerdo", 82, false, "giro-direito", `Rosto virado cerca de 45 graus, nariz para a esquerda da imagem, orelha à direita visível, sorrindo. ${ESP}`],
  [71, "giro-esquerdo", 82, false, "giro-direito", `Rosto virado cerca de 45 graus, nariz para a esquerda da imagem, orelha à direita visível, sorrindo. ${ESP}`],
  [75, "giro-esquerdo", 82, false, "giro-direito", `Rosto virado cerca de 45 graus, nariz para a esquerda da imagem, orelha à direita visível, sorrindo. ${ESP}`],
  [83, "giro-direito", 82, false, "giro-esquerdo", `Rosto virado cerca de 45 graus, nariz para a direita da imagem, sorrindo. ${ESP}`],
  [73, "perfil-esquerdo", 85, false, "perfil-direito", `Perfil puro, nariz para a esquerda da imagem, orelha à direita, sorrindo. ${ESP}`],
  [74, "perfil-esquerdo", 85, false, "perfil-direito", `Perfil, nariz para a esquerda da imagem, orelha à direita. ${ESP}`],
  [79, "perfil-esquerdo", 85, false, "perfil-direito", `Perfil, nariz para a esquerda da imagem, orelha à direita, expressão neutra. ${ESP}`],
  [81, "perfil-direito", 85, false, "perfil-esquerdo", `Perfil, nariz para a direita da imagem, orelha à esquerda. ${ESP}`],
  [86, "perfil-direito", 85, false, "perfil-esquerdo", `Perfil, nariz para a direita da imagem, orelha à esquerda. ${ESP}`],
  [87, "frontal-oclusao", 85, false, null, "Dedos afastando os lábios dos dois lados, dentes superiores e inferiores em oclusão, vista de frente."],
  [89, "frontal-oclusao", 85, false, null, "Dedos afastando os lábios dos dois lados, dentes superiores e inferiores em oclusão, vista de frente."],
  [88, "frontal-oclusao", 80, false, null, "Lábio inferior rebaixado pelos dedos, arcadas superior e inferior visíveis, vista de frente."],
  [90, "frontal-oclusao", 80, false, null, "Lábio inferior rebaixado pelos dedos, arcadas superior e inferior visíveis, vista de frente."],
  [91, "frontal-oclusao", 80, false, null, "Lábio inferior rebaixado pelos dedos, arcadas superior e inferior visíveis, vista de frente."],
  [93, "frontal-oclusao", 80, false, null, "Lábio inferior rebaixado pelos dedos, arcadas superior e inferior visíveis, vista de frente."],
  [95, "frontal-oclusao", 70, true, "indefinida", "Dedo de outra pessoa levanta o lábio superior e dedos rebaixam o inferior: as duas arcadas aparecem, mas a oclusão não está clara."],
  [92, "indefinida", 40, true, null, "Olhos fechados e lábio inferior rebaixado: só os dentes inferiores aparecem; não existe vista do catálogo para isso."],
  [76, "indefinida", 20, true, null, "Cabeça vista de trás e de lado, só orelha e nuca: não existe vista do catálogo para isso."],
  [77, "indefinida", 20, true, null, "Nuca e orelha, de trás: não existe vista do catálogo para isso."],
  [78, "indefinida", 20, true, null, "Nuca, de trás: não existe vista do catálogo para isso."],
  [80, "indefinida", 25, true, "perfil-direito", "Cabeça de trás, orelha direita, rosto quase fora do quadro: não é perfil nem giro."],
  [82, "indefinida", 20, true, null, "Nuca, de trás: não existe vista do catálogo para isso."],
];
const exec = (q: any) => db.execute(q) as any;
for (const [id, vista, conf, ambigua, alt, evidencia] of PROPOSTAS) {
  const f: any = (await exec(sql`SELECT sha256, subtipo FROM odonto_exames WHERE id = ${id} AND empresa_id = ${EMPRESA} AND client_id = ${CLIENTE} AND categoria = 'photo'`)).rows[0];
  if (!f) throw new Error(`exame ${id} não encontrado`);
  const ja: any = (await exec(sql`SELECT 1 FROM odonto_fotos_propostas_vista WHERE exame_id = ${id} AND foto_sha256 = ${f.sha256} AND recibo->>'metodo' = 'leitura visual direta' LIMIT 1`)).rows[0];
  if (ja) { console.log(id, "já classificada antes: pulada"); continue; }
  const estado = decidirProposta({ vista, confianca: conf, ambigua, evidencia, alternativa: alt } as any);
  const recibo = { metodo: "leitura visual direta", por: "Dr. Replit, a pedido do Dr. Caio, 26/12/2026", chamadaPaga: false };
  await exec(sql`INSERT INTO odonto_fotos_propostas_vista (empresa_id, client_id, exame_id, foto_sha256, vista_proposta, confianca, evidencia, ambigua, alternativa, estado, recibo)
    VALUES (${EMPRESA}, ${CLIENTE}, ${id}, ${f.sha256}, ${vista}, ${conf}, ${evidencia}, ${ambigua}, ${alt}, ${estado}, ${JSON.stringify(recibo)}::jsonb)`);
  if (estado === "aplicada_automatica") await classificarFotoClinica(exec, EMPRESA, CLIENTE, id, vista, "leitura visual direta do Dr. Replit (ordem do Dr. Caio, 26/12/2026)");
  console.log(`exame ${id}: ${vista} conf=${conf} -> ${estado}`);
}
process.exit(0);
