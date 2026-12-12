import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("examina cada letra e algarismo nas três alturas sem deformação", async ({ page }) => {
  await page.goto("/font-packs");
  const relatorio = await page.evaluate(async () => {
    const motor = await import("/src/lib/font-packs-render.ts");
    const falhas: string[] = [];
    let examinados = 0;
    const caixa = (c: HTMLCanvasElement) => {
      const { width, height } = c;
      const dados = c.getContext("2d")!.getImageData(0, 0, width, height).data;
      let minX = width, maxX = -1, minY = height, maxY = -1;
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        if (dados[(y * width + x) * 4 + 3] < 128) continue;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      return { largura: maxX - minX + 1, altura: maxY - minY + 1 };
    };
    for (const fonte of ["pax", "cursiva"] as const) {
      const meta = await (await fetch(`/font-packs/${fonte}/meta.json`)).json();
      const glifos = Object.entries(meta.glifos) as Array<[string, { file: string; w: number; h: number; dy: number }]>;
      const caps = glifos.filter(([c]) => /^[A-Z]$/.test(c)).map(([, g]) => g.h - 2 * meta.pad).sort((a, b) => a - b);
      const nums = glifos.filter(([c]) => /^\d$/.test(c)).map(([, g]) => g.h - 2 * meta.pad).sort((a, b) => a - b);
      for (const [ch, g] of glifos) {
        const img = new Image();
        img.src = `/font-packs/${fonte}/${g.file}`;
        await img.decode();
        const origem = document.createElement("canvas");
        origem.width = img.naturalWidth; origem.height = img.naturalHeight;
        origem.getContext("2d")!.drawImage(img, 0, 0);
        const fonteCaixa = caixa(origem);
        for (const altura of [120, 160, 240] as const) {
          const resultado = await motor.renderizarWordmarkPax([{ texto: ch, fonte }], { acabamento: "preto", fundo: "transparente", altura, misto: false });
          const saida = caixa(resultado);
          const base = altura / caps[Math.floor(caps.length / 2)];
          const cauda = fonte === "pax" && ch === "Q" ? Math.max(0, g.dy) : 0;
          const alvo = /^\d$/.test(ch) ? nums[Math.floor(nums.length / 2)] : caps[Math.floor(caps.length / 2)];
          const escala = fonte === "pax" ? base * alvo / (g.h - 2 * meta.pad - cauda) : base;
          const difW = Math.abs(saida.largura - fonteCaixa.largura * escala);
          const difH = Math.abs(saida.altura - fonteCaixa.altura * escala);
          if (difW > 4 || difH > 4) falhas.push(`${fonte} ${ch} ${altura}: largura ${difW.toFixed(1)}, altura ${difH.toFixed(1)}`);
          examinados++;
        }
      }
    }
    return { examinados, falhas };
  });
  expect(relatorio.examinados).toBe(294);
  expect(relatorio.falhas).toEqual([]);
});

test("acentos das duas fontes aparecem, aceitam decomposição e exportam a mesma imagem", async ({ page }) => {
  await page.goto("/font-packs?modo=unica&fonte=cursiva&fundo=transparente");
  const canvas = page.getByTestId("fp-saida");
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  const resultados = await page.evaluate(async () => {
    const motor = await import("/src/lib/font-packs-render.ts");
    const letras = "ÁÀÂÃÉÊÍÓÔÕÚÜÇáàâãéêíóôõúüç";
    const falhas: string[] = [];
    for (const fonte of ["pax", "cursiva"] as const) for (const ch of letras) {
      const opcoes = { acabamento: "preto" as const, fundo: "transparente" as const, altura: 160 as const, misto: false };
      const composta = await motor.renderizarWordmarkPax([{ texto: ch, fonte }], opcoes);
      const decomposta = await motor.renderizarWordmarkPax([{ texto: ch.normalize("NFD"), fonte }], opcoes);
      const simples = await motor.renderizarWordmarkPax([{ texto: ch.normalize("NFD")[0], fonte }], opcoes);
      if (composta.toDataURL() !== decomposta.toDataURL() || composta.toDataURL() === simples.toDataURL()) falhas.push(`${fonte}: ${ch}`);
    }
    return falhas;
  });
  expect(resultados).toEqual([]);

  const input = page.getByTestId("fp-texto");
  const texto = "Caio Henrique Souza Pádua!?#@\"()[]";
  await input.fill(texto);
  await expect(input).toHaveValue(texto);
  await expect(canvas).toHaveAttribute("data-pronta", "true");
  const esperado = await canvas.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const downloadPronto = page.waitForEvent("download");
  await page.getByTestId("fp-baixar").click();
  const download = await downloadPronto;
  const bytes = await readFile((await download.path())!);
  const obtido = `data:image/png;base64,${bytes.toString("base64")}`;
  const iguais = await page.evaluate(async ({ esperado, obtido }) => {
    const carregar = async (src: string) => { const img = new Image(); img.src = src; await img.decode(); return img; };
    const [a, b] = await Promise.all([carregar(esperado), carregar(obtido)]);
    if (a.width !== b.width || a.height !== b.height) return false;
    const extrair = (img: HTMLImageElement) => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const ctx = c.getContext("2d")!; ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    };
    const x = extrair(a), y = extrair(b);
    return x.every((valor, indice) => valor === y[indice]);
  }, { esperado, obtido });
  expect(iguais).toBe(true);
  await input.fill("Pádua🙂");
  await expect(page.getByRole("status")).toContainText("Alguns caracteres");
});

test("botões de fundo funcionam no celular e preservam transparência real", async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 874 });
  await page.goto("/font-packs?modo=unica&texto=P%C3%A1dua&fonte=cursiva&acabamento=ouro-escovado-sem-realce");
  const canvas = page.getByTestId("fp-saida");
  for (const [fundo, esperado] of [
    ["branco", [255, 255, 255, 255]],
    ["preto", [0, 0, 0, 255]],
    ["transparente", [0, 0, 0, 0]],
  ] as const) {
    await page.getByTestId(`fp-fundo-${fundo}`).click();
    await expect(canvas).toHaveAttribute("data-pronta", "true");
    const pixel = await canvas.evaluate((c) => Array.from((c as HTMLCanvasElement).getContext("2d")!.getImageData(0, 0, 1, 1).data));
    expect(pixel).toEqual(esperado);
  }
});
