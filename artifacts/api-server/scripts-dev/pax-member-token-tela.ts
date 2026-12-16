import { sql } from "drizzle-orm"; import { db } from "@workspace/db"; import * as M from "../src/lib/pax-member/servico";
const r: any = await db.execute(sql`INSERT INTO clients (name,cpf,birth_date,phone,empresa_id,location_id,status) VALUES ('TESTE SINTETICO PAXMEMBER VERIF TELA','90019940165','1990-05-06','11900000000',5,8,'active') RETURNING id`);
const id = r.rows[0].id;
const p = await M.criarPedido({ clientId: id, empresaId: 5, empresasSolicitadas: [5, 14], canal: "presencial", docConferido: { tipo: "RG" }, por: "tela", permitidas: () => true, sintetico: true });
console.log("TOKEN", p.token); process.exit(0);
