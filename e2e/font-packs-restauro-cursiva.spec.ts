import { expect, test } from "@playwright/test";

test("repara pequenos vazios sem apagar aberturas nem pontos separados", async ({ page }) => {
  await page.goto("/font-packs");
  const resultado = await page.evaluate(async () => {
    const importar = new Function("caminho", "return import(caminho)");
    const { repararVaziosCursiva } = await importar("/src/lib/font-packs-reparar-cursiva.ts");
    const imagem = new ImageData(18, 16);
    const pintar = (x: number, y: number, rgba: number[]) => {
      const p = (y * imagem.width + x) * 4;
      imagem.data.set(rgba, p);
    };
    for (let y = 3; y <= 12; y++) {
      for (let x = 3; x <= 12; x++) pintar(x, y, [180, 130, 70, 255]);
    }
    pintar(6, 4, [0, 0, 0, 0]); // ponto perdido dentro do traço
    for (let y = 7; y <= 9; y++) {
      for (let x = 7; x <= 9; x++) pintar(x, y, [0, 0, 0, 0]); // abertura legítima
    }
    pintar(3, 3, [0, 0, 0, 0]); // abertura diagonal para o fundo
    pintar(15, 2, [210, 170, 90, 255]); // ponto separado
    const antes = Array.from(imagem.data);
    const reparados = repararVaziosCursiva(imagem);
    const mudouVisivel = antes.some((valor, i) => antes[Math.floor(i / 4) * 4 + 3] > 0 && valor !== imagem.data[i]);
    const alfa = (x: number, y: number) => imagem.data[(y * imagem.width + x) * 4 + 3];
    return { reparados, mudouVisivel, buraco: alfa(6, 4), abertura: alfa(8, 8), diagonal: alfa(3, 3), ponto: alfa(15, 2), fundo: alfa(0, 0) };
  });
  expect(resultado).toEqual({ reparados: 1, mudouVisivel: false, buraco: 255, abertura: 0, diagonal: 0, ponto: 255, fundo: 0 });
});
