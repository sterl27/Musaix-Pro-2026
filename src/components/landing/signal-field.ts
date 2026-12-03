/**
 * The front door's moving signal: a handful of waveforms that breathe on a slow
 * kick, lean toward the pointer, and surge when the visitor goes in.
 *
 * Pure canvas, no audio is captured or played. One requestAnimationFrame loop,
 * paused while the tab is hidden; a single static frame when motion is reduced.
 */

export type SignalField = {
  /** 0 at rest, about 1 while the Enter action is hovered or focused. */
  setCharge(value: number): void;
  /** Throws the waves up for the exit transition. */
  surge(): void;
  /** Pointer position in CSS pixels, or null when it leaves. */
  setPointer(x: number | null, y: number | null): void;
  destroy(): void;
};

type Strand = {
  hue: string;
  glow: string;
  offset: number;
  speed: number;
  freq: number;
  weight: number;
};

const BPM = 92;

const STRANDS: readonly Strand[] = [
  { hue: 'rgba(255,178,111,0.95)', glow: 'rgba(255,178,111,0.16)', offset: 0, speed: 0.9, freq: 1.7, weight: 1 },
  { hue: 'rgba(238,43,91,0.9)', glow: 'rgba(238,43,91,0.14)', offset: 1.9, speed: -0.7, freq: 2.3, weight: 0.82 },
  { hue: 'rgba(167,139,250,0.75)', glow: 'rgba(139,92,246,0.12)', offset: 3.4, speed: 0.55, freq: 3.1, weight: 0.62 },
  { hue: 'rgba(255,214,170,0.55)', glow: 'rgba(255,178,111,0.08)', offset: 4.8, speed: -1.15, freq: 4.2, weight: 0.42 },
  { hue: 'rgba(103,232,249,0.4)', glow: 'rgba(103,232,249,0.06)', offset: 6.1, speed: 1.35, freq: 5.6, weight: 0.3 },
];

type Mote = { x: number; y: number; r: number; v: number; a: number };

export function createSignalField(canvas: HTMLCanvasElement, options: { reducedMotion: boolean }): SignalField | null {
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return null;
  const g = ctx;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let strands: readonly Strand[] = STRANDS;
  let motes: Mote[] = [];

  let charge = 0;
  let chargeTarget = 0;
  let surge = 0;
  let pointerX: number | null = null;
  let pointerEase = 0.5;
  let frame = 0;
  let running = false;
  const start = performance.now();

  function seedMotes() {
    const count = width < 640 ? 26 : 54;
    motes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.3 + 0.3,
      v: Math.random() * 0.18 + 0.04,
      a: Math.random() * 0.45 + 0.1,
    }));
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    strands = width < 640 ? STRANDS.slice(0, 3) : STRANDS;
    seedMotes();
    if (!running) draw(options.reducedMotion ? 1.2 : (performance.now() - start) / 1000);
  }

  /** A kick-shaped envelope: fast attack, exponential tail, once per beat. */
  function kick(t: number) {
    const beat = (t * BPM) / 60;
    const phase = beat - Math.floor(beat);
    const accent = Math.floor(beat) % 4 === 0 ? 1 : 0.6;
    return Math.exp(-phase * 5.5) * accent;
  }

  function draw(t: number) {
    g.clearRect(0, 0, width, height);

    const mid = height * 0.5;
    const span = Math.min(height * 0.2, width * 0.22, 190);
    const pulse = options.reducedMotion ? 0.35 : kick(t);
    const energy = 0.55 + pulse * 0.35 + charge * 0.55 + surge * 2.4;
    const step = width < 640 ? 5 : 6;
    const px = pointerX === null ? null : pointerX / width;
    pointerEase += ((px ?? 0.5) - pointerEase) * 0.06;
    const lean = pointerX === null ? 0 : 0.55;

    // Dust drifting upward through the room.
    for (const m of motes) {
      if (!options.reducedMotion) {
        m.y -= m.v * (1 + charge + surge * 6);
        if (m.y < -4) {
          m.y = height + 4;
          m.x = Math.random() * width;
        }
      }
      g.fillStyle = `rgba(255,214,170,${m.a * (0.6 + pulse * 0.4)})`;
      g.beginPath();
      g.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      g.fill();
    }

    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'round';
    g.lineJoin = 'round';

    for (const s of strands) {
      g.beginPath();
      for (let x = -step; x <= width + step; x += step) {
        const u = x / width;
        // Window: quiet at the edges, loud in the middle, pulled toward the pointer.
        const centre = 0.5 + (pointerEase - 0.5) * lean;
        const d = (u - centre) / 0.34;
        const env = Math.exp(-d * d) * 0.85 + 0.15 * Math.sin(Math.PI * Math.min(Math.max(u, 0), 1));
        const wave =
          Math.sin(u * Math.PI * 2 * s.freq + t * s.speed * 2.1 + s.offset) * 0.62 +
          Math.sin(u * Math.PI * 2 * s.freq * 2.03 - t * s.speed * 1.4 + s.offset * 1.7) * 0.26 +
          Math.sin(u * Math.PI * 2 * s.freq * 4.1 + t * 3.3 + s.offset) * 0.12 * (pulse + charge);
        const y = mid + wave * env * span * energy * s.weight;
        if (x === -step) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokeStyle = s.glow;
      g.lineWidth = 9 * s.weight + charge * 4;
      g.stroke();
      g.strokeStyle = s.hue;
      g.lineWidth = 1.4 * s.weight + 0.4;
      g.stroke();
    }

    // A thin horizon so the signal has a floor to stand on.
    const horizon = g.createLinearGradient(0, 0, width, 0);
    horizon.addColorStop(0, 'rgba(255,178,111,0)');
    horizon.addColorStop(0.5, `rgba(255,178,111,${0.18 + pulse * 0.2})`);
    horizon.addColorStop(1, 'rgba(255,178,111,0)');
    g.fillStyle = horizon;
    g.fillRect(0, mid - 0.5, width, 1);

    g.globalCompositeOperation = 'source-over';
  }

  function loop(now: number) {
    if (!running) return;
    charge += (chargeTarget - charge) * 0.08;
    surge *= 0.965;
    draw((now - start) / 1000);
    frame = requestAnimationFrame(loop);
  }

  function play() {
    if (running || options.reducedMotion) return;
    running = true;
    frame = requestAnimationFrame(loop);
  }

  function pause() {
    running = false;
    cancelAnimationFrame(frame);
  }

  function onVisibility() {
    if (document.hidden) pause();
    else play();
  }

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  observer?.observe(canvas);
  resize();
  document.addEventListener('visibilitychange', onVisibility);
  if (!document.hidden) play();

  return {
    setCharge(value) {
      chargeTarget = value;
      if (options.reducedMotion) {
        charge = value;
        draw(1.2);
      }
    },
    surge() {
      surge = 1;
    },
    setPointer(x) {
      pointerX = x;
    },
    destroy() {
      pause();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
