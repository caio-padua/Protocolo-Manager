import { test, expect } from "@playwright/test";
const json = (b: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(b) });

test("recuperar senha por código leva à tela de definir senha", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  let corpoConfirmar: unknown = null;
  await page.route("**/api/area-paciente/codigo/solicitar", (r) => r.fulfill(json({ ok: true, mensagem: "x" })));
  await page.route("**/api/area-paciente/codigo/confirmar", (r) => {
    corpoConfirmar = r.request().postDataJSON();
    return r.fulfill(json({ ok: true, token: "t".repeat(48) }));
  });
  await page.goto("/area");
  await page.getByText("Entrar com senha", { exact: true }).click();
  await page.getByTestId("esqueci-senha").click();
  await expect(page.getByTestId("recuperar-senha")).toBeVisible();
  const botao = page.getByTestId("botao-recuperar");
  const antes = await botao.boundingBox();
  await page.getByPlaceholder("000.000.000-00").fill("52998224725");
  await botao.click();
  await expect(page.getByText("Vale 10 minutos.", { exact: false })).toBeVisible();
  expect(await botao.boundingBox()).toEqual(antes);
  await page.screenshot({ path: "test-results/recuperar-codigo.png" });
  await page.getByTestId("campo-codigo").fill("123456");
  await botao.click();
  await expect(page.getByRole("heading", { name: "DEFINIR SENHA" })).toBeVisible();
  expect(corpoConfirmar).toEqual({ cpf: "52998224725", codigo: "123456" });
});
