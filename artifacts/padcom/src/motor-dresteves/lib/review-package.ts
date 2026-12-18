import { zipSync } from "fflate";
import { DoubleSide, Matrix4, Mesh, MeshPhysicalMaterial, Vector3 } from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { solidFromStl, transformSolid } from "./stl-solid";
import { closedCrown } from "./basal-cap";
import { binaryStl, meshGeometry } from "./scan-restorations";
import { signedVolume } from "./tooth-reconstruction";
import type { SolidMesh } from "./tooth-reconstruction";
import { veneerRim } from "./veneer-rim";
import { validateDeliveryMesh } from "./review-geometry";
import { pendingReview, reviewKey } from "./review-delivery";
import type { ReviewInput, ReviewRequest, ReviewResponse } from "./review-delivery";

function inArch(input: ReviewInput): SolidMesh {
  const { mesh, toArch, tooth, thickness } = input;
  if (
    !/^[1-4][1-8]$/u.test(String(tooth)) ||
    !Number.isFinite(thickness) ||
    thickness <= 0 ||
    !input.version.trim() ||
    !/^#[0-9a-f]{6}$/iu.test(input.color)
  ) {
    throw new Error("Confira dente, espessura, versão e cor.");
  }
  if (
    toArch.length !== 16 ||
    !toArch.every((v): boolean => Number.isFinite(v)) ||
    toArch[3] !== 0 ||
    toArch[7] !== 0 ||
    toArch[11] !== 0 ||
    toArch[15] !== 1
  ) {
    throw new Error("Transformação da arcada inválida.");
  }
  const matrix = new Matrix4().fromArray(toArch);
  const axes = [0, 1, 2].map((i): Vector3 => new Vector3().setFromMatrixColumn(matrix, i));
  if (
    Math.abs(matrix.determinant() - 1) > 1e-6 ||
    axes.some((axis, i): boolean =>
      axes.some((other, j): boolean => Math.abs(axis.dot(other) - Number(i === j)) > 1e-6),
    )
  ) {
    throw new Error("A transformação precisa preservar escala e orientação.");
  }
  if (mesh.index.length > 450_000 || mesh.positions.length > 450_000 || !closedCrown(mesh)) {
    throw new Error(
      "Confira se a lente é um sólido fechado, sem degenerações e dentro do limite local.",
    );
  }
  return transformSolid(mesh, matrix);
}

function isBinary(data: unknown): data is ArrayBuffer {
  return Object.prototype.toString.call(data) === "[object ArrayBuffer]";
}

async function coloredGlb(mesh: SolidMesh, input: ReviewInput): Promise<Uint8Array<ArrayBuffer>> {
  const geometry = meshGeometry(mesh);
  const material = new MeshPhysicalMaterial({
    color: input.color,
    roughness: 0.18,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    side: DoubleSide,
  });
  try {
    const model = new Mesh(geometry, material);
    model.name = "Lente " + String(input.tooth);
    // Keep binary vertex data in the STL frame. glTF uses metres and Y up.
    model.scale.setScalar(0.001);
    model.rotation.x = -Math.PI / 2;
    model.updateMatrix();
    const data = await new GLTFExporter().parseAsync(model, { binary: true, trs: true });
    if (!isBinary(data)) {
      throw new TypeError("Falha na geração do GLB.");
    }
    return new Uint8Array(data);
  } finally {
    geometry.dispose();
    material.dispose();
  }
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte): string =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

const encode = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s);

function confirmRim(input: ReviewInput): string | null {
  const rim = veneerRim(input.mesh, new Matrix4().fromArray(input.toArch));
  const c = input.coverage;
  const arc = rim?.cervical.reduce(
    (total, p, i, points): number => total + p.distanceTo(points[i - 1] ?? p),
    0,
  );
  if (
    c === null ||
    rim === null ||
    arc === undefined ||
    Math.abs(arc - c.cervicalMm) > 1e-6 ||
    Math.abs(rim.perimeterMm - c.perimeterMm) > 1e-6
  ) {
    return "O perímetro da lente mudou. Confira novamente a margem.";
  }
  return null;
}

// Binary STL has no vertex IDs. Reject a release if the actual importer
// re-welds two distinct vertices or loses the closed, oriented component.
function checkStl(bytes: Uint8Array<ArrayBuffer>, mesh: SolidMesh): string | null {
  const imported = solidFromStl(bytes.buffer);
  if (
    imported.positions.length !== mesh.positions.length ||
    imported.index.length !== mesh.index.length ||
    !closedCrown(imported)
  ) {
    return "A topologia mudou ao reabrir o STL. Revise os vértices próximos.";
  }
  return null;
}

async function prepare({ input, action }: ReviewRequest): Promise<ReviewResponse> {
  const mesh = inArch(input);
  const invalid = validateDeliveryMesh(mesh);
  if (invalid !== null && !closedCrown(mesh)) {
    return { error: invalid };
  }
  const stl = binaryStl(mesh.positions, mesh.index);
  const version = input.version.replaceAll(/[^A-Za-z0-9_-]/gu, "_").slice(0, 20);
  stl.fill(0, 0, 80);
  stl.set(
    encode("PaxMed Odonto FDI " + String(input.tooth) + " " + version + " - revisao tecnica em mm"),
    0,
  );
  const blocker =
    invalid ??
    pendingReview(input) ??
    confirmRim(input) ??
    checkStl(stl, mesh) ??
    (globalThis.crypto?.subtle === undefined
      ? "O navegador não oferece SHA-256 neste contexto."
      : null);
  if (blocker !== null && action.kind === "lab") {
    return { error: blocker };
  }
  const stlSha256 = blocker === null ? await sha256(stl) : "";
  const digest = blocker === null ? await sha256(encode(stlSha256 + reviewKey(input))) : null;
  if (action.kind !== "lab") {
    return { bytes: action.kind === "review" ? stl : null, digest, blocker };
  }
  if (digest === null || action.confirmedDigest !== digest) {
    return { error: "A versão mudou. Confira a lente novamente." };
  }
  const glb = await coloredGlb(mesh, input);
  const file = "lente-" + String(input.tooth);
  const manifest = {
    schema: "paxmed.veneer.review.v1",
    purpose: "Revisão técnica pelo protético",
    toothFDI: input.tooth,
    version: input.version,
    design: input.design,
    nominalThicknessMm: input.thickness,
    colorSRGB: input.color,
    localToArchColumnMajor: input.toArch,
    geometry: {
      frame: "arcada",
      units: "mm",
      triangles: mesh.index.length / 3,
      volumeMm3: signedVolume(mesh),
      closed: true,
      stlRoundTrip: { closed: true, weldToleranceMm: 1e-5 },
      intersectionCheck: "sem ocorrência detectada",
    },
    cervical: {
      method: "estimated-shared-facial-edges",
      source:
        "Limite vestibular dente–gengiva estimado na segmentação do escaneamento. Borda cervical estimada no perímetro interno da lente.",
      thresholdMm: 0.25,
      coverage: input.coverage,
    },
    review: { userConfirmed: true, revisionSha256: digest, generatedAt: new Date().toISOString() },
    files: {
      [file + ".stl"]: { sha256: stlSha256, format: "binary STL", unit: "mm" },
      [file + ".glb"]: { sha256: await sha256(glb), unit: "m", worldFromStl: "[x, z, -y] / 1000" },
    },
  };
  const bytes = Uint8Array.from(
    zipSync(
      {
        [file + ".stl"]: stl,
        [file + ".glb"]: glb,
        "manifesto.json": encode(JSON.stringify(manifest, null, 2)),
      },
      { level: 3 },
    ),
  );
  return { bytes, digest, blocker: null };
}

export async function prepareReview(request: ReviewRequest): Promise<ReviewResponse> {
  try {
    return await prepare(request);
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : "Não foi possível gerar os arquivos.",
    };
  }
}
