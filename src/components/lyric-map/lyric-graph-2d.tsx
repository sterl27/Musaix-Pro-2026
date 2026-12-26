'use client';

import { useEffect, useRef } from 'react';
import type { LyricEdge } from '@/lib/lyric-map/analyze';
import type { LaidOutNode } from '@/lib/lyric-map/layout';

type GraphNode = LaidOutNode & { word: string; color: string; grouped?: boolean };

export function LyricGraph2D({
  nodes,
  edges,
  selected,
  onSelect,
  reason,
}: {
  nodes: GraphNode[];
  edges: LyricEdge[];
  selected: string | null;
  onSelect: (word: string) => void;
  reason: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let frame = 0;
    const draw = () => {
      const width = canvas.clientWidth || 1;
      const height = canvas.clientHeight || 1;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const bounds = boundsOf(nodes);
      const project = (x: number, y: number) => ({
        x: ((x - bounds.minX) / bounds.span) * (width - 48) + 24,
        y: ((bounds.maxY - y) / bounds.span) * (height - 48) + 24,
      });
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255, 178, 111, 0.55)';
      const byId = new Map(nodes.map((node) => [node.id, node]));
      for (const edge of edges) {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) continue;
        const p = project(a.x, a.y);
        const q = project(b.x, b.y);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      for (const node of nodes) {
        const p = project(node.x, node.y);
        const radius = (node.grouped ? 11 : 7) + node.r * 14;
        ctx.beginPath();
        ctx.fillStyle = node.color;
        ctx.shadowColor = node.color;
        ctx.shadowBlur = node.id === selected ? 16 : node.grouped ? 8 : 0;
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        if (node.grouped || node.id === selected) {
          ctx.fillStyle = '#f8f4ee';
          ctx.font = '600 13px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(node.word, p.x, p.y - radius - 5);
        }
      }
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [edges, nodes, selected]);

  return (
    <div className="flex h-full flex-col">
      <p className="px-3 pt-3 text-xs text-muted-foreground">{reason}</p>
      <canvas
        ref={canvasRef}
        className="min-h-0 w-full flex-1"
        role="img"
        aria-label="Flat rhyme map. Choose a word from the list to inspect its bars."
        onClick={(event) => {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const rect = canvas.getBoundingClientRect();
          const bounds = boundsOf(nodes);
          const x = ((event.clientX - rect.left - 24) / Math.max(1, rect.width - 48)) * bounds.span + bounds.minX;
          const y = bounds.maxY - ((event.clientY - rect.top - 24) / Math.max(1, rect.height - 48)) * bounds.span;
          let best: { id: string; dist: number } | null = null;
          for (const node of nodes) {
            const dist = Math.hypot(node.x - x, node.y - y);
            if (!best || dist < best.dist) best = { id: node.id, dist };
          }
          if (best && best.dist < 1.4) onSelect(best.id);
        }}
      />
    </div>
  );
}

function boundsOf(nodes: GraphNode[]) {
  if (!nodes.length) return { minX: -1, maxY: 1, span: 2 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x);
    maxX = Math.max(maxX, node.x);
    minY = Math.min(minY, node.y);
    maxY = Math.max(maxY, node.y);
  }
  const span = Math.max(1, maxX - minX, maxY - minY);
  return { minX, maxY, span };
}
