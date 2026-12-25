// espessura-raio-3d.ts — v3: retém cruzamento positivo abaixo de tMin como candidato ambíguo próximo
// e testa interseção coplanar/quase paralela no plano de maior área sem invalidar faces paralelas distantes.

export type V3 = readonly [number, number, number];
export type Tri3 = readonly [V3, V3, V3];

export type MotivoAbstencaoRaio =
  | "ENTRADA_INVALIDA"
  | "TRIANGULO_DEGENERADO"
  | "SEM_INTERSECAO"
  | "DISTANCIA_NAO_POSITIVA"
  | "GRAZING_OU_ARESTA_AMBIGUA"
  | "MULTIPLAS_INTERSECOES_AMBIGUAS";

export type ResultadoEspessuraRaio =
  | {
      readonly status: "medido";
      readonly distanciaMm: number;
      readonly t: number;
      readonly pontoIntersecao: V3;
      readonly indiceTriangulo: number;
      readonly intersecoesValidas: number;
    }
  | {
      readonly status: "abster";
      readonly motivo: MotivoAbstencaoRaio;
      readonly detalhe: string;
      readonly intersecoesValidas: number;
    };

export interface OpcoesRaioEspessura {
  readonly tMin?: number;
  readonly tMax?: number;
  readonly epsArea?: number;
  readonly epsBorda?: number;
  readonly epsAgrupamentoMm?: number;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const finite3 = (a: V3): boolean =>
  Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);

type V2 = readonly [number, number];

function dropAxis2D(p: V3, dropAxis: 0 | 1 | 2): V2 {
  if (dropAxis === 0) return [p[1], p[2]];
  if (dropAxis === 1) return [p[0], p[2]];
  return [p[0], p[1]];
}

function cross2(a: V2, b: V2): number {
  return a[0] * b[1] - a[1] * b[0];
}

function pointInTri2D(p: V2, a: V2, b: V2, c: V2, eps: number): boolean {
  const s1 = cross2([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
  const s2 = cross2([c[0] - b[0], c[1] - b[1]], [p[0] - b[0], p[1] - b[1]]);
  const s3 = cross2([a[0] - c[0], a[1] - c[1]], [p[0] - c[0], p[1] - c[1]]);
  const hasNeg = s1 < -eps || s2 < -eps || s3 < -eps;
  const hasPos = s1 > eps || s2 > eps || s3 > eps;
  return !(hasNeg && hasPos);
}

function segIntersect2D(p1: V2, p2: V2, q1: V2, q2: V2, eps: number): boolean {
  const r: V2 = [p2[0] - p1[0], p2[1] - p1[1]];
  const s: V2 = [q2[0] - q1[0], q2[1] - q1[1]];
  const denom = cross2(r, s);
  const qp: V2 = [q1[0] - p1[0], q1[1] - p1[1]];

  if (Math.abs(denom) <= eps) {
    // Colinear: verifica sobreposição projetada
    if (Math.abs(cross2(qp, r)) > eps) return false;
    const rLen2 = r[0] * r[0] + r[1] * r[1];
    if (rLen2 <= eps) return false;
    const t0 = (qp[0] * r[0] + qp[1] * r[1]) / rLen2;
    const t1 = t0 + (s[0] * r[0] + s[1] * r[1]) / rLen2;
    const lo = Math.min(t0, t1);
    const hi = Math.max(t0, t1);
    return hi >= -eps && lo <= 1 + eps;
  }

  const t = cross2(qp, s) / denom;
  const u = cross2(qp, r) / denom;
  return t >= -eps && t <= 1 + eps && u >= -eps && u <= 1 + eps;
}

function coplanarRayHitsTriangle(
  origem: V3,
  dir: V3,
  a: V3,
  b: V3,
  c: V3,
  normal: V3,
  tMin: number,
  tMax: number,
  epsArea: number,
): number | null {
  const distPlano = dot(sub(a, origem), normal);
  const denom = dot(dir, normal);
  const tolPlano = Math.max(1e-6, Math.sqrt(epsArea));
  if (Math.abs(distPlano) > tolPlano || Math.abs(denom) > 1e-4) {
    return null;
  }

  const dropAxis: 0 | 1 | 2 =
    Math.abs(normal[0]) >= Math.abs(normal[1]) && Math.abs(normal[0]) >= Math.abs(normal[2])
      ? 0
      : Math.abs(normal[1]) >= Math.abs(normal[2])
        ? 1
        : 2;

  const pStart = dropAxis2D(origem, dropAxis);
  const pEnd = dropAxis2D(
    [origem[0] + dir[0] * tMax, origem[1] + dir[1] * tMax, origem[2] + dir[2] * tMax],
    dropAxis,
  );
  const ta = dropAxis2D(a, dropAxis);
  const tb = dropAxis2D(b, dropAxis);
  const tc = dropAxis2D(c, dropAxis);

  const eps2 = Math.max(1e-7, Math.sqrt(epsArea));
  const hit2D =
    pointInTri2D(pStart, ta, tb, tc, eps2) ||
    pointInTri2D(pEnd, ta, tb, tc, eps2) ||
    segIntersect2D(pStart, pEnd, ta, tb, eps2) ||
    segIntersect2D(pStart, pEnd, tb, tc, eps2) ||
    segIntersect2D(pStart, pEnd, tc, ta, eps2);

  if (!hit2D) return null;

  // Menor projeção positiva ao longo do raio sobre os vértices/arestas do triângulo
  // Lower bound conservador: a projeção mínima de um triângulo convexo
  // limita o primeiro contato; quando atravessa a origem, abster a partir de tMin.
  return Math.max(tMin, Math.min(...[a,b,c].map(v=>dot(sub(v,origem),dir))));
}

/**
 * Mede a distância do ponto `origem` (intaglio) ao primeiro cruzamento válido
 * na malha `externa` ao longo de `direcao` normalizada, sem usar receita.
 * Não trata inversão de winding como prova de orientação anatômica.
 */
export function medirEspessuraPorRaio(
  origem: V3,
  direcao: V3,
  externa: readonly Tri3[],
  opcoes: OpcoesRaioEspessura = {},
): ResultadoEspessuraRaio {
  const tMin = opcoes.tMin ?? 1e-5;
  const tMax = opcoes.tMax ?? 1e6;
  const epsArea = opcoes.epsArea ?? 1e-12;
  const epsBorda = opcoes.epsBorda ?? 1e-6;
  const epsAgrupamentoMm = opcoes.epsAgrupamentoMm ?? 1e-3;

  if (
    !finite3(origem) ||
    !finite3(direcao) ||
    !Number.isFinite(tMin) ||
    !Number.isFinite(tMax) ||
    tMin <= 0 ||
    tMax <= tMin ||
    !Number.isFinite(epsArea) ||
    epsArea <= 0 ||
    !Number.isFinite(epsBorda) ||
    epsBorda < 0 ||
    epsBorda >= 1 / 3 ||
    !Number.isFinite(epsAgrupamentoMm) ||
    epsAgrupamentoMm < 0
  ) {
    return {
      status: "abster",
      motivo: "ENTRADA_INVALIDA",
      detalhe:
        "Origem, direção ou tolerâncias inválidas (exige epsArea > 0, 0 <= epsBorda < 1/3, epsAgrupamentoMm >= 0, 0 < tMin < tMax).",
      intersecoesValidas: 0,
    };
  }

  const lenDir = norm(direcao);
  if (!Number.isFinite(lenDir) || Math.abs(lenDir - 1) > 1e-4) {
    return {
      status: "abster",
      motivo: "ENTRADA_INVALIDA",
      detalhe: "Direção deve estar normalizada (||dir|| ~= 1).",
      intersecoesValidas: 0,
    };
  }
  const dir: V3 = [direcao[0] / lenDir, direcao[1] / lenDir, direcao[2] / lenDir];

  interface Hit {
    readonly t: number;
    readonly dist: number;
    readonly ponto: V3;
    readonly idx: number;
  }

  const interiorHits: Hit[] = [];
  const boundaryHits: Hit[] = [];
  const subThresholdPositiveHits: Hit[] = [];
  let hitsInvalidos = 0;
  let validTriangles = 0;
  let degeneratedTriangles = 0;
  let grazingOrParallel = 0;

  for (let i = 0; i < externa.length; i++) {
    const tri = externa[i]!;
    const [a, b, c] = tri;
    if (!finite3(a) || !finite3(b) || !finite3(c)) {
      degeneratedTriangles++;
      continue;
    }
    const e1 = sub(b, a);
    const e2 = sub(c, a);
    const cr = cross(e1, e2);
    const area2 = norm(cr);
    if (!Number.isFinite(area2) || area2 <= epsArea) {
      degeneratedTriangles++;
      continue;
    }
    validTriangles++;
    const normal: V3 = [cr[0] / area2, cr[1] / area2, cr[2] / area2];

    // Möller–Trumbore sem culling por winding (não infere orientação anatômica por winding).
    const pvec = cross(dir, e2);
    const det = dot(e1, pvec);
    const cosAngle = Math.abs(dot(dir, normal));
    if (!Number.isFinite(det) || Math.abs(det) <= epsArea || cosAngle <= 1e-4) {
      grazingOrParallel++;
      // Quase paralelo mas não coplanar: testar cruzamento com o plano da face.
      // Usar a AABB como limite conservador de candidatura, nunca como medição.
      // Um candidato próximo duvidoso deve gerar abstenção.
      const denPlano = dot(dir, normal), tPlano = denPlano === 0 ? NaN : dot(sub(a, origem), normal) / denPlano;
      if (Number.isFinite(tPlano) && tPlano > 0 && tPlano <= tMax) {
        const pPlano: V3 = [origem[0]+dir[0]*tPlano, origem[1]+dir[1]*tPlano, origem[2]+dir[2]*tPlano];
        const tol = Math.max(1e-6, Math.sqrt(epsArea));
        if ([0,1,2].every(k => pPlano[k]! >= Math.min(a[k]!,b[k]!,c[k]!)-tol && pPlano[k]! <= Math.max(a[k]!,b[k]!,c[k]!)+tol)) {
          const h: Hit = {t:tPlano, dist:tPlano, ponto:pPlano, idx:i};
          (tPlano <= tMin ? subThresholdPositiveHits : boundaryHits).push(h);
        }
      }
      const tCoplanar = coplanarRayHitsTriangle(origem, dir, a, b, c, normal, tMin, tMax, epsArea);
      if (tCoplanar !== null && tCoplanar <= tMax) {
        const ponto: V3 = [
          origem[0] + dir[0] * tCoplanar,
          origem[1] + dir[1] * tCoplanar,
          origem[2] + dir[2] * tCoplanar,
        ];
        const hit: Hit = { t: tCoplanar, dist: tCoplanar, ponto, idx: i };
        if (tCoplanar <= tMin) {
          subThresholdPositiveHits.push(hit);
        } else {
          boundaryHits.push(hit);
        }
      }
      continue;
    }

    const invDet = 1 / det;
    const tvec = sub(origem, a);
    const u = dot(tvec, pvec) * invDet;
    if (!Number.isFinite(u) || u < -epsBorda || u > 1 + epsBorda) continue;

    const qvec = cross(tvec, e1);
    const v = dot(dir, qvec) * invDet;
    if (!Number.isFinite(v) || v < -epsBorda || u + v > 1 + epsBorda) continue;

    const t = dot(e2, qvec) * invDet;
    if (!Number.isFinite(t)) {
      hitsInvalidos++;
      continue;
    }
    if (t <= 0) {
      hitsInvalidos++;
      continue;
    }
    if (t > tMax) continue;

    const ponto: V3 = [
      origem[0] + dir[0] * t,
      origem[1] + dir[1] * t,
      origem[2] + dir[2] * t,
    ];
    const dist = Math.hypot(
      ponto[0] - origem[0],
      ponto[1] - origem[1],
      ponto[2] - origem[2],
    );
    if (!Number.isFinite(dist) || dist <= 0) {
      hitsInvalidos++;
      continue;
    }

    const hit: Hit = { t, dist, ponto, idx: i };

    // Retém cruzamento positivo abaixo de tMin como candidato ambíguo próximo
    if (t <= tMin) {
      subThresholdPositiveHits.push(hit);
      continue;
    }

    const onBoundaryOrEdge =
      u <= epsBorda || v <= epsBorda || u + v >= 1 - epsBorda;
    if (onBoundaryOrEdge) {
      boundaryHits.push(hit);
    } else {
      interiorHits.push(hit);
    }
  }

  interiorHits.sort((x, y) => x.t - y.t);
  boundaryHits.sort((x, y) => x.t - y.t);
  subThresholdPositiveHits.sort((x, y) => x.t - y.t);

  const firstInterior = interiorHits[0];
  const minSubThresholdT = subThresholdPositiveHits[0]?.t ?? Infinity;
  const minBoundaryT = boundaryHits[0]?.t ?? Infinity;

  // Se há cruzamento positivo abaixo de tMin (ou coplanar interceptando o raio)
  // próximo/anterior ao primeiro hit interior, abster para não mascarar colisão/contato.
  if (
    minSubThresholdT < Infinity &&
    (!firstInterior || minSubThresholdT <= firstInterior.t + epsAgrupamentoMm)
  ) {
    return {
      status: "abster",
      motivo: "GRAZING_OU_ARESTA_AMBIGUA",
      detalhe: firstInterior
        ? `Cruzamento positivo abaixo de tMin (t=${minSubThresholdT.toExponential(2)}) precede/colide com hit interior (t=${firstInterior.t.toFixed(5)}).`
        : `Cruzamento positivo abaixo de tMin (t=${minSubThresholdT.toExponential(2)}).`,
      intersecoesValidas: interiorHits.length,
    };
  }

  if (
    minBoundaryT < Infinity &&
    (!firstInterior || minBoundaryT <= firstInterior.t + epsAgrupamentoMm)
  ) {
    return {
      status: "abster",
      motivo: "GRAZING_OU_ARESTA_AMBIGUA",
      detalhe: firstInterior
        ? `Cruzamento em borda/aresta/coplanar (t=${minBoundaryT.toFixed(5)}) precede ou colide com o primeiro hit interior (t=${firstInterior.t.toFixed(5)}).`
        : `Cruzamento apenas em borda/aresta/coplanar ambígua (t=${minBoundaryT.toFixed(5)}).`,
      intersecoesValidas: interiorHits.length,
    };
  }

  if (!firstInterior) {
    if (hitsInvalidos > 0) {
      return {
        status: "abster",
        motivo: "DISTANCIA_NAO_POSITIVA",
        detalhe:
          "Cruzamento apenas em t <= 0 ou distância não positiva (possível superfície invertida).",
        intersecoesValidas: 0,
      };
    }
    if (validTriangles === 0 && degeneratedTriangles > 0) {
      return {
        status: "abster",
        motivo: "TRIANGULO_DEGENERADO",
        detalhe: "Malha externa sem triângulos válidos.",
        intersecoesValidas: 0,
      };
    }
    if (grazingOrParallel > 0) {
      return {
        status: "abster",
        motivo: "GRAZING_OU_ARESTA_AMBIGUA",
        detalhe: "Apenas incidência paralela/rasante.",
        intersecoesValidas: 0,
      };
    }
    return {
      status: "abster",
      motivo: "SEM_INTERSECAO",
      detalhe: "Nenhuma interseção válida ao longo do raio.",
      intersecoesValidas: 0,
    };
  }

  const segundoInterior = interiorHits[1];
  if (
    segundoInterior &&
    Math.abs(segundoInterior.t - firstInterior.t) <= epsAgrupamentoMm &&
    segundoInterior.idx !== firstInterior.idx
  ) {
    return {
      status: "abster",
      motivo: "MULTIPLAS_INTERSECOES_AMBIGUAS",
      detalhe: `Dois cruzamentos interiores próximos (t1=${firstInterior.t.toFixed(5)}, t2=${segundoInterior.t.toFixed(5)}).`,
      intersecoesValidas: interiorHits.length,
    };
  }

  return {
    status: "medido",
    distanciaMm: firstInterior.dist,
    t: firstInterior.t,
    pontoIntersecao: firstInterior.ponto,
    indiceTriangulo: firstInterior.idx,
    intersecoesValidas: interiorHits.length,
  };
}

// --- Fixtures analíticas mínimas (sem dependências externas) ---
export const FIXTURES_RAIO_ESPESSURA = {
  plana04Mm: {
    origem: [0, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [
      [[-5, 0.4, -5], [5, 0.4, -5], [5, 0.4, 5]],
      [[-5, 0.4, -5], [5, 0.4, 5], [-5, 0.4, 5]],
    ] as readonly Tri3[],
  },
  plana04MmInteriorSeparado: {
    origem: [1, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [
      [[-5, 0.4, -5], [5, 0.4, -5], [5, 0.4, 5]],
      [[-5, 0.4, -5], [5, 0.4, 5], [-5, 0.4, 5]],
    ] as readonly Tri3[],
  },
  bordaProximaAntesDeHitPosterior: {
    origem: [0, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [
      [[-5, 0.4, -5], [5, 0.4, -5], [5, 0.4, 5]],
      [[-5, 0.4, -5], [5, 0.4, 5], [-5, 0.4, 5]],
      [[-5, 0.8, -5], [5, 0.8, -5], [0, 0.8, 5]],
    ] as readonly Tri3[],
  },
  semIntersecao: {
    origem: [0, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [[[-5, -2, -5], [5, -2, -5], [0, -2, 5]]] as readonly Tri3[],
  },
  superficieInvertida: {
    origem: [0, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [[[-5, -0.4, -5], [5, -0.4, -5], [0, -0.4, 5]]] as readonly Tri3[],
  },
  duasIntersecoes: {
    origem: [0, 0, 0] as V3,
    direcao: [0, 1, 0] as V3,
    externa: [
      [[-5, 0.4, -5], [5, 0.4, -5], [0, 0.4, 5]],
      [[-5, 0.4002, -5], [5, 0.4002, -5], [0, 0.4002, 5]],
    ] as readonly Tri3[],
  },
} as const;

