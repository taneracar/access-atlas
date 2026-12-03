export type Direction = "up" | "down" | "left" | "right";

export const DIRECTION_WORD: Record<Direction, string> = {
  up: "north",
  down: "south",
  left: "west",
  right: "east",
};

const VECTOR: Record<Direction, [number, number]> = {
  up: [0, -1], // screen y grows downwards
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/** Widest angle (each side) a bordering county may sit from the arrow. */
export const NEIGHBOR_CONE_DEG = 60;
/** Narrower cone used when no bordering county lies in that direction. */
export const FALLBACK_CONE_DEG = 45;

export interface NavContext {
  /** Projected (screen) centroid for every county id. */
  points: Map<string, [number, number]>;
  neighbors: Map<string, string[]>;
}

function angleAndDistance(
  from: [number, number],
  to: [number, number],
  dir: Direction,
): { angle: number; distance: number } {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return { angle: 180, distance };
  const [vx, vy] = VECTOR[dir];
  const cos = (dx * vx + dy * vy) / distance;
  const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
  return { angle, distance };
}

/**
 * Where an arrow key goes from `fromId`.
 *
 * 1. Prefer a county that shares a border with the current one and whose
 *    centroid lies within ±60° of the arrow; the smallest angle wins, ties go
 *    to the closer one.
 * 2. Otherwise (coastline, a narrow neighbour that sits diagonally) take any
 *    county within ±45°, scored by distance stretched by angle, so a county
 *    straight ahead beats a slightly closer one off to the side.
 * 3. Otherwise there is nothing that way: return undefined and let the UI say so.
 */
export function move(
  ctx: NavContext,
  fromId: string,
  dir: Direction,
): string | undefined {
  const from = ctx.points.get(fromId);
  if (!from) throw new Error(`unknown county ${fromId}`);

  let best: { id: string; angle: number; distance: number } | undefined;
  for (const id of ctx.neighbors.get(fromId) ?? []) {
    const to = ctx.points.get(id);
    if (!to) continue;
    const { angle, distance } = angleAndDistance(from, to, dir);
    if (angle > NEIGHBOR_CONE_DEG) continue;
    if (
      !best ||
      angle < best.angle ||
      (angle === best.angle && distance < best.distance)
    ) {
      best = { id, angle, distance };
    }
  }
  if (best) return best.id;

  let fallback: { id: string; score: number } | undefined;
  for (const [id, to] of ctx.points) {
    if (id === fromId) continue;
    const { angle, distance } = angleAndDistance(from, to, dir);
    if (angle > FALLBACK_CONE_DEG) continue;
    const score = distance * (1 + angle / FALLBACK_CONE_DEG);
    if (!fallback || score < fallback.score) fallback = { id, score };
  }
  return fallback?.id;
}

/**
 * Type-ahead: the next name (after the current one, wrapping) that starts
 * with `letter`. `names` must be in display order.
 */
export function nextByLetter(
  items: { id: string; name: string }[],
  currentId: string | undefined,
  letter: string,
): string | undefined {
  const l = letter.toLocaleLowerCase("en");
  const start = items.findIndex((c) => c.id === currentId);
  for (let step = 1; step <= items.length; step++) {
    const item = items[(start + step + items.length) % items.length];
    if (item.name.toLocaleLowerCase("en").startsWith(l)) return item.id;
  }
  return undefined;
}
