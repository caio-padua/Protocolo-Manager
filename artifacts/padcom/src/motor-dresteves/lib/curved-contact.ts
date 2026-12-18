// s is arc length relative to a proposed boundary, h the occlusal height around the arch.
// Fitting uses the visible buccal envelope; an absent sample never counts as a valley.
export type ContactObservation = { s: number; h: number; radius: number };
type Valley = { s: number; h: number };
type Profile = Map<number, Array<number>>;
type ArcModel = { start: number; end: number; offset: (height: number) => number };
const CELL_MM = 0.2;
const STRIP_MM = 0.5;

function peak(profile: Profile, index: number): number | null {
  const values = profile.get(index);
  if (values === undefined || values.length < 2) {
    return null;
  }
  values.sort((a, b): number => a - b);
  return values[Math.floor(0.9 * values.length)] ?? null;
}

function ridge(surface: ReadonlyMap<number, number>, i: number, direction: number): number | null {
  const samples: Array<number> = [];
  for (let j = 3; j <= 6; j++) {
    const value = surface.get(i + direction * j);
    if (value !== undefined) {
      samples.push(value);
    }
  }
  if (samples.length < 2) {
    return null;
  }
  samples.sort((a, b): number => b - a);
  return samples[1] ?? null;
}

function groove(profile: Profile, limit: number): number | null {
  const outer = new Map<number, number>();
  for (const k of profile.keys()) {
    const value = peak(profile, k);
    if (value !== null) {
      outer.set(k, value);
    }
  }
  let candidate: number | null = null;
  let best = 0.35;
  for (const [i, value] of outer) {
    const s = i * CELL_MM;
    const before = outer.get(i - 1);
    const after = outer.get(i + 1);
    if (
      Math.abs(s) > limit ||
      before === undefined ||
      after === undefined ||
      value > Math.min(before, after)
    ) {
      continue;
    }
    const left = ridge(outer, i, -1);
    const right = ridge(outer, i, 1);
    if (left === null || right === null) {
      continue;
    }
    const depth = Math.min(left, right) - value;
    if (
      depth > best ||
      (depth === best && candidate !== null && Math.abs(s) < Math.abs(candidate))
    ) {
      best = depth;
      candidate = s;
    }
  }
  return candidate;
}

// Least squares in a centered basis [1, t, t²]. The determinant rejects degenerate rows.
function fit(rows: ReadonlyArray<Valley>): ArcModel | null {
  const start = rows[0]?.h;
  const end = rows.at(-1)?.h;
  if (start === undefined || end === undefined || rows.length < 5 || end - start < 2) {
    return null;
  }
  const center = rows.reduce((sum, p): number => sum + p.h, 0) / rows.length;
  const mean = rows.reduce((sum, p): number => sum + p.s, 0) / rows.length;
  let second = 0;
  let third = 0;
  let fourth = 0;
  let linear = 0;
  let quadratic = 0;
  for (const row of rows) {
    const t = row.h - center;
    second += t * t;
    third += t ** 3;
    fourth += t ** 4;
    linear += t * (row.s - mean);
    quadratic += t * t * (row.s - mean);
  }
  const variance = fourth - (second * second) / rows.length;
  const determinant = second * variance - third * third;
  if (determinant < 1e-8) {
    return null;
  }
  const a = (second * quadratic - third * linear) / determinant;
  const b = (variance * linear - third * quadratic) / determinant;
  const offset = (height: number): number => {
    const t = height - center;
    return mean + b * t + a * (t * t - second / rows.length);
  };
  return { start, end, offset };
}

/**
 * Only interpolate the observed range, retaining the original border outside it.
 * @param points - Buccal and lingual samples around an existing FDI boundary, in millimetres.
 * @param limit - Maximum permissible movement of this boundary in millimetres.
 * @returns Signed offset by height, or null for insufficient geometric support.
 */
export function contactBoundary(
  points: ReadonlyArray<ContactObservation>,
  limit: number,
): ((height: number) => number | null) | null {
  const profiles = new Map<number, Profile>();
  for (const point of points) {
    const level = Math.round(point.h / STRIP_MM);
    const column = Math.round(point.s / CELL_MM);
    const profile = profiles.get(level) ?? new Map<number, Array<number>>();
    const bucket = profile.get(column) ?? [];
    bucket.push(point.radius);
    profile.set(column, bucket);
    profiles.set(level, profile);
  }
  const rows: Array<Valley> = [];
  for (const [i, profile] of profiles) {
    const s = groove(profile, limit);
    if (s !== null) {
      rows.push({ s, h: i * STRIP_MM });
    }
  }
  rows.sort((a, b): number => a.h - b.h);
  const initial = fit(rows);
  if (initial === null) {
    return null;
  }
  const consistent = rows.filter((p): boolean => Math.abs(p.s - initial.offset(p.h)) <= 0.25);
  if (consistent.length < rows.length * 0.8) {
    return null;
  }
  const model = fit(consistent);
  if (model === null) {
    return null;
  }
  for (let i = 1; i < consistent.length; i++) {
    const row = consistent[i];
    const last = consistent[i - 1];
    if (
      row === undefined ||
      last === undefined ||
      row.h - last.h > 1 ||
      Math.abs(model.offset(row.h) - model.offset(last.h)) > (row.h - last.h) * 0.7
    ) {
      return null;
    }
  }
  return (height: number): number | null => {
    if (height < model.start - STRIP_MM / 2 || height > model.end + STRIP_MM / 2) {
      return null;
    }
    const s = model.offset(Math.max(model.start, Math.min(model.end, height)));
    return Math.abs(s) <= limit ? s : null;
  };
}
