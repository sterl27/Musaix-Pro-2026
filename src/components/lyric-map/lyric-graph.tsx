'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { LyricEdge } from '@/lib/lyric-map/analyze';
import type { LaidOutNode } from '@/lib/lyric-map/layout';

type GraphNode = LaidOutNode & { word: string; color: string; grouped: boolean };

export function LyricGraph({
  nodes,
  edges,
  selected,
  onSelect,
  onUnavailable,
}: {
  nodes: GraphNode[];
  edges: LyricEdge[];
  selected: string | null;
  onSelect: (word: string) => void;
  onUnavailable: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelect);
  const onUnavailableRef = useRef(onUnavailable);
  const selectedRef = useRef(selected);

  useEffect(() => {
    onSelectRef.current = onSelect;
    onUnavailableRef.current = onUnavailable;
    selectedRef.current = selected;
  }, [onSelect, onUnavailable, selected]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: false });
    } catch {
      onUnavailableRef.current();
      return;
    }
    const gl = renderer.getContext();
    if (!gl) {
      renderer.dispose();
      onUnavailableRef.current();
      return;
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    const extent = Math.max(2.4, ...nodes.map((node) => Math.hypot(node.x, node.y, node.z) + node.r));
    const fit = (extent / Math.tan((camera.fov * Math.PI) / 360)) * 1.34;
    camera.position.set(0, extent * 0.18, fit);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.className = 'h-full w-full';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Rhyme map. Choose a word from the list to inspect its bars.');
    host.appendChild(canvas);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !reduced;
    controls.autoRotate = !reduced;
    controls.autoRotateSpeed = 0.35;
    controls.minDistance = extent * 0.7;
    controls.maxDistance = fit * 1.8;
    controls.target.set(0, 0, 0);

    const disposables: { dispose(): void }[] = [];
    const meshById = new Map<string, THREE.Object3D>();
    const labels: THREE.Sprite[] = [];
    const positions = new Float32Array(Math.max(1, edges.length) * 6);
    let cursor = 0;
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const edge of edges) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      positions[cursor++] = a.x;
      positions[cursor++] = a.y;
      positions[cursor++] = a.z;
      positions[cursor++] = b.x;
      positions[cursor++] = b.y;
      positions[cursor++] = b.z;
    }
    if (cursor > 0) {
      const lineGeometry = new THREE.BufferGeometry();
      lineGeometry.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, cursor), 3));
      const lineMaterial = new THREE.LineBasicMaterial({ color: 0xffc48a, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending });
      const lines = new THREE.LineSegments(lineGeometry, lineMaterial);
      scene.add(lines);
      disposables.push(lineGeometry, lineMaterial);
    }

    const sphere = new THREE.SphereGeometry(1, 24, 16);
    disposables.push(sphere);
    for (const node of nodes) {
      const color = new THREE.Color(node.color);
      const material = new THREE.MeshBasicMaterial({ color });
      const mesh = new THREE.Mesh(sphere, material);
      mesh.scale.setScalar(node.r * (node.grouped ? 1.15 : 0.88));
      mesh.position.set(node.x, node.y, node.z);
      mesh.userData.id = node.id;
      scene.add(mesh);
      meshById.set(node.id, mesh);
      disposables.push(material);

      const glowMaterial = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
      const glow = new THREE.Mesh(sphere, glowMaterial);
      glow.scale.setScalar(node.r * (node.grouped ? 1.7 : 1.15));
      glow.position.copy(mesh.position);
      scene.add(glow);
      disposables.push(glowMaterial);

      const texture = labelTexture(node.word);
      const spriteMaterial = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
      const sprite = new THREE.Sprite(spriteMaterial);
      const labelWidth = Math.max(2.1, extent * 0.36);
      const labelHeight = Math.max(0.52, extent * 0.09);
      sprite.position.set(node.x, node.y + mesh.scale.x + labelHeight * 0.62, node.z);
      sprite.scale.set(labelWidth, labelHeight, 1);
      sprite.userData.word = node.word;
      sprite.userData.grouped = node.grouped;
      sprite.visible = node.grouped;
      scene.add(sprite);
      labels.push(sprite);
      disposables.push(texture, spriteMaterial);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onDown = (event: PointerEvent) => {
      downX = event.clientX;
      downY = event.clientY;
    };
    const onUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects([...meshById.values()], false)[0];
      const id = hit?.object.userData.id as string | undefined;
      if (id) onSelectRef.current(id);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);

    const resize = () => {
      const width = host.clientWidth || 1;
      const height = host.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    let frame = 0;
    let lastFocus: string | null = null;
    let fly: { from: THREE.Vector3; to: THREE.Vector3; lookFrom: THREE.Vector3; lookTo: THREE.Vector3; t: number } | null = null;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const focus = selectedRef.current;
      for (const label of labels) label.visible = Boolean(label.userData.grouped) || label.userData.word === focus;
      if (focus && focus !== lastFocus) {
        lastFocus = focus;
        const mesh = meshById.get(focus);
        if (mesh) {
          const lookTo = mesh.position.clone();
          const distance = Math.max(9.5, mesh.scale.x * 11);
          const to = lookTo.clone().add(new THREE.Vector3(0, mesh.scale.y * 0.2, distance));
          fly = { from: camera.position.clone(), to, lookFrom: controls.target.clone(), lookTo, t: reduced ? 1 : 0 };
          controls.autoRotate = false;
        }
      }
      if (fly) {
        fly.t = Math.min(1, fly.t + (reduced ? 1 : 0.045));
        const k = 1 - (1 - fly.t) ** 3;
        camera.position.lerpVectors(fly.from, fly.to, k);
        controls.target.lerpVectors(fly.lookFrom, fly.lookTo, k);
        if (fly.t >= 1) fly = null;
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      controls.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    };
  }, [nodes, edges]);

  return <div ref={hostRef} className="h-full w-full" />;
}

function labelTexture(word: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = '700 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(7, 7, 10, 0.92)';
  ctx.strokeText(word.slice(0, 18), 256, 64);
  ctx.fillStyle = '#f8f4ee';
  ctx.fillText(word.slice(0, 18), 256, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}
