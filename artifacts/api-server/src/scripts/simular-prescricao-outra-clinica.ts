// SIMULAÇÃO (ordem do Dr. Caio, 03/12/2026): prescrição de OUTRA clínica para a cliente de teste Dayana (id 12),
// gravada pelo caminho REAL (registrarMedicacao origem "prescrita" + recalcularLembreteDoCliente). Idempotente.
// Não envia mensagem. Desfazer: marcar removido_em nas linhas com prescricao_ref = 'SIMULACAO-OUTRA-CLINICA'.
import { pool } from "@workspace/db";
import { ErroMedicacao, registrarMedicacao } from "../lib/cliente-medicacoes.js";
import { recalcularLembreteDoCliente } from "../lib/lembrete-medicacoes-recalculo.js";

const CLIENTE = 12;
const CLINICA = 7; // Instituto Barakat
const ITENS = [
  { nome: "Metformina 500 mg", doseValor: 500, doseUnidade: "mg" as const, periodos: ["almoco", "noite"] as const, refeicao: "apos" as const },
  { nome: "Vitamina D3 2.000 UI", doseValor: 2000, doseUnidade: "UI" as const, periodos: ["manha"] as const, refeicao: "com" as const },
];

for (const i of ITENS) {
  try {
    const r = await registrarMedicacao(pool, { clientId: CLIENTE, origem: "prescrita", empresaOrigemId: CLINICA, prescricaoRef: "SIMULACAO-OUTRA-CLINICA", nome: i.nome, doseValor: i.doseValor, doseUnidade: i.doseUnidade, periodos: [...i.periodos], refeicao: i.refeicao });
    console.log("criada", i.nome, r);
  } catch (e) {
    if (e instanceof ErroMedicacao && e.codigo === "medicacao_ja_cadastrada") console.log("ja existia", i.nome); else throw e;
  }
}
console.log("lembrete recalculado:", await recalcularLembreteDoCliente(CLIENTE, "simulacao_outra_clinica"));
await pool.end();
