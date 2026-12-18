/**
 * Turns a class diagram written as plain data into positions and lines.
 * No drawing here, so a unit test can check every diagram on the site
 * (no boxes on top of each other, no line running through a box).
 *
 * Boxes are given in rows, top to bottom. Each row is centred by itself.
 */

/**
 * extends     solid line, hollow triangle   "is a"
 * implements  dashed line, hollow triangle  "keeps the promise of"
 * owns        filled diamond                "is made of" (part dies with the whole)
 * has         hollow diamond                "holds on to" (part lives on its own)
 * uses        dashed arrow                  "needs for a moment"
 */
export type RelationKind = 'extends' | 'implements' | 'owns' | 'has' | 'uses';

export interface ClassBox {
  id: string;
  /** Defaults to the id. */
  name?: string;
  kind?: 'class' | 'interface' | 'abstract' | 'enum' | 'outside';
  fields?: string[];
  methods?: string[];
  /** One or two plain sentences, shown when the box is selected. */
  note?: string;
}

export interface Relation {
  from: string;
  to: string;
  kind: RelationKind;
  label?: string;
}

export interface ClassDiagram {
  rows: ClassBox[][];
  relations: Relation[];
}

export interface Point { x: number; y: number }
export interface PlacedBox extends ClassBox { x: number; y: number; w: number; h: number; row: number }
export interface PlacedRelation extends Relation { points: Point[]; labelAt: Point | null; labelAnchor: 'start' | 'middle' }
export interface ClassLayout { width: number; height: number; boxes: PlacedBox[]; relations: PlacedRelation[] }

export const LINE_HEIGHT = 17;
export const HEADER_HEIGHT = 30;
export const STEREOTYPE_HEIGHT = 13;
const CHAR = 7.3;
const MARGIN = 14;
const CLEAR = 12; // space kept between a passing line and a box
const LANE = 13;

export const headerHeight = (b: ClassBox) => HEADER_HEIGHT + (b.kind && b.kind !== 'class' ? STEREOTYPE_HEIGHT : 0);
const listHeight = (items?: string[]) => (items?.length ? items.length * LINE_HEIGHT + 12 : 0);
const mid = (b: PlacedBox) => b.x + b.w / 2;

interface Route { relation: Relation; xs: number[]; firstRow: number; lastRow: number; fromIsUpper: boolean; lanes: number[]; group: string }
interface Port { x: number; box: PlacedBox; routes: Route[]; end: 'upper' | 'lower' }

export function layoutClassDiagram(diagram: ClassDiagram): ClassLayout {
  const boxes = placeInRows(diagram);
  const byId = new Map(boxes.map(b => [b.id, b]));
  const find = (id: string): PlacedBox => {
    const box = byId.get(id);
    if (!box) throw new Error(`Class diagram: no box with id "${id}"`);
    return box;
  };

  const sideways: Relation[] = [];
  const routes: Route[] = [];
  for (const relation of diagram.relations) {
    const a = find(relation.from);
    const b = find(relation.to);
    if (areNeighbours(a, b, boxes)) { sideways.push(relation); continue; }
    const fromIsUpper = a.row <= b.row;
    const inherits = relation.kind === 'extends' || relation.kind === 'implements';
    routes.push({
      relation, fromIsUpper, xs: [], lanes: [],
      firstRow: Math.min(a.row, b.row),
      // Same row but not next to each other: go through the space below that row.
      lastRow: Math.max(a.row, b.row),
      // All children of one parent share a single line into it.
      group: inherits ? `${relation.to}:inherit` : `${relation.from}>${relation.to}:${relation.kind}`,
    });
  }

  choosePorts(routes, find);
  avoidMiddleRows(routes, boxes);
  const laneCount = chooseLanes(routes, diagram.rows.length);

  // Heights are known only now: a gap with more lines needs more space.
  const rowTop: number[] = [];
  const gapTop: number[] = [];
  let y = MARGIN;
  for (let row = 0; row < diagram.rows.length; row++) {
    rowTop.push(y);
    y += Math.max(...boxes.filter(b => b.row === row).map(b => b.h));
    gapTop.push(y);
    const isLast = row === diagram.rows.length - 1;
    const lanes = laneCount[row];
    y += isLast ? (lanes ? 20 + lanes * LANE : 0) : 46 + lanes * LANE;
  }
  for (const b of boxes) b.y = rowTop[b.row];

  const placed = [
    ...routes.map(r => drawRoute(r, find, gapTop)),
    ...drawSideways(sideways, find),
  ];

  // Lines may go around the outside, so shift everything back into view.
  const xs = [...boxes.flatMap(b => [b.x, b.x + b.w]), ...placed.flatMap(r => r.points.map(p => p.x))];
  const shift = MARGIN - Math.min(...xs);
  for (const b of boxes) b.x += shift;
  for (const r of placed) {
    for (const p of r.points) p.x += shift;
    if (r.labelAt) r.labelAt.x += shift;
  }
  return { width: Math.max(...xs) + shift + MARGIN, height: y + MARGIN, boxes, relations: placed };
}

function placeInRows(diagram: ClassDiagram): PlacedBox[] {
  const rows = diagram.rows.map((row, rowIndex) => {
    let x = 0;
    return row.map((box, i) => {
      const longest = Math.max((box.name ?? box.id).length * 1.08, ...(box.fields ?? []).map(f => f.length), ...(box.methods ?? []).map(m => m.length));
      const w = Math.max(112, Math.round(longest * CHAR + 24));
      const h = headerHeight(box) + listHeight(box.fields) + listHeight(box.methods) || HEADER_HEIGHT;
      const placed: PlacedBox = { ...box, row: rowIndex, x, y: 0, w, h };
      const next = row[i + 1];
      const label = next && diagram.relations.find(r => (r.from === box.id && r.to === next.id) || (r.to === box.id && r.from === next.id))?.label;
      x += w + Math.max(54, (label?.length ?? 0) * 6.6 + 40);
      return placed;
    });
  });
  const widthOf = (row: PlacedBox[]) => row[row.length - 1].x + row[row.length - 1].w;
  const widest = Math.max(...rows.map(widthOf));
  for (const row of rows) {
    const shift = (widest - widthOf(row)) / 2;
    for (const b of row) b.x += shift;
  }
  return rows.flat();
}

function areNeighbours(a: PlacedBox, b: PlacedBox, boxes: PlacedBox[]): boolean {
  if (a.row !== b.row) return false;
  const [left, right] = a.x < b.x ? [a, b] : [b, a];
  return !boxes.some(o => o.row === a.row && o.x > left.x && o.x < right.x);
}

/** Spreads the line ends over the bottom (or top) edge of each box. */
function choosePorts(routes: Route[], find: (id: string) => PlacedBox): void {
  const ports = new Map<string, Port>();
  const ends = new Map<Route, { upper: Port; lower: Port }>();
  const portFor = (route: Route, box: PlacedBox, end: 'upper' | 'lower', side: string): Port => {
    const isParent = box.id === route.relation.to;
    const key = `${box.id}|${side}|${isParent || !route.group.endsWith(':inherit') ? route.group : route.relation.from + route.group}`;
    const port = ports.get(key) ?? { x: 0, box, routes: [], end };
    port.routes.push(route);
    ports.set(key, port);
    return port;
  };
  for (const route of routes) {
    const from = find(route.relation.from);
    const to = find(route.relation.to);
    const [upper, lower] = route.fromIsUpper ? [from, to] : [to, from];
    const sameRow = upper.row === lower.row;
    ends.set(route, { upper: portFor(route, upper, 'upper', 'bottom'), lower: portFor(route, lower, 'lower', sameRow ? 'bottom' : 'top') });
  }

  const bySide = new Map<string, Port[]>();
  for (const [key, port] of ports) {
    const side = key.split('|').slice(0, 2).join('|');
    bySide.set(side, [...(bySide.get(side) ?? []), port]);
  }
  const otherX = (port: Port) => port.routes.reduce((sum, r) => sum + mid(find(r.relation.from === port.box.id ? r.relation.to : r.relation.from)), 0) / port.routes.length;
  for (const side of bySide.values()) {
    side.sort((a, b) => otherX(a) - otherX(b));
    side.forEach((port, i) => { port.x = port.box.x + (port.box.w * (i + 1)) / (side.length + 1); });
  }

  const alone = (port: Port) => port.routes.length === 1 && [...bySide.values()].some(side => side.length === 1 && side[0] === port);
  const inside = (x: number, b: PlacedBox) => x > b.x + 14 && x < b.x + b.w - 14;
  for (const { upper, lower } of ends.values()) {
    // A straight line reads better than one with a small step in it.
    if (lower.box.row - upper.box.row === 1) {
      if (alone(lower) && inside(upper.x, lower.box)) lower.x = upper.x;
      else if (alone(upper) && inside(lower.x, upper.box)) upper.x = lower.x;
    }
  }
  for (const [route, { upper, lower }] of ends) route.xs = [upper.x, lower.x];
}

/** A line that skips rows goes through a free space between the boxes there. */
function avoidMiddleRows(routes: Route[], boxes: PlacedBox[]): void {
  const taken = new Map<number, number[]>();
  for (const route of routes) {
    const [start, end] = route.xs;
    const middle: number[] = [];
    for (let row = route.firstRow + 1; row < route.lastRow; row++) {
      const used = taken.get(row) ?? [];
      const blocked = [
        ...boxes.filter(b => b.row === row).map(b => [b.x - CLEAR, b.x + b.w + CLEAR]),
        ...used.map(x => [x - 9, x + 9]),
      ];
      const isFree = (x: number) => !blocked.some(([from, to]) => x > from && x < to);
      const wanted = middle[middle.length - 1] ?? start;
      const x = [end, wanted, ...blocked.flat()].filter(isFree)
        .sort((p, q) => Math.abs(p - end) + Math.abs(p - wanted) - Math.abs(q - end) - Math.abs(q - wanted))[0];
      middle.push(x);
      taken.set(row, [...used, x]);
    }
    route.xs = [start, ...middle, end];
  }
}

/** Two horizontal pieces in the same gap get different heights if they would overlap. */
function chooseLanes(routes: Route[], rowCount: number): number[] {
  return Array.from({ length: rowCount }, (_, gap) => {
    const pieces = new Map<string, { from: number; to: number; routes: [Route, number][] }>();
    for (const route of routes) {
      const index = route.firstRow === route.lastRow ? 0 : gap - route.firstRow;
      const passes = route.firstRow === route.lastRow ? gap === route.firstRow : gap >= route.firstRow && gap < route.lastRow;
      if (!passes) continue;
      const [a, b] = [route.xs[index], route.xs[index + 1]];
      const piece = pieces.get(route.group) ?? { from: Infinity, to: -Infinity, routes: [] };
      piece.from = Math.min(piece.from, a, b);
      piece.to = Math.max(piece.to, a, b);
      piece.routes.push([route, index]);
      pieces.set(route.group, piece);
    }
    const lanes: { from: number; to: number }[][] = [];
    for (const piece of [...pieces.values()].sort((a, b) => (a.to - a.from) - (b.to - b.from))) {
      let lane = lanes.findIndex(l => l.every(o => piece.to + 10 < o.from || piece.from - 10 > o.to));
      if (lane < 0) lane = lanes.push([]) - 1;
      lanes[lane].push(piece);
      for (const [route, index] of piece.routes) route.lanes[index] = lane;
    }
    return lanes.length;
  });
}

function drawRoute(route: Route, find: (id: string) => PlacedBox, gapTop: number[]): PlacedRelation {
  const from = find(route.relation.from);
  const to = find(route.relation.to);
  const [upper, lower] = route.fromIsUpper ? [from, to] : [to, from];
  const points: Point[] = [{ x: route.xs[0], y: upper.y + upper.h }];
  for (let i = 0; i < route.xs.length - 1; i++) {
    const y = gapTop[route.firstRow + i] + 22 + route.lanes[i] * LANE;
    points.push({ x: route.xs[i], y }, { x: route.xs[i + 1], y });
  }
  const sameRow = upper.row === lower.row;
  points.push({ x: route.xs[route.xs.length - 1], y: sameRow ? lower.y + lower.h : lower.y });

  const label = route.relation.label;
  const end = points[points.length - 1];
  const labelAt = label ? { x: end.x + 6, y: sameRow ? end.y + 14 : end.y - 8 } : null;
  if (!route.fromIsUpper) points.reverse();
  return { ...route.relation, points: withoutRepeats(points), labelAt, labelAnchor: 'start' };
}

function drawSideways(relations: Relation[], find: (id: string) => PlacedBox): PlacedRelation[] {
  const seen = new Map<string, number>();
  return relations.map(relation => {
    const a = find(relation.from);
    const b = find(relation.to);
    const pair = [a.id, b.id].sort().join('|');
    const nth = seen.get(pair) ?? 0;
    seen.set(pair, nth + 1);
    const y = a.y + Math.min(a.h, b.h) / 2 + nth * 20;
    const points = a.x < b.x ? [{ x: a.x + a.w, y }, { x: b.x, y }] : [{ x: a.x, y }, { x: b.x + b.w, y }];
    const labelAt = relation.label ? { x: (points[0].x + points[1].x) / 2, y: y - 6 } : null;
    return { ...relation, points, labelAt, labelAnchor: 'middle' as const };
  });
}

function withoutRepeats(points: Point[]): Point[] {
  return points.filter((p, i) => i === 0 || Math.abs(p.x - points[i - 1].x) > 0.5 || Math.abs(p.y - points[i - 1].y) > 0.5);
}
