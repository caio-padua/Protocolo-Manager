/**
 * Base interna de reserva. Não cria carteira, recarga, rota ou autorização.
 * Chamadores futuros devem verificar identidade, entidade, oferta e aceite
 * antes de chamar; nenhum fluxo da aplicação utiliza esta base atualmente.
 */
import { pool } from "@workspace/db";

type Ambiente = "teste" | "real";
type Escopo = { contaId: number; entidadeId: number; ambiente: Ambiente };
type Natureza = "reserva" | "liquidacao" | "liberacao" | "estorno";
type Resultado =
  | { ok: true; repetido: boolean; reservaId: string; disponivelCentavos: number; reservadoCentavos: number }
  | { ok: false; motivo: "DADOS_INVALIDOS" | "OPERACAO_REAL_BLOQUEADA" | "CARTEIRA_INEXISTENTE" | "SALDO_INSUFICIENTE" | "CONFLITO_CHAVE" | "RESERVA_INEXISTENTE" | "ESTADO_INVALIDO" | "VALOR_FORA_LIMITE" };

const LIMITE = 2_147_483_647;
const positivo = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0 && n <= LIMITE;
const chaveValida = (s: unknown): s is string => typeof s === "string" && s.length <= 200 && s.length > 0 && s.trim() === s;
const escopoValido = (e: Escopo) => e && positivo(e.contaId) && positivo(e.entidadeId) && (e.ambiente === "teste" || e.ambiente === "real");

type Entrada = Escopo & { chave: string } & (
  | { natureza: "reserva"; valorCentavos: number }
  | { natureza: Exclude<Natureza, "reserva">; reservaId: string }
);

export async function movimentarCredits(entrada: Entrada): Promise<Resultado> {
  if (!escopoValido(entrada) || !chaveValida(entrada.chave)
      || !["reserva", "liquidacao", "liberacao", "estorno"].includes(entrada.natureza)
      || (entrada.natureza === "reserva" && !positivo(entrada.valorCentavos))
      || (entrada.natureza !== "reserva" && (typeof entrada.reservaId !== "string" || !/^[1-9]\d{0,17}$/.test(entrada.reservaId)))) {
    return { ok: false, motivo: "DADOS_INVALIDOS" };
  }
  // Não há ainda verificação de autorização jurídico-contábil nem de credor.
  // Uma futura habilitação exige implementação explícita, revisão e testes.
  if (entrada.ambiente === "real") return { ok: false, motivo: "OPERACAO_REAL_BLOQUEADA" };
  const cx = await pool.connect();
  let descartarConexao = false;
  try {
    await cx.query("BEGIN");
    const carteira = (await cx.query(
      `SELECT id, disponivel_centavos, reservado_centavos FROM paxcare_credits_carteiras
       WHERE conta_id=$1 AND entidade_id=$2 AND ambiente=$3 FOR UPDATE`,
      [entrada.contaId, entrada.entidadeId, entrada.ambiente],
    )).rows[0];
    if (!carteira) { await cx.query("ROLLBACK"); return { ok: false, motivo: "CARTEIRA_INEXISTENTE" }; }
    const anterior = (await cx.query(
      `SELECT natureza, reserva_id, valor_centavos, disponivel_apos_centavos, reservado_apos_centavos
       FROM paxcare_credits_movimentos WHERE carteira_id=$1 AND chave=$2`, [carteira.id, entrada.chave],
    )).rows[0];
    if (anterior) {
      const igual = anterior.natureza === entrada.natureza && (entrada.natureza === "reserva"
        ? Number(anterior.valor_centavos) === entrada.valorCentavos
        : String(anterior.reserva_id) === entrada.reservaId);
      await cx.query("ROLLBACK");
      return igual
        ? { ok: true, repetido: true, reservaId: String(anterior.reserva_id),
            disponivelCentavos: Number(anterior.disponivel_apos_centavos), reservadoCentavos: Number(anterior.reservado_apos_centavos) }
        : { ok: false, motivo: "CONFLITO_CHAVE" };
    }
    let disponivel = Number(carteira.disponivel_centavos), reservado = Number(carteira.reservado_centavos);
    let reservaId: string;
    let valor: number;
    if (entrada.natureza === "reserva") {
      valor = entrada.valorCentavos;
      if (disponivel < valor) { await cx.query("ROLLBACK"); return { ok: false, motivo: "SALDO_INSUFICIENTE" }; }
      if (reservado + valor > LIMITE) { await cx.query("ROLLBACK"); return { ok: false, motivo: "VALOR_FORA_LIMITE" }; }
      const nova = await cx.query(`INSERT INTO paxcare_credits_reservas
        (carteira_id,chave,valor_centavos,estado) VALUES ($1,$2,$3,'reservada') RETURNING id`,
      [carteira.id, entrada.chave, valor]);
      reservaId = String(nova.rows[0].id);
      disponivel -= valor;
      reservado += valor;
    } else {
      const reserva = (await cx.query(`SELECT id, estado, valor_centavos FROM paxcare_credits_reservas
        WHERE id=$1 AND carteira_id=$2 FOR UPDATE`, [entrada.reservaId, carteira.id])).rows[0];
      if (!reserva) { await cx.query("ROLLBACK"); return { ok: false, motivo: "RESERVA_INEXISTENTE" }; }
      const estadoEsperado = entrada.natureza === "estorno" ? "liquidada" : "reservada";
      if (reserva.estado !== estadoEsperado) { await cx.query("ROLLBACK"); return { ok: false, motivo: "ESTADO_INVALIDO" }; }
      reservaId = String(reserva.id);
      valor = Number(reserva.valor_centavos);
      if (entrada.natureza === "liquidacao") reservado -= valor;
      if (entrada.natureza === "liberacao") { reservado -= valor; disponivel += valor; }
      if (entrada.natureza === "estorno") disponivel += valor;
      if (reservado < 0 || disponivel > LIMITE) { await cx.query("ROLLBACK"); return { ok: false, motivo: "VALOR_FORA_LIMITE" }; }
      const novoEstado = { liquidacao: "liquidada", liberacao: "liberada", estorno: "estornada" }[entrada.natureza];
      await cx.query("UPDATE paxcare_credits_reservas SET estado=$1 WHERE id=$2", [novoEstado, reservaId]);
    }
    await cx.query("UPDATE paxcare_credits_carteiras SET disponivel_centavos=$1, reservado_centavos=$2 WHERE id=$3", [disponivel, reservado, carteira.id]);
    await cx.query(`INSERT INTO paxcare_credits_movimentos
      (carteira_id,reserva_id,chave,natureza,valor_centavos,disponivel_apos_centavos,reservado_apos_centavos)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [carteira.id, reservaId, entrada.chave, entrada.natureza, valor, disponivel, reservado]);
    await cx.query("COMMIT");
    return { ok: true, repetido: false, reservaId, disponivelCentavos: disponivel, reservadoCentavos: reservado };
  } catch (e) {
    descartarConexao = true;
    try { await cx.query("ROLLBACK"); } catch { /* preserva o erro original e descarta a conexão */ }
    throw e;
  } finally {
    cx.release(descartarConexao);
  }
}
