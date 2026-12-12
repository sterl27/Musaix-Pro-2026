import * as THREE from 'three';

export type TextureKit = ReturnType<typeof createTextureKit>;

/** Procedural canvas textures, so rooms ship no image files. */
export function createTextureKit(track: <T extends { dispose(): void }>(resource: T) => T) {
  function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) draw(ctx);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (repeat) tex.repeat.set(repeat[0], repeat[1]);
    return track(tex);
  }

  function wood(c1: string, c2: string) {
    return canvasTexture(512, 512, (ctx) => {
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 512, 512);
      ctx.fillStyle = c2;
      for (let i = 0; i < 512; i += 4) {
        ctx.globalAlpha = 0.15 + Math.random() * 0.2;
        ctx.fillRect(0, i, 512, 2 + Math.random() * 3);
      }
      ctx.globalAlpha = 1;
    });
  }

  function concrete() {
    return canvasTexture(
      512,
      512,
      (ctx) => {
        ctx.fillStyle = '#1c1f24';
        ctx.fillRect(0, 0, 512, 512);
        ctx.strokeStyle = '#2b3038';
        ctx.lineWidth = 2;
        for (let x = 0; x < 512; x += 128) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 512);
          ctx.stroke();
        }
        for (let y = 0; y < 512; y += 128) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(512, y);
          ctx.stroke();
        }
      },
      [4, 4],
    );
  }

  function mixingConsole() {
    return canvasTexture(512, 256, (ctx) => {
      ctx.fillStyle = '#181b20';
      ctx.fillRect(0, 0, 512, 256);
      for (let i = 24; i < 488; i += 28) {
        ctx.fillStyle = '#0f1115';
        ctx.fillRect(i, 40, 14, 180);
        ctx.fillStyle = '#374151';
        ctx.fillRect(i + 6, 45, 2, 170);
        ctx.fillStyle = i % 56 === 0 ? '#ef4444' : i % 84 === 0 ? '#3b82f6' : '#9ca3af';
        ctx.fillRect(i + 2, 100 + (i % 60), 10, 16);
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(i + 7, 20, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  return { canvasTexture, wood, concrete, mixingConsole };
}
