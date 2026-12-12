/**
 * Reconstrói somente vazios minúsculos cercados por pixels da própria letra.
 * A cor interpolada é uma estimativa: a imagem original não é modificada.
 */
export function repararVaziosCursiva(imagem: ImageData): number {
  const { data, width, height } = imagem;
  const visitados = new Uint8Array(width * height);
  // Conexão diagonal com o fundo também conta como abertura legítima.
  const direcoes = [
    [-1, -1], [0, -1], [1, -1],
    [-1, 0],             [1, 0],
    [-1, 1],  [0, 1],   [1, 1],
  ] as const;
  let reparados = 0;

  for (let inicio = 0; inicio < width * height; inicio++) {
    if (visitados[inicio] || data[inicio * 4 + 3] !== 0) continue;
    const componente = [inicio];
    visitados[inicio] = 1;
    let tocaBorda = false;
    for (let pos = 0; pos < componente.length; pos++) {
      const atual = componente[pos];
      const x = atual % width;
      const y = Math.floor(atual / width);
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) tocaBorda = true;
      for (const [dx, dy] of direcoes) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const vizinho = ny * width + nx;
        if (!visitados[vizinho] && data[vizinho * 4 + 3] === 0) {
          visitados[vizinho] = 1;
          componente.push(vizinho);
        }
      }
    }
    if (tocaBorda || componente.length > 4) continue;

    const borda = new Set<number>();
    for (const pixel of componente) {
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const vizinho = ny * width + nx;
          if (data[vizinho * 4 + 3] > 0) borda.add(vizinho);
        }
      }
    }
    if (borda.size < 4) continue;
    const tons = [0, 0, 0, 0];
    let peso = 0;
    for (const pixel of borda) {
      const indice = pixel * 4;
      const alfa = data[indice + 3];
      for (let canal = 0; canal < 3; canal++) tons[canal] += data[indice + canal] * alfa;
      tons[3] += alfa;
      peso += alfa;
    }
    if (!peso) continue;
    for (const pixel of componente) {
      const indice = pixel * 4;
      for (let canal = 0; canal < 3; canal++) data[indice + canal] = Math.round(tons[canal] / peso);
      data[indice + 3] = Math.round(tons[3] / borda.size);
      reparados++;
    }
  }
  return reparados;
}
