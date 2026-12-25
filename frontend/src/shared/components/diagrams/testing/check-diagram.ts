import { ClassDiagram, PlacedBox, Point, layoutClassDiagram } from '../class-layout';

/** Unit tests for one class diagram: it must be readable, not only valid. */
export function describeClassDiagram(name: string, diagram: ClassDiagram): void {
  it(`${name}: no box covers another box, no line runs through a box`, () => {
    const { boxes, relations, width, height } = layoutClassDiagram(diagram);
    for (const a of boxes) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.w <= width && a.y + a.h <= height).toBe(true);
      for (const b of boxes) if (a !== b && overlap(a, b)) throw new Error(`${a.id} covers ${b.id}`);
    }
    for (const r of relations) {
      for (let i = 1; i < r.points.length; i++) {
        const hit = boxes.find(b => crosses(r.points[i - 1], r.points[i], b));
        if (hit) throw new Error(`The line ${r.from} → ${r.to} runs through ${hit.id}`);
      }
    }
  });
}

const overlap = (a: PlacedBox, b: PlacedBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Lines are always horizontal or vertical. Touching the border is fine. */
function crosses(p: Point, q: Point, b: PlacedBox): boolean {
  const [x1, x2] = [Math.min(p.x, q.x), Math.max(p.x, q.x)];
  const [y1, y2] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
  return x2 > b.x + 1 && x1 < b.x + b.w - 1 && y2 > b.y + 1 && y1 < b.y + b.h - 1;
}
