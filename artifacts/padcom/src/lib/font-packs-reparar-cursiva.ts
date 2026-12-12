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
  // Preenche uma falha de borda de um pixel só quando a passagem do fundo
  // continua conectada em oito direções; não fecha canais entre duas aberturas.
  const antesDaBorda = new Uint8ClampedArray(data);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4;
      if (antesDaBorda[i + 3] !== 0) continue;
      const claros: number[] = [];
      const fundo: Array<readonly [number, number]> = [];
      for (const [dx, dy] of direcoes) {
        const j = ((y + dy) * width + x + dx) * 4;
        if (antesDaBorda[j + 3] >= 200) claros.push(j);
        else fundo.push([dx, dy]);
      }
      if (claros.length < 6 || fundo.length === 0) continue;
      if (fundo.length === 2 && (Math.abs(fundo[0][0] - fundo[1][0]) > 1 || Math.abs(fundo[0][1] - fundo[1][1]) > 1)) continue;
      for (let canal = 0; canal < 4; canal++) {
        data[i + canal] = Math.round(claros.reduce((soma, j) => soma + antesDaBorda[j + canal], 0) / claros.length);
      }
      reparados++;
    }
  }
  // Corrige apenas pontos escuros isolados dentro de uma face clara e opaca.
  // A cópia impede que o resultado de um reparo contamine o diagnóstico seguinte.
  const fonte = new Uint8ClampedArray(data);
  const luminosidade = (i: number) => 0.2126 * fonte[i] + 0.7152 * fonte[i + 1] + 0.0722 * fonte[i + 2];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4;
      if (fonte[i + 3] < 240 || luminosidade(i) >= 55) continue;
      const vizinhos: number[] = [];
      for (const [dx, dy] of direcoes) {
        const j = ((y + dy) * width + x + dx) * 4;
        if (fonte[j + 3] >= 240 && luminosidade(j) > 100) vizinhos.push(j);
      }
      if (vizinhos.length < 7) continue;
      for (let canal = 0; canal < 3; canal++) {
        data[i + canal] = Math.round(vizinhos.reduce((soma, j) => soma + fonte[j + canal], 0) / vizinhos.length);
      }
      reparados++;
    }
  }
  // Fundo preto incorporado à borda: reduzir manchas quase pretas somente
  // quando há transparência e uma face dourada próxima, sem mexer no alfa.
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4;
      if (fonte[i + 3] === 0 || luminosidade(i) >= 48) continue;
      let temFundo = false;
      let melhor = -1;
      let brilho = 95;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const j = (ny * width + nx) * 4;
        if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && fonte[j + 3] < 24) temFundo = true;
        if (fonte[j + 3] > 180 && luminosidade(j) > brilho) { brilho = luminosidade(j); melhor = j; }
      }
      if (!temFundo || melhor < 0) continue;
      for (let canal = 0; canal < 3; canal++) data[i + canal] = Math.round(fonte[melhor + canal] * 0.55);
      reparados++;
    }
  }
  return reparados;
}
