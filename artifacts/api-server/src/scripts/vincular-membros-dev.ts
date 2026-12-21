// SOMENTE DESENVOLVIMENTO. Cria os vínculos de teste ordenados pelo Dr. Caio, usando as rotas REAIS do servidor (nada gravado direto no banco):
//   1) adesão ao PAX Member no Instituto Pádua (pedido da recepção -> aceite do titular);
//   2) vínculo com as demais clínicas (pedido da recepção por CPF -> aceite do titular).
// O aceite do titular é feito com sessão de cliente gerada localmente (mesmo mecanismo dos testes). Nada é enviado a ninguém (fila NAO_ENVIADA_DEV).
// Uso: NODE_ENV=development pnpm --filter @workspace/api-server exec tsx src/scripts/vincular-membros-dev.ts
// Idempotente: vínculo ativo é pulado. Não imprime CPF nem nascimento.
import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { createPortalToken } from "../lib/portal-token";

const BASE = process.env["API_LOCAL"] ?? "http://localhost:8080/api";
const PADUA = 5;
/** [cliente, nome para o log, clínicas além do Pádua] */
const PLANO: ReadonlyArray<{ clientId: number; nome: string; outras: number[] }> = [
  { clientId: 12, nome: "Dayana", outras: [14, 15] },
  { clientId: 11, nome: "Carlúcia", outras: [14, 15] },
];

type Resp = { status: number; corpo: any };
async function api(metodo: string, caminho: string, token: string, corpo?: unknown): Promise<Resp> {
  const r = await fetch(`${BASE}${caminho}`, { method: metodo, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
}
const exige = (r: Resp, quando: string, esperados = [200, 201]): any => {
  if (!esperados.includes(r.status)) throw new Error(`${quando}: HTTP ${r.status} ${JSON.stringify(r.corpo).slice(0, 300)}`);
  return r.corpo;
};
async function linhas<T>(q: ReturnType<typeof sql>): Promise<T[]> { return ((await db.execute(q)) as unknown as { rows: T[] }).rows; }
const temVinculo = async (clientId: number, empresaId: number): Promise<boolean> =>
  (await linhas<{ id: number }>(sql`SELECT v.id FROM pax_member_vinculos v WHERE v.client_id=${clientId} AND v.empresa_id=${empresaId} AND v.estado='ativo'`)).length > 0;

async function main() {
  if (process.env["NODE_ENV"] !== "development") throw new Error("Permitido apenas em desenvolvimento (NODE_ENV=development).");
  const login = process.env["PAXTER_OPERATOR_LOGIN_RETRY"] || process.env["PAXTER_OPERATOR_LOGIN"]; const senha = process.env["PAXTER_OPERATOR_PASSWORD"];
  if (!login || !senha) throw new Error("Credenciais operacionais não configuradas.");
  const l = await fetch(`${BASE}/collaborator/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ identifier: login, password: senha }) });
  if (!l.ok) throw new Error(`Login operacional recusado (HTTP ${l.status}).`);
  const colab = ((await l.json()) as { token: string }).token;

  for (const p of PLANO) {
    const titular = createPortalToken(p.clientId);
    const [c] = await linhas<{ cpf: string; birth_date: string }>(sql`SELECT cpf, birth_date FROM clients WHERE id=${p.clientId} AND deleted_at IS NULL`);
    if (!c) throw new Error(`Cliente ${p.clientId} não encontrado.`);

    if (await temVinculo(p.clientId, PADUA)) console.log(`${p.nome}: adesão e vínculo com o Instituto Pádua já existem (pulado)`);
    else {
      const ped = exige(await api("POST", "/pax-member/recepcao/pedidos", colab, { clientId: p.clientId, empresaId: PADUA, canal: "paxcare" }), `${p.nome}: pedido de adesão`);
      exige(await api("GET", `/area-paciente/pax-member/pedidos/${ped.pedidoId}/termo`, titular), `${p.nome}: leitura do termo`);
      const out = exige(await api("POST", `/area-paciente/pax-member/pedidos/${ped.pedidoId}/decidir`, titular,
        { leuTermo: true, escolhas: { adesao: "SIM", vinculos: { [String(PADUA)]: "SIM" }, reconhecimento: "SIM", ofertas: "NAO" } }), `${p.nome}: aceite da adesão`);
      console.log(`${p.nome}: adesão ${out.estado}; vínculos ativos ${JSON.stringify(out.vinculosAtivos)}`);
    }

    for (const emp of p.outras) {
      if (await temVinculo(p.clientId, emp)) { console.log(`${p.nome}: vínculo com a clínica ${emp} já existe (pulado)`); continue; }
      const ped = exige(await api("POST", "/pax-member/recepcao/vinculo-clinica", colab, { cpf: c.cpf, nascimento: c.birth_date, empresaId: emp }), `${p.nome}: pedido da clínica ${emp}`);
      const dec = exige(await api("POST", `/area-paciente/pax-member/pedidos-clinica/${ped.pedidoId}/decidir`, titular, { decisao: "SIM" }), `${p.nome}: aceite da clínica ${emp}`);
      console.log(`${p.nome}: clínica ${emp} (${ped.clinica}) -> ${JSON.stringify(dec).slice(0, 120)}`);
    }
  }
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.message); process.exit(1); });
