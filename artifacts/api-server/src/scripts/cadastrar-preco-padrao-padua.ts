// Cadastro único dos preços-padrão de VENDA POR APLICAÇÃO do Instituto Pádua (09/12/2026, ordem do Dr. Caio).
// Uso: pnpm --filter @workspace/api-server exec tsx src/scripts/cadastrar-preco-padrao-padua.ts [--aplicar]
// Sem --aplicar apenas mostra o que faria (nenhuma gravação).
import { pool } from "@workspace/db";
import { cadastrarItemPadrao, confirmarClinica, type ItemPadrao } from "../lib/preco-padrao-aplicacao";

const NOME = "Instituto Pádua";

async function main() {
  const aplicar = process.argv.includes("--aplicar");
  const ids = (await pool.query(`SELECT id, cnpj, ativa FROM empresas WHERE ativa=true AND lower(nome)=lower($1)`, [NOME])).rows;
  if (ids.length !== 1) throw new Error(`BLOQUEADO: ${ids.length} clínica(s) ativa(s) chamada(s) "${NOME}"; não gravo em clínica presumida.`);
  const empresaId: number = ids[0].id;
  await confirmarClinica(pool, empresaId, NOME);
  const metil = (await pool.query(`SELECT id FROM substances WHERE name='METILCOBALAMINA' AND default_dose='2500 MCG / 1 ML'`)).rows;
  const folato = (await pool.query(`SELECT id FROM substances WHERE name='METILFOLATO' AND default_dose='3,5 MG / 2 ML'`)).rows;
  const itens: ItemPadrao[] = [
    { nome: "IGF-BP3", doseTotal: "10 UI", forma: "ampola", precoCentavos: 30000, categoria: "GERAL", tipoCategoria: "Hormonio" },
    { nome: "TESTOSTERONA BIOIDENTICA TIME RELEASE", doseTotal: "250 mg", forma: "frasco", precoCentavos: 19000, categoria: "GERAL", tipoCategoria: "Hormonio" },
    { nome: "POOL TRIMETILADOR", doseTotal: "2,5 mg + 3,5 mg + 30 mg", forma: "ampola", precoCentavos: 19500, categoria: "ORTOMOLECULAR", tipoCategoria: "Blend",
      mistura: { componentes: [
        { nome: "METILCOBALAMINA", dose: 2.5, unidade: "mg", substanciaId: metil.length === 1 ? metil[0].id : undefined },
        { nome: "METILFOLATO", dose: 3.5, unidade: "mg", substanciaId: folato.length === 1 ? folato[0].id : undefined },
        { nome: "PIRIDOXAL-5-FOSFATO", dose: 30, unidade: "mg" },
      ] } },
    { nome: "SOMATROPINA LIBERACAO LENTA", doseTotal: "5 UI", forma: "frasco", precoCentavos: 25000, categoria: "GERAL", tipoCategoria: "Hormonio" },
  ];
  console.log(`Clínica confirmada: ${NOME} (id ${empresaId}). Modo: ${aplicar ? "GRAVAR" : "SOMENTE MOSTRAR"}`);
  if (!aplicar) { console.table(itens.map((i) => ({ nome: i.nome, dose: i.doseTotal, preco: i.precoCentavos / 100 }))); return; }
  for (const i of itens) console.log(i.nome, JSON.stringify(await cadastrarItemPadrao(pool, empresaId, null, i)));
}
main().then(() => pool.end()).catch((e) => { console.error(e.message); pool.end(); process.exit(1); });
