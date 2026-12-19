export const COLUNAS_VARREDURA = 24;
export interface Retangulo { x: number; y: number; w: number; h: number }

/** Região já revelada: colunas completas à esquerda + a coluna atual preenchida de cima para baixo.
 *  Função pura (testável sem tela). `percentual` é o andamento real do trabalho, de 0 a 100. */
export function regioesReveladas(percentual: number, w: number, h: number, colunas = COLUNAS_VARREDURA): Retangulo[] {
  const p = Math.max(0, Math.min(100, percentual));
  if (p >= 100) return [{ x: 0, y: 0, w, h }];
  const largura = w / colunas, pos = (p / 100) * colunas, cheias = Math.floor(pos), fracao = pos - cheias;
  const r: Retangulo[] = [];
  if (cheias > 0) r.push({ x: 0, y: 0, w: cheias * largura, h });
  if (fracao > 0) r.push({ x: cheias * largura, y: 0, w: largura, h: fracao * h });
  return r;
}

// Canvas local e efêmero. Só recebe a projeção do próprio painel e contagens públicas.
// `rotulo` (ex.: "REPLAY") substitui a porcentagem quando o movimento não mede trabalho real.
export function desenharFaixa(destino: HTMLCanvasElement, fonte: HTMLCanvasElement, percentual: number, faces: number, quadro: number, rotulo?: string) {
  const c = destino.getContext("2d");
  if (!c || !fonte.width || !fonte.height) return;
  const w = destino.width, h = destino.height;
  const bruto = Math.max(0, Math.min(100, percentual));
  const p = Math.floor(bruto);
  const regioes = regioesReveladas(bruto, w, h);
  const x = Math.round(Math.min(w, ((Math.floor(bruto * COLUNAS_VARREDURA / 100) + 0.5) * w) / COLUNAS_VARREDURA));
  const xs = Math.max(...regioes.map(r => r.x + r.w), 0);
  c.clearRect(0,0,w,h);
  if (regioes.length === 0) return;
  c.save();
  c.beginPath(); for (const r of regioes) c.rect(r.x, r.y, r.w, r.h); c.clip();
  c.fillStyle = "#051a1d"; c.fillRect(0,0,w,h);
  const texto = " " + faces.toString(2) + " · " + faces.toString(16).toUpperCase() + " ";
  c.font = "10px monospace";
  for (let i=0; i<xs; i+=9) {
    for (let j=0; j<h+13; j+=13) {
      c.fillStyle = (i+j+quadro)%23<3 ? "#3c947a" : "#165049";
      c.fillText(texto[(i*7+j+quadro)%texto.length]!,i,j);
    }
  }
  c.globalAlpha=.76;
  c.filter="grayscale(1) contrast(1.3) sepia(1) hue-rotate(95deg) saturate(2.5)";
  c.drawImage(fonte,0,0,w,h);
  c.filter="none"; c.globalAlpha=1;
  c.globalCompositeOperation="multiply"; c.fillStyle="#52ffc4"; c.fillRect(0,0,w,h);
  c.globalCompositeOperation="source-over";
  c.fillStyle="#002a2580";
  for (let j=0;j<h;j+=4) c.fillRect(0,j,xs,1);
  c.restore();
  const grad=c.createLinearGradient(x-15,0,x+15,0);
  ["#14ffb400","#1ac68199","#dbfff6","#00bd88","#38ffb500"].forEach((v,i)=>grad.addColorStop([0,.4,.5,.57,1][i]!,v));
  c.fillStyle=grad;c.fillRect(x-15,0,30,h);
  const mid=Math.max(31,Math.min(w-31,x)), y=Math.floor(h*.50);
  c.fillStyle="#052e2c";c.fillRect(mid-29,y-15,58,30);
  c.strokeStyle="#81ffce";c.strokeRect(mid-29,y-15,58,30);
  c.fillStyle="#ceffeb"; c.textAlign="center"; c.font="bold 15px monospace";c.fillText(rotulo ?? p+"%",mid,y+5);c.textAlign="start";
}

export function iniciarSom() {
  const audio=new AudioContext();
  const ganho=audio.createGain();
  ganho.gain.value=.023;
  ganho.connect(audio.destination);
  for(const freq of [57, 86, 116]){
    const o=audio.createOscillator();o.type="triangle";o.frequency.value=freq;
    o.connect(ganho);o.start();
  }
  return () => { void audio.close(); };
}
