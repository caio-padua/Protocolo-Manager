import { describe, expect, it } from "vitest";
import {
  ALVO_DENTISTA_PADRAO,
  CONSTANTES_MATRIX4D,
  VERDADE_INDUSTRIAL_SIMULADA,
  analisarProcessoIndustrial,
  avaliarLente,
  calcularAlturaContato,
  compensarDimensao,
  criarMulberry32,
  criarPchip,
  dente11Natural,
  gerarLoteEscaneado,
  intervaloDesejoColuna,
  obterMovimento,
  perfilNatural11,
  resolverMaximoPossivel,
} from "./index";

describe("PAXODONTO Matrix 4D — motor geométrico, 4D e industrial", () => {
  it("PCHIP interpola exatamente nos nós e preserva monotonicidade", () => {
    const xs = [0, 1, 2, 4];
    const ys = [0, 1, 2, 2.5];
    const f = criarPchip(xs, ys);
    for (let i = 0; i < xs.length; i += 1) {
      expect(f(xs[i])).toBeCloseTo(ys[i], 8);
    }
    let anterior = f(0);
    for (let x = 0.05; x <= 4; x += 0.05) {
      const atual = f(x);
      expect(atual).toBeGreaterThanOrEqual(anterior - 1e-9);
      anterior = atual;
    }
  });

  it("perfil natural do dente 11 tem espessura positiva e seção coerente", () => {
    for (const z of [0, 2, 5, 10.5]) {
      const p = perfilNatural11(z);
      expect(p.a).toBeGreaterThan(2.5);
      expect(p.ling).toBeGreaterThan(p.lab);
      expect(p.b).toBeGreaterThan(0.4);
    }
    const centro = dente11Natural(0, 5);
    expect(centro).not.toBeNull();
    expect(centro!.yMax - centro!.yMin).toBeGreaterThan(5);
  });

  it("movimento 4D nunca atravessa o dente 11 natural e z_e é monotônico na protrusão", () => {
    const mov = obterMovimento();
    expect(mov.poses.length).toBeGreaterThanOrEqual(95);

    // Protrusão: primeiras 19 poses (yl vai de -0,8 até -2,65 -> antagonista desliza para fora e desce em z).
    for (let i = 1; i < 19; i += 1) {
      expect(mov.poses[i].ze).toBeLessThanOrEqual(mov.poses[i - 1].ze + 1e-6);
    }

    // Em nenhuma pose o antagonista invade a face lingual do dente 11 natural.
    for (const pose of mov.poses) {
      for (let x = pose.xc - 2.7; x <= pose.xc + 2.7; x += 0.2) {
        const nat = dente11Natural(x, pose.ze);
        if (nat) {
          // A face labial do antagonista (pose.yl) nunca está à frente da face lingual do 11 em z <= pose.ze.
          expect(pose.yl).toBeGreaterThanOrEqual(nat.yMax - 0.15);
        }
      }
    }
    expect(calcularAlturaContato(1.95, -0.8)).toBeGreaterThanOrEqual(calcularAlturaContato(1.95, -2.65));
  });

  it("recorte garante folga oclusal dinâmica >= 0,10 mm e folga proximal >= 0,05 mm", () => {
    const r = avaliarLente(ALVO_DENTISTA_PADRAO);
    expect(r.volumeDesejoMm3).toBeGreaterThan(r.volumeFinalMm3);
    expect(r.folgaOclusalDinamicaMinMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.folgaOclusalMin - 0.005);
    expect(r.folgaProximalMinMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.folgaProximalMin - 0.005);
    expect(r.recuoGengivalMinMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.recuoGengivalMin - 0.02);
    // O alvo padrão gera conflito proposital no desejo (folga do desejo < 0,10 mm).
    expect(r.folgaDesejoDinamicaMinMm).toBeLessThan(CONSTANTES_MATRIX4D.folgaOclusalMin);
  });

  it("volume da lente desejada bate com amostragem Monte Carlo independente (margem ~3%)", () => {
    const p = { deltaL: 1.5, deltaW: 0.5, deltaV: 0.4, preparo: 0.3, inclinacaoLingual: 0.2 };
    const r = avaliarLente(p);
    const rng = criarMulberry32(998877);
    const xMin = -4.6;
    const xMax = 6.2;
    const yMin = -4.5;
    const yMax = 4.0;
    const zMin = -3.4;
    const zMax = 10.6;
    const volCaixa = (xMax - xMin) * (yMax - yMin) * (zMax - zMin);
    const N = 60000;
    let dentro = 0;

    for (let i = 0; i < N; i += 1) {
      const x = xMin + rng() * (xMax - xMin);
      const y = yMin + rng() * (yMax - yMin);
      const z = zMin + rng() * (zMax - zMin);
      const iv = intervaloDesejoColuna(x, z, p);
      if (iv && y >= iv.yMin && y <= iv.yMax) dentro += 1;
    }

    const volMc = (dentro / N) * volCaixa;
    const erroRel = Math.abs(volMc - r.volumeDesejoMm3) / r.volumeDesejoMm3;
    expect(erroRel).toBeLessThan(0.035);
  });

  it("engenharia reversa entrega proposta 100% viável dentro das restrições", () => {
    const rev = resolverMaximoPossivel(ALVO_DENTISTA_PADRAO);
    const r = avaliarLente(rev.proposta);
    expect(r.viavel).toBe(true);
    expect(r.espessuraMinimaControleMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.espessuraMinima - 0.005);
    expect(r.folgaOclusalDinamicaMinMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.folgaOclusalMin - 0.005);
    expect(r.folgaProximalMinMm).toBeGreaterThanOrEqual(CONSTANTES_MATRIX4D.folgaProximalMin - 0.005);
    expect(rev.proposta.preparo).toBeLessThanOrEqual(CONSTANTES_MATRIX4D.esmalteMaximo);
    expect(r.excecoes.length).toBe(0);
  });

  it("matriz industrial recupera (k, b), reduz erro médio e é determinística", () => {
    const lote1 = gerarLoteEscaneado([], 24);
    const lote2 = gerarLoteEscaneado([], 24);
    expect(lote1).toEqual(lote2);

    const analise = analisarProcessoIndustrial(lote1);
    expect(analise.kEstimado).toBeCloseTo(VERDADE_INDUSTRIAL_SIMULADA.k, 1);
    expect(analise.bEstimado).toBeCloseTo(VERDADE_INDUSTRIAL_SIMULADA.b, 1);
    expect(analise.erroMedioComCompensacaoMm).toBeLessThan(analise.erroMedioSemCompensacaoMm * 0.5);
    expect(compensarDimensao(1.0, analise.kEstimado, analise.bEstimado)).toBeGreaterThan(1.02);
  });
});
