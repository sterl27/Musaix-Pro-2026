import type { LyricEdge, LyricNode } from './analyze';

export type LaidOutNode = { id: string; x: number; y: number; z: number; r: number };

function hash(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Deterministic 3D force layout. The same words always land in the same places. */
export function layoutGraph(nodes: Pick<LyricNode, 'id' | 'count'>[], edges: LyricEdge[]): LaidOutNode[] {
  const placed = nodes.map((node) => {
    const h = hash(node.id);
    const theta = ((h % 10000) / 10000) * Math.PI * 2;
    const phi = (((h >>> 8) % 10000) / 10000) * Math.PI;
    const radius = 3 + ((h >>> 16) % 1000) / 1000 * 4;
    return {
      id: node.id,
      x: Math.cos(theta) * Math.sin(phi) * radius,
      y: Math.cos(phi) * radius * 0.7,
      z: Math.sin(theta) * Math.sin(phi) * radius,
      vx: 0,
      vy: 0,
      vz: 0,
      r: Math.min(1.35, 0.52 + Math.sqrt(node.count) * 0.28),
    };
  });
  const index = new Map(placed.map((node, i) => [node.id, i]));
  const links = edges.flatMap((edge) => {
    const a = index.get(edge.source);
    const b = index.get(edge.target);
    if (a === undefined || b === undefined || a === b) return [];
    return [{ a, b, w: edge.weight }];
  });

  for (let step = 0; step < 160; step += 1) {
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const left = placed[i]!;
        const right = placed[j]!;
        const dx = left.x - right.x;
        const dy = left.y - right.y;
        const dz = left.z - right.z;
        const dist = Math.hypot(dx, dy, dz) || 0.01;
        const force = 16 / (dist * dist);
        const ux = (dx / dist) * force;
        const uy = (dy / dist) * force;
        const uz = (dz / dist) * force;
        left.vx += ux;
        left.vy += uy;
        left.vz += uz;
        right.vx -= ux;
        right.vy -= uy;
        right.vz -= uz;
      }
    }
    for (const link of links) {
      const left = placed[link.a]!;
      const right = placed[link.b]!;
      const dx = right.x - left.x;
      const dy = right.y - left.y;
      const dz = right.z - left.z;
      const dist = Math.hypot(dx, dy, dz) || 0.01;
      const force = (dist - 3.1) * 0.045 * Math.min(3, link.w);
      const ux = (dx / dist) * force;
      const uy = (dy / dist) * force;
      const uz = (dz / dist) * force;
      left.vx += ux;
      left.vy += uy;
      left.vz += uz;
      right.vx -= ux;
      right.vy -= uy;
      right.vz -= uz;
    }
    for (const node of placed) {
      node.vx = (node.vx - node.x * 0.02) * 0.82;
      node.vy = (node.vy - node.y * 0.02) * 0.82;
      node.vz = (node.vz - node.z * 0.02) * 0.82;
      node.x += node.vx;
      node.y += node.vy;
      node.z += node.vz;
    }
  }

  for (let pass = 0; pass < 24; pass += 1) {
    for (let i = 0; i < placed.length; i += 1) {
      for (let j = i + 1; j < placed.length; j += 1) {
        const left = placed[i]!;
        const right = placed[j]!;
        const dx = left.x - right.x;
        const dy = left.y - right.y;
        const dz = left.z - right.z;
        const dist = Math.hypot(dx, dy, dz) || 0.01;
        const minDist = left.r + right.r + 0.55;
        if (dist >= minDist) continue;
        const push = (minDist - dist) * 0.5;
        const ux = (dx / dist) * push;
        const uy = (dy / dist) * push;
        const uz = (dz / dist) * push;
        left.x += ux;
        left.y += uy;
        left.z += uz;
        right.x -= ux;
        right.y -= uy;
        right.z -= uz;
      }
    }
  }

  const raw = placed.map(({ id, x, y, z, r }) => ({ id, x, y, z, r }));
  const extent = Math.max(1, ...raw.map((node) => Math.hypot(node.x, node.y, node.z) + node.r));
  const scale = 8.4 / extent;
  return raw.map((node) => ({ id: node.id, x: node.x * scale, y: node.y * scale, z: node.z * scale, r: node.r * scale }));
}
