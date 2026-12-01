/** Cadastro com senha provisoria + login bloqueado/troca obrigatoria. Servidor completo em banco descartavel, dados sinteticos. */
import { describe, expect, it, vi } from "vitest";
import { subirServidorCompleto } from "./helpers/servidor-completo";

vi.mock("../lib/sheets-dicionario", () => ({ sincronizarDicionarioSheets: vi.fn(async () => ({})) }));
vi.mock("../lib/seed-avatares", () => ({ runSeedAvatares: vi.fn(async () => ({})) }));

describe("senha provisoria nas rotas", () => {
  it("cadastra, bloqueia login provisorio, troca e entra; bloqueia apos 5 erros", async () => {
    const s = await subirServidorCompleto();
    const { hashPassword } = await import("../lib/collaborator-auth.js");
    await s.pool.query(`INSERT INTO empresas (id, nome, ativa, status, tipo) VALUES (5, 'Clinica Sintetica', true, 'ATIVO', 'clinic')`);
    await s.pool.query(`INSERT INTO professionals (id,name,email,password_hash,is_platform_owner,registration_number,empresa_id) VALUES
      (1,'Titular Sintetico','titular@teste.com',$1,true,'111111',5)`, [hashPassword("Senha-Teste-9a!")]);
    await s.pool.query(`SELECT setval(pg_get_serial_sequence('professionals','id'), 10)`);
    await (await import("../lib/area-paciente-conta.js")).criarTabelaContasExcluidas(s.pool);
    const srv = s.app.listen(0, "127.0.0.1");
    await new Promise((r) => srv.once("listening", r));
    const base = `http://127.0.0.1:${(srv.address() as any).port}/api`;
    const post = (p: string, b: unknown, t?: string) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(b) });
    try {
      const login = await post("/collaborator/login", { identifier: "titular@teste.com", password: "Senha-Teste-9a!" });
      expect(login.status).toBe(200);
      const { token } = await login.json() as any;

      const cad = await post("/professionals", { name: "Fulana de Souza Lima", email: "fulana@teste.com", category: "enfermagem", areaId: 1, serviceTypes: [] }, token);
      const corpo = await cad.text();
      expect(cad.status, corpo).toBe(201);
      const row = (await s.pool.query(`SELECT must_change_password m, password_hash IS NOT NULL t FROM professionals WHERE email='fulana@teste.com'`)).rows[0];
      expect(row).toEqual({ m: true, t: true });

      const prov = await post("/collaborator/login", { identifier: "fulana@teste.com", password: "Lima1234@" });
      expect(prov.status).toBe(200);
      expect(await prov.json()).toEqual({ mustChangePassword: true });

      const fraca = await post("/collaborator/first-password", { identifier: "fulana@teste.com", currentPassword: "Lima1234@", newPassword: "abc" });
      expect(fraca.status).toBe(400);
      const troca = await post("/collaborator/first-password", { identifier: "fulana@teste.com", currentPassword: "Lima1234@", newPassword: "Nova-Senha-77!" });
      expect(troca.status).toBe(200);
      expect(typeof ((await troca.json()) as any).token).toBe("string");
      expect((await post("/collaborator/login", { identifier: "fulana@teste.com", password: "Nova-Senha-77!" })).status).toBe(200);
      expect((await post("/collaborator/first-password", { identifier: "fulana@teste.com", currentPassword: "Nova-Senha-77!", newPassword: "Outra-Senha-88!" })).status).toBe(401);

      // a tentativa recusada de first-password acima ja contou 1 erro
      // Cliente: senha provisoria = 6 primeiros digitos do CPF; troca obrigatoria; bloqueio por tentativas.
      const cc = await post("/clients", { name: "Cliente Sintetico", cpf: "529.982.247-25", email: "c@teste.com", phone: "11999990000", status: "active" }, token);
      expect(cc.status, await cc.clone().text()).toBe(201);
      const cr = (await s.pool.query(`SELECT must_change_password m FROM clients WHERE cpf='529.982.247-25'`)).rows[0];
      expect(cr).toEqual({ m: true });
      const lc = await post("/area-paciente/login", { cpf: "52998224725", password: "529982" });
      expect(await lc.json()).toEqual({ mustChangePassword: true });
      for (let i = 0; i < 5; i++) expect((await post("/area-paciente/login", { cpf: "52998224725", password: "errada" })).status).toBe(401);
      expect((await post("/area-paciente/login", { cpf: "52998224725", password: "529982" })).status).toBe(429);

      for (let i = 0; i < 4; i++) expect((await post("/collaborator/login", { identifier: "fulana@teste.com", password: "errada" })).status).toBe(401);
      expect((await post("/collaborator/login", { identifier: "fulana@teste.com", password: "Nova-Senha-77!" })).status).toBe(429);
    } finally { srv.close(); await s.parar(); }
  }, 120_000);
});
