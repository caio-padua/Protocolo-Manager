import { expect, test, type Page } from "@playwright/test";

const ACABAMENTOS = [
  "original",
  "ouro-polido",
  "ouro-escovado",
  "ouro-escovado-sem-realce",
  "ouro-escovado-com-realce",
  "aco-suave",
  "aco-realce",
  "aco-polido",
];

async function compararMascaraEntreAcabamentos(page: Page, fonte: string) {
  const canvas = page.getByTestId("fp-saida");
  let primeira = true;
  const aparencias = new Set<number>();

  for (const acabamento of ACABAMENTOS) {
    await page.getByTestId(acabamento === "original" ? "fp-acab-original-original" : `fp-acab-${acabamento}`).click();
    await expect(canvas).toHaveAttribute("data-acabamento", acabamento);
    await expect(canvas).toHaveAttribute("data-pronta", "true");

    const resultado = await canvas.evaluate((elemento, reiniciar) => {
      const canvas = elemento as HTMLCanvasElement;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas sem contexto bidimensional.");
      const imagem = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const alfa = new Array<number>(canvas.width * canvas.height);
      let hashRgb = 2166136261;
      for (let pixel = 0; pixel < alfa.length; pixel++) {
        const indice = pixel * 4;
        alfa[pixel] = imagem[indice + 3];
        if (alfa[pixel] === 0) continue;
        for (let canal = 0; canal < 3; canal++) {
          hashRgb ^= imagem[indice + canal];
          hashRgb = Math.imul(hashRgb, 16777619);
        }
      }

      const estado = window as typeof window & {
        __fontPacksMascara?: { largura: number; altura: number; alfa: number[] };
      };
      if (reiniciar || !estado.__fontPacksMascara) {
        estado.__fontPacksMascara = { largura: canvas.width, altura: canvas.height, alfa };
        return { igual: true, largura: canvas.width, altura: canvas.height, hashRgb: hashRgb >>> 0 };
      }

      const base = estado.__fontPacksMascara;
      if (base.largura !== canvas.width || base.altura !== canvas.height) {
        return { igual: false, largura: canvas.width, altura: canvas.height, diferenca: "dimensões", hashRgb: hashRgb >>> 0 };
      }
      for (let pixel = 0; pixel < alfa.length; pixel++) {
        if (base.alfa[pixel] !== alfa[pixel]) {
          return { igual: false, largura: canvas.width, altura: canvas.height, diferenca: pixel, hashRgb: hashRgb >>> 0 };
        }
      }
      return { igual: true, largura: canvas.width, altura: canvas.height, hashRgb: hashRgb >>> 0 };
    }, primeira);
    aparencias.add(resultado.hashRgb);

    expect(
      resultado.igual,
      `${fonte}: ${acabamento} mudou as dimensões ou a máscara alfa (${resultado.diferenca ?? "sem diferença informada"}).`,
    ).toBe(true);
    primeira = false;
  }
  expect(aparencias.size, `${fonte}: original e metais precisam de aparências distintas.`).toBe(ACABAMENTOS.length);
}

test("ouro e aço preservam exatamente a mesma fonte, as medidas e a máscara alfa", async ({ page }) => {
  await page.goto(
    "/font-packs?modo=unica&texto=P%C3%81%21%3F%23%40%28%29%5B%5D&fonte=pax&acabamento=ouro-escovado-sem-realce&fundo=transparente",
  );
  const canvas = page.getByTestId("fp-saida");
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  await compararMascaraEntreAcabamentos(page, "geométrica PAX");

  await page.getByTestId("fp-texto").fill("Med, Olá!?");
  await page.getByTestId("fp-fonte-cursiva").click();
  await expect(canvas).toHaveAttribute("data-fonte", "cursiva");
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  await compararMascaraEntreAcabamentos(page, "cursiva");

  await page.getByTestId("fp-modo-composta").click();
  await expect(canvas).toHaveAttribute("data-fonte", "mista");
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  await compararMascaraEntreAcabamentos(page, "composição geométrica + cursiva");

  await page.getByTestId("fp-acab-ouro-escovado-sem-realce").click();
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  const downloadPronto = page.waitForEvent("download");
  await page.getByTestId("fp-baixar").click();
  const download = await downloadPronto;
  expect(download.suggestedFilename()).toBe("pax-paxmed-ouro-escovado-sem-realce-transparente.png");
});
