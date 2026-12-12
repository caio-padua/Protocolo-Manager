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

test("reconstrói manchas isoladas sem alterar a transparência", async ({ page }) => {
  await page.goto("/font-packs");
  const resultado = await page.evaluate(async () => {
    const importar = new Function("caminho", "return import(caminho)");
    const { repararVaziosCursiva } = await importar("/src/lib/font-packs-reparar-cursiva.ts");
    const imagem = new ImageData(12, 12);
    const pintar = (x: number, y: number, cor: number[]) => imagem.data.set(cor, (y * 12 + x) * 4);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 10; x++) pintar(x, y, [190, 140, 75, 255]);
    pintar(5, 5, [12, 8, 4, 255]);
    pintar(2, 6, [10, 7, 4, 255]);
    const alfaAntes = Array.from(imagem.data).filter((_, i) => i % 4 === 3);
    repararVaziosCursiva(imagem);
    return {
      alfa: alfaAntes.every((a, p) => imagem.data[p * 4 + 3] === a),
      centro: imagem.data[(5 * 12 + 5) * 4],
      borda: imagem.data[(6 * 12 + 2) * 4],
      fundo: imagem.data[3],
    };
  });
  expect(resultado.alfa).toBe(true);
  expect(resultado.centro).toBeGreaterThan(100);
  expect(resultado.borda).toBeGreaterThan(60);
  expect(resultado.fundo).toBe(0);
});

test("repara entalhe mínimo sem fechar canal legítimo para o fundo", async ({ page }) => {
  await page.goto("/font-packs");
  const resultado = await page.evaluate(async () => {
    const importar = new Function("caminho", "return import(caminho)");
    const { repararVaziosCursiva } = await importar("/src/lib/font-packs-reparar-cursiva.ts");
    const imagem = new ImageData(15, 12);
    for (let y = 2; y < 10; y++) for (let x = 2; x < 13; x++) imagem.data.set([190, 140, 75, 255], (y * 15 + x) * 4);
    const apagar = (x: number, y: number) => imagem.data.set([0, 0, 0, 0], (y * 15 + x) * 4);
    apagar(2, 5); apagar(3, 5);
    for (let y = 0; y < 12; y++) apagar(8, y);
    repararVaziosCursiva(imagem);
    return { entalhe: imagem.data[(5 * 15 + 3) * 4 + 3], canal: imagem.data[(5 * 15 + 8) * 4 + 3] };
  });
  expect(resultado).toEqual({ entalhe: 255, canal: 0 });
});
