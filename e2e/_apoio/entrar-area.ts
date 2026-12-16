import type { Page } from "@playwright/test";

// A Área do Cliente não aceita mais a entrada de prévia por endereço (preview_id).
// Este apoio entra pela tela real de CPF + nascimento, com a identificação e o pré-cadastro SIMULADOS (dados sintéticos).
const json = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });

export async function entrarNaArea(page: Page, nome = "Maria Sintética"): Promise<void> {
  // Registradas na hora da entrada (depois das rotas do teste): o Playwright usa a última registrada para o mesmo endereço,
  // então só identify, pré-cadastro e sessão ficam simulados aqui; o restante continua com as rotas do próprio teste.
  await page.route("**/api/client-portal/identify", (r) => r.fulfill(json({ id: 10, name: nome, cpf: null, token: "token-sintetico" })));
  await page.route("**/api/area-paciente/pre-cadastro", (r) => r.fulfill(json({ exigido: false, completo: true, pendentes: [], valores: {} })));
  await page.route("**/api/area-paciente/sessao/**", (r) => r.fulfill(json({ ok: true })));
  await page.goto("/area");
  await page.getByPlaceholder("000.000.000-00").fill("11144477735");
  await page.getByPlaceholder("DD/MM/AAAA").fill("01011980");
  await page.getByRole("button", { name: /ENTRAR/ }).first().click();
}
