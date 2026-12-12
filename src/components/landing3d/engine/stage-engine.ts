import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BASE_FOV, easeScroll, fitVerticalFov, pickPixelRatio } from './framing';
import { createTextureKit } from './textures';
import type { RoomDefinition, RoomInstance } from './types';

/**
 * The 3D front door's stage, ported from the CypherStudio engine by way of the
 * standalone Musaix Pro landing page. The stage owns the renderer, camera,
 * image-based lighting, scroll dolly, pointer parallax and frame loop. What is
 * on screen comes from a room (see rooms/), so new rooms plug in without
 * touching this file.
 */
export type StageOptions = { reducedMotion?: boolean };

type Mounted = { def: RoomDefinition; root: THREE.Group; instance: RoomInstance; disposables: { dispose(): void }[] };

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  });
}

export class StageEngine {
  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly softwareGl: boolean;
  private resizeObserver?: ResizeObserver;
  private frameId = 0;
  private resizeFrame = 0;
  private destroyed = false;
  private paused = false;
  private lastMs = 0;
  private time = 0;
  private room?: Mounted;

  private scroll = 0;
  private readonly pointer = new THREE.Vector2();
  private readonly pointerSmooth = new THREE.Vector2();
  private bass = 0;
  private overall = 0;
  private reducedMotion: boolean;

  private readonly startPos = new THREE.Vector3();
  private readonly startTarget = new THREE.Vector3();
  private readonly endPos = new THREE.Vector3();
  private readonly endTarget = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();

  constructor(container: HTMLElement, room: RoomDefinition, opts: StageOptions = {}) {
    this.container = container;
    this.reducedMotion = !!opts.reducedMotion;
    this.softwareGl = detectSoftwareGl();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(fitVerticalFov(BASE_FOV, width / height), width / height, 0.1, 60);

    this.renderer = new THREE.WebGLRenderer({ antialias: !this.softwareGl, powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(this.pixelRatioFor(width, height));
    this.renderer.setSize(width, height, false);
    const el = this.renderer.domElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !this.softwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(el);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(envScene, 0.04).texture;
    envScene.dispose();
    pmrem.dispose();

    this.setRoom(room, true);

    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.scheduleResize());
      this.resizeObserver.observe(container);
    }
    this.frameId = requestAnimationFrame(this.animate);
  }

  /** Swaps the room on stage. The old room's meshes, materials and textures are freed. */
  setRoom(def: RoomDefinition, snapCamera = false) {
    if (this.destroyed || this.room?.def.id === def.id) return;
    this.unmountRoom();

    const disposables: { dispose(): void }[] = [];
    const track = <T extends { dispose(): void }>(resource: T): T => {
      disposables.push(resource);
      return resource;
    };
    const root = new THREE.Group();
    root.name = `room:${def.id}`;
    const instance = def.build(root, { softwareGl: this.softwareGl, shadows: !this.softwareGl, textures: createTextureKit(track), track });
    this.scene.add(root);
    this.room = { def, root, instance, disposables };

    this.scene.background = new THREE.Color(def.atmosphere.background);
    this.scene.fog = new THREE.FogExp2(def.atmosphere.background, def.atmosphere.fogDensity);
    this.scene.environmentIntensity = def.atmosphere.environmentIntensity ?? 0.35;
    this.startPos.set(...def.camera.startPos);
    this.startTarget.set(...def.camera.startTarget);
    this.endPos.set(...def.camera.endPos);
    this.endTarget.set(...def.camera.endTarget);
    if (snapCamera) {
      this.camPos.copy(this.startPos);
      this.camTarget.copy(this.startTarget);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
    }
  }

  get roomId(): string | undefined {
    return this.room?.def.id;
  }

  /** 0 (hero fully in view) .. 1 (hero scrolled out). */
  setScroll(progress: number) {
    this.scroll = Math.min(1, Math.max(0, progress));
  }

  /** Normalized pointer, -1..1 on both axes. */
  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
  }

  setReducedMotion(v: boolean) {
    this.reducedMotion = v;
  }

  setPaused(v: boolean) {
    this.paused = v;
    if (!v) this.lastMs = 0;
  }

  /** Feed live audio levels (0..1). Without them the room breathes on an idle pulse. */
  updateAudioVisuals(bassLevel: number, overallLevel: number) {
    this.bass = bassLevel;
    this.overall = overallLevel;
  }

  private animate = () => {
    if (this.destroyed) return;
    this.frameId = requestAnimationFrame(this.animate);
    if (this.paused) return;
    const now = performance.now();
    const dt = this.lastMs ? Math.min(0.05, Math.max(0.001, (now - this.lastMs) / 1000)) : 0.016;
    this.lastMs = now;
    this.time += dt;
    const motion = this.reducedMotion ? 0.15 : 1;

    this.pointerSmooth.lerp(this.pointer, 1 - Math.exp(-3 * dt));
    const t = easeScroll(this.scroll);
    const drift = Math.sin(this.time * 0.25) * 0.35 * motion;
    this.tmpPos.lerpVectors(this.startPos, this.endPos, t);
    this.tmpPos.x += drift + this.pointerSmooth.x * 0.55 * motion;
    this.tmpPos.y += this.pointerSmooth.y * 0.25 * motion + Math.sin(this.time * 0.18) * 0.08 * motion;
    this.tmpLook.lerpVectors(this.startTarget, this.endTarget, t);
    this.tmpLook.x += this.pointerSmooth.x * 0.3 * motion;
    this.camPos.lerp(this.tmpPos, 1 - Math.exp(-4 * dt));
    this.camTarget.lerp(this.tmpLook, 1 - Math.exp(-4 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // An idle "breathing" pulse keeps the room alive with no track playing.
    const idle = 0.5 + 0.5 * Math.sin(this.time * 2.2);
    const bass = Math.max(this.bass, this.reducedMotion ? 0 : idle * 0.25);
    const overall = Math.max(this.overall, this.reducedMotion ? 0.2 : 0.25 + idle * 0.35);
    this.room?.instance.update?.({ time: this.time, dt, motion, reducedMotion: this.reducedMotion, bass, overall });

    this.renderer.render(this.scene, this.camera);
  };

  private pixelRatioFor(width: number, height: number) {
    const mobile = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    return pickPixelRatio(window.devicePixelRatio, { width, height, softwareGl: this.softwareGl, mobile });
  }

  private scheduleResize() {
    if (this.resizeFrame || this.destroyed) return;
    this.resizeFrame = requestAnimationFrame(() => {
      this.resizeFrame = 0;
      this.onResize();
    });
  }

  private onResize = () => {
    if (this.destroyed) return;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const ratio = this.pixelRatioFor(width, height);
    const size = this.renderer.getSize(new THREE.Vector2());
    if (size.x === width && size.y === height && this.renderer.getPixelRatio() === ratio) return;
    this.camera.aspect = width / height;
    this.camera.fov = fitVerticalFov(BASE_FOV, this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
  };

  private unmountRoom() {
    const room = this.room;
    if (!room) return;
    this.room = undefined;
    room.instance.dispose?.();
    this.scene.remove(room.root);
    disposeTree(room.root);
    room.disposables.forEach((d) => d.dispose());
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    this.resizeObserver?.disconnect();
    if (this.resizeFrame) cancelAnimationFrame(this.resizeFrame);
    cancelAnimationFrame(this.frameId);
    this.unmountRoom();
    this.renderer.domElement.parentElement?.removeChild(this.renderer.domElement);
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
