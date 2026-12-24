import type { makeNetwork } from "./engine";

type Network = ReturnType<typeof makeNetwork>;
type Leg = NonNullable<ReturnType<Network["route"]>>;
export type Stop = { id: number; name: string };
export const MAX_STOPS = 4;

// A and B are fixed. Direction matters on one-way streets.
export function createPlanner(net: Network, peak: boolean, shortest: boolean) {
  const legs = new Map<string, Leg | null>();
  function leg(a: number, b: number, avoid?: Set<number>) {
    const key = a + ":" + b;
    if (!avoid && legs.has(key)) return legs.get(key) ?? null;
    const result = net.route(
      a,
      b,
      peak,
      avoid,
      undefined,
      false,
      undefined,
      shortest,
    );
    if (!avoid) {
      if (legs.size >= 64) legs.delete(legs.keys().next().value!);
      legs.set(key, result);
    }
    return result;
  }
  function trip(stops: Stop[], avoid?: Set<number>) {
    if (stops.length < 2) return null;
    const parts: Leg[] = [];
    for (let i = 1; i < stops.length; i++) {
      const part = leg(stops[i - 1].id, stops[i].id, avoid);
      if (!part) return null;
      parts.push(part);
    }
    return {
      parts,
      d: parts
        .map((p, i) =>
          i
            ? p.d.slice(p.d.indexOf("L") < 0 ? p.d.length : p.d.indexOf("L"))
            : p.d,
        )
        .join(""),
      segments: parts.flatMap((p) => p.segments),
      metres: parts.reduce((sum, p) => sum + p.metres, 0),
      minutes: parts.reduce((sum, p) => sum + p.minutes, 0),
      steps: parts.flatMap((p) => p.steps),
    };
  }
  function optimize(start: Stop, via: Stop[], end: Stop) {
    if (via.length > MAX_STOPS) throw new RangeError("Too many stops");
    let best: Stop[] | null = null,
      minimum = Infinity;
    function visit(
      current: Stop,
      chosen: Stop[],
      remaining: Stop[],
      total: number,
    ) {
      if (total >= minimum) return;
      if (!remaining.length) {
        const final = leg(current.id, end.id);
        if (!final) return;
        const cost = total + (shortest ? final.metres : final.minutes);
        if (cost < minimum) {
          minimum = cost;
          best = chosen;
        }
        return;
      }
      for (const [i, next] of remaining.entries()) {
        const step = leg(current.id, next.id);
        if (step)
          visit(
            next,
            [...chosen, next],
            remaining.filter((_, j) => i !== j),
            total + (shortest ? step.metres : step.minutes),
          );
      }
    }
    visit(start, [], via, 0);
    return best as Stop[] | null;
  }
  return { trip, optimize };
}
