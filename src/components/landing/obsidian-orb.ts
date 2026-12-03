/**
 * Front door B: a real-time 3D object, rendered by one fragment shader.
 *
 * A raymarched sphere of liquid obsidian whose surface ripples on a 92 BPM
 * kick, turns toward the pointer, swells when Enter is hovered, and erupts on
 * the way in. No 3D library: WebGL 1, one full-screen triangle, rendered below
 * device resolution and paused while the tab is hidden. A still frame when
 * motion is reduced; null when WebGL is missing, so the page can fall back.
 */

export type ObsidianOrb = {
  setCharge(value: number): void;
  surge(): void;
  /** Pointer in -1..1 across the canvas, or null when it leaves. */
  setPointer(x: number | null, y: number | null): void;
  destroy(): void;
};

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uTime;
uniform float uPulse;
uniform float uCharge;
uniform float uSurge;
uniform vec2 uLook;

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

float field(vec3 p) {
  float t = uTime * 0.55;
  float n = sin(p.x * 2.7 + t) * sin(p.y * 3.1 + t * 1.3) * sin(p.z * 2.9 - t * 0.8);
  n += 0.55 * sin(p.x * 5.3 - t * 1.6) * sin(p.y * 4.7 + t * 0.9) * sin(p.z * 5.9 + t * 1.2);
  n += 0.22 * sin(p.x * 11.0 + t * 2.4) * sin(p.y * 9.0 - t * 2.0) * sin(p.z * 10.0);
  return n;
}

float map(vec3 p) {
  p.xz *= rot(uLook.x * 0.9 + uTime * 0.12);
  p.yz *= rot(-uLook.y * 0.6);
  float r = 1.0 + 0.05 * uPulse + 0.05 * uCharge + 0.35 * uSurge;
  float amp = 0.1 + 0.08 * uPulse + 0.08 * uCharge + 0.5 * uSurge;
  return (length(p) - r) * 0.7 + field(p) * amp * 0.7;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.002, 0.0);
  return normalize(vec3(
    map(p + e.xyy) - map(p - e.xyy),
    map(p + e.yxy) - map(p - e.yxy),
    map(p + e.yyx) - map(p - e.yyx)
  ));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  // Sit the object a touch above centre so the copy has room beneath it.
  uv.y -= 0.06;
  vec3 ro = vec3(0.0, 0.0, 3.6);
  vec3 rd = normalize(vec3(uv, -1.55));

  float t = 0.0;
  float closest = 10.0;
  bool hit = false;
  for (int i = 0; i < 72; i++) {
    vec3 p = ro + rd * t;
    float d = map(p);
    closest = min(closest, d);
    if (d < 0.0015) { hit = true; break; }
    t += d;
    if (t > 7.0) break;
  }

  vec3 amber = vec3(1.0, 0.698, 0.435);
  vec3 red = vec3(0.933, 0.169, 0.357);
  vec3 violet = vec3(0.545, 0.361, 0.965);

  vec4 outc = vec4(0.0);
  if (hit) {
    vec3 p = ro + rd * t;
    vec3 n = normalAt(p);
    vec3 v = -rd;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
    vec3 l1 = normalize(vec3(0.6, 0.8, 0.5));
    vec3 l2 = normalize(vec3(-0.7, -0.4, 0.4));
    float spec1 = pow(max(dot(reflect(-l1, n), v), 0.0), 48.0);
    float spec2 = pow(max(dot(reflect(-l2, n), v), 0.0), 24.0);
    float diff = max(dot(n, l1), 0.0);
    vec3 rim = mix(red, amber, smoothstep(-0.4, 0.8, n.y));
    rim = mix(rim, violet, smoothstep(0.3, 1.0, -n.x) * 0.45);
    vec3 col = vec3(0.025, 0.02, 0.03) + diff * vec3(0.05, 0.035, 0.04);
    col += rim * fres * (1.15 + 0.6 * uPulse + 0.8 * uCharge + 1.5 * uSurge);
    col += spec1 * vec3(1.0, 0.92, 0.85) * 0.9 + spec2 * red * 0.5;
    outc = vec4(col, 1.0);
  }
  // A soft halo hugging the silhouette.
  float halo = exp(-max(closest, 0.0) * 9.0) * (0.35 + 0.35 * uPulse + 0.4 * uCharge + uSurge);
  vec3 haloCol = mix(red, amber, 0.5 + 0.5 * uv.y) * halo;
  float a = max(outc.a, clamp(halo, 0.0, 1.0));
  vec3 col = outc.rgb * outc.a + haloCol * (1.0 - outc.a);
  gl_FragColor = vec4(col, a);
}
`;

const BPM = 92;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createObsidianOrb(canvas: HTMLCanvasElement, options: { reducedMotion: boolean }): ObsidianOrb | null {
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const g = gl;

  const vs = compile(g, g.VERTEX_SHADER, VERT);
  const fs = compile(g, g.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const program = g.createProgram();
  if (!program) return null;
  g.attachShader(program, vs);
  g.attachShader(program, fs);
  g.linkProgram(program);
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return null;
  g.useProgram(program);

  const buffer = g.createBuffer();
  g.bindBuffer(g.ARRAY_BUFFER, buffer);
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  const aPos = g.getAttribLocation(program, 'aPos');
  g.enableVertexAttribArray(aPos);
  g.vertexAttribPointer(aPos, 2, g.FLOAT, false, 0, 0);

  const uRes = g.getUniformLocation(program, 'uRes');
  const uTime = g.getUniformLocation(program, 'uTime');
  const uPulse = g.getUniformLocation(program, 'uPulse');
  const uCharge = g.getUniformLocation(program, 'uCharge');
  const uSurge = g.getUniformLocation(program, 'uSurge');
  const uLook = g.getUniformLocation(program, 'uLook');

  let charge = 0;
  let chargeTarget = 0;
  let surge = 0;
  let lookX = 0;
  let lookY = 0;
  let lookTargetX = 0;
  let lookTargetY = 0;
  let running = false;
  let frame = 0;
  const start = performance.now();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    // Raymarching is per pixel; phones get fewer pixels, desktops a little under native.
    const scale = rect.width < 700 ? 0.6 : Math.min(window.devicePixelRatio || 1, 1.25) * 0.8;
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    g.viewport(0, 0, canvas.width, canvas.height);
    if (!running) draw(options.reducedMotion ? 1.4 : (performance.now() - start) / 1000);
  }

  function kick(t: number) {
    const beat = (t * BPM) / 60;
    const phase = beat - Math.floor(beat);
    const accent = Math.floor(beat) % 4 === 0 ? 1 : 0.6;
    return Math.exp(-phase * 5) * accent;
  }

  function draw(t: number) {
    g.uniform2f(uRes, canvas.width, canvas.height);
    g.uniform1f(uTime, t);
    g.uniform1f(uPulse, options.reducedMotion ? 0.3 : kick(t));
    g.uniform1f(uCharge, charge);
    g.uniform1f(uSurge, surge);
    g.uniform2f(uLook, lookX, lookY);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
    g.drawArrays(g.TRIANGLES, 0, 3);
  }

  function loop(now: number) {
    if (!running) return;
    charge += (chargeTarget - charge) * 0.07;
    lookX += (lookTargetX - lookX) * 0.05;
    lookY += (lookTargetY - lookY) * 0.05;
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
        draw(1.4);
      }
    },
    surge() {
      // Ramp up over the exit; the route changes before it settles.
      const t0 = performance.now();
      const ramp = () => {
        surge = Math.min(1, (performance.now() - t0) / 600);
        if (surge < 1 && running) requestAnimationFrame(ramp);
      };
      ramp();
    },
    setPointer(x, y) {
      lookTargetX = x ?? 0;
      lookTargetY = y ?? 0;
    },
    destroy() {
      pause();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      g.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
