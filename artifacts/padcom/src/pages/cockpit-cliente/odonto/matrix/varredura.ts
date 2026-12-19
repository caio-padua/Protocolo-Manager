// Canvas local e efêmero. Só recebe a projeção do próprio painel e contagens públicas.
export function desenharFaixa(destino: HTMLCanvasElement, fonte: HTMLCanvasElement, percentual: number, faces: number, quadro: number) {
  const c = destino.getContext("2d");
  if (!c || !fonte.width || !fonte.height) return;
  const w = destino.width, h = destino.height;
  const p = Math.max(0, Math.min(100, Math.floor(percentual)));
  const x = Math.round(p*w/100);
  c.clearRect(0,0,w,h);
  c.save();
  c.beginPath(); c.rect(0,0,x,h); c.clip();
  c.fillStyle = "#051a1d"; c.fillRect(0,0,w,h);
  const texto = " " + faces.toString(2) + " · " + faces.toString(16).toUpperCase() + " ";
  c.font = "10px monospace";
  for (let i=0; i<x; i+=9) {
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
  for (let j=0;j<h;j+=4) c.fillRect(0,j,x,1);
  c.restore();
  const grad=c.createLinearGradient(x-15,0,x+15,0);
  ["#14ffb400","#1ac68199","#dbfff6","#00bd88","#38ffb500"].forEach((v,i)=>grad.addColorStop([0,.4,.5,.57,1][i]!,v));
  c.fillStyle=grad;c.fillRect(x-15,0,30,h);
  const mid=Math.max(31,Math.min(w-31,x)), y=Math.floor(h*.50);
  c.fillStyle="#052e2c";c.fillRect(mid-29,y-15,58,30);
  c.strokeStyle="#81ffce";c.strokeRect(mid-29,y-15,58,30);
  c.fillStyle="#ceffeb"; c.textAlign="center"; c.font="bold 15px monospace";c.fillText(p+"%",mid,y+5);c.textAlign="start";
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
