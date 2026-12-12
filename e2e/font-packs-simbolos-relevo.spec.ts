import { expect, test } from "@playwright/test";

test("cada símbolo aparece nas duas fontes e nas três alturas", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/font-packs?modo=unica");
  const resultado = await page.evaluate(async () => {
    const motor = await import("/src/lib/font-packs-render.ts");
    const { SIMBOLOS_PAX } = await import("/src/lib/font-packs-simbolos.ts");
    const falhas: string[] = [];
    let examinados = 0;
    const medir = (c: HTMLCanvasElement) => {
      const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
      let x1 = c.width, y1 = c.height, x2 = -1, y2 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (pixels[(y * c.width + x) * 4 + 3] < 128) continue;
        x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
      }
      return { largura: x2 - x1 + 1, altura: y2 - y1 + 1, x1, x2, y1, y2, w: c.width, h: c.height };
    };
    for (const ch of Array.from(SIMBOLOS_PAX) as string[]) for (const fonte of ["pax", "cursiva"] as const) {
      if (motor.caracteresNaoSuportados(ch).length) falhas.push(`${fonte} ${ch}: rejeitado`);
      const medidas = [];
      for (const altura of [120, 160, 240] as const) {
        const imagem = await motor.renderizarWordmarkPax([{ texto: ch, fonte }], {
          acabamento: "preto", fundo: "transparente", altura, misto: false,
        });
        const box = medir(imagem);
        if (box.x2 < 0 || box.y2 < 0) falhas.push(`${fonte} ${ch} ${altura}: vazio`);
        if (box.x1 <= 0 || box.y1 <= 0 || box.x2 >= box.w - 1 || box.y2 >= box.h - 1)
          falhas.push(`${fonte} ${ch} ${altura}: cortado na saída`);
        medidas.push(box);
        examinados++;
      }
      for (const indice of [0, 2]) {
        const fator = indice === 0 ? 0.75 : 1.5;
        for (const chave of ["largura", "altura"] as const)
          if (Math.abs(medidas[indice][chave] - medidas[1][chave] * fator) > 4)
            falhas.push(`${fonte} ${ch}: ${chave} fora de proporção`);
      }
    }
    return { examinados, falhas };
  });
  expect(resultado.examinados).toBeGreaterThan(250);
  expect(resultado.falhas).toEqual([]);
});

test("agudo geométrico tem faces distintas e caracteres combinados não são omitidos", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/font-packs?modo=unica");
  const resultado = await page.evaluate(async () => {
    const { desenharMarca } = await import("/src/lib/font-packs-acentos.ts");
    const motor = await import("/src/lib/font-packs-render.ts");
    const marca = document.createElement("canvas");
    marca.width = 200; marca.height = 120;
    const ctx = marca.getContext("2d")!;
    desenharMarca(ctx, "\u0301", "pax", 100, 20, 100, 60);
    const pixels = ctx.getImageData(0, 0, marca.width, marca.height).data;
    const tons = new Set<number>();
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] > 250) tons.add(pixels[i]);
    const falhas: string[] = [];
    for (const fonte of ["pax", "cursiva"] as const) {
      const texto = "Pádua!?#@\"()[]{}";
      const antes = await motor.renderizarWordmarkPax([{ texto: "Pádua", fonte }], { acabamento: "original", fundo: "transparente", altura: 160, misto: false });
      const depois = await motor.renderizarWordmarkPax([{ texto, fonte }], { acabamento: "original", fundo: "transparente", altura: 160, misto: false });
      if (depois.width <= antes.width || motor.caracteresNaoSuportados(texto).length) falhas.push(fonte);
    }
    return { tons: tons.size, falhas };
  });
  expect(resultado.tons).toBeGreaterThan(20);
  expect(resultado.falhas).toEqual([]);
});
