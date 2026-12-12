/**
 * Relevo de peças novas: a silhueta é desenhada pelo chamador e a luz é
 * calculada pela distância e pela direção da borda mais próxima.
 * Não é uma cópia dos pixels do logotipo de referência.
 */
export function aplicarRelevoNovo(canvas: HTMLCanvasElement, fonte: "pax" | "cursiva", raio: number): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const imagem = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const dados = imagem.data;
  const alfa = new Uint8Array(canvas.width * canvas.height);
  for (let p = 0; p < alfa.length; p++) alfa[p] = dados[p * 4 + 3];
  const alcance = Math.max(1, Math.min(12, Math.round(raio)));
  const limite2 = (alcance + 1) ** 2;
  for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
    const p = y * canvas.width + x;
    if (!alfa[p]) continue;
    let menor = limite2;
    let nx = 0, ny = 0, vizinhos = 0;
    for (let dy = -alcance; dy <= alcance; dy++) for (let dx = -alcance; dx <= alcance; dx++) {
      const dist2 = dx * dx + dy * dy;
      if (!dist2 || dist2 > menor) continue;
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < canvas.width && yy < canvas.height && alfa[yy * canvas.width + xx] >= 64) continue;
      if (dist2 < menor) { menor = dist2; nx = 0; ny = 0; vizinhos = 0; }
      nx += dx; ny += dy; vizinhos++;
    }
    const borda = vizinhos ? Math.max(0, 1 - Math.sqrt(menor) / (alcance + 1)) : 0;
    const modulo = Math.hypot(nx, ny);
    const direcao = modulo ? Math.max(-1, Math.min(1, (-nx - ny) / (Math.SQRT2 * modulo))) : 0;
    // As faces geométricas contrastam mais que os filetes delicados da cursiva.
    const contraste = fonte === "pax" ? 0.42 : 0.20;
    const luz = Math.max(0.08, Math.min(1, 0.64 + contraste * direcao * borda));
    const i = p * 4;
    dados[i] = Math.round(51 + luz * 198);
    dados[i + 1] = Math.round(31 + luz * 180);
    dados[i + 2] = Math.round(14 + luz * 142);
  }
  ctx.putImageData(imagem, 0, 0);
}
