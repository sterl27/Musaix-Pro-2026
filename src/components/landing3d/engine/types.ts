import type * as THREE from 'three';
import type { TextureKit } from './textures';

export type Vec3 = readonly [x: number, y: number, z: number];

/** Where the camera starts (hero in view) and ends (hero scrolled away). */
export type CameraPath = {
  startPos: Vec3;
  startTarget: Vec3;
  endPos: Vec3;
  endTarget: Vec3;
};

/** What a room gets every frame. Levels are 0..1; `motion` is 1, or about 0.15 when motion is reduced. */
export type RoomFrame = {
  time: number;
  dt: number;
  motion: number;
  reducedMotion: boolean;
  bass: number;
  overall: number;
};

/** Tools the stage lends a room while it builds. Anything passed to `track` is disposed when the room leaves. */
export type RoomKit = {
  softwareGl: boolean;
  shadows: boolean;
  textures: TextureKit;
  track<T extends { dispose(): void }>(resource: T): T;
};

export type RoomInstance = {
  update?(frame: RoomFrame): void;
  dispose?(): void;
};

/**
 * One room on the 3D front door. A room builds everything it shows (lights
 * included) into `root`, and the stage handles the renderer, camera, scroll,
 * pointer and cleanup. Add a room by writing one of these and listing it in
 * rooms/index.ts.
 */
export type RoomDefinition = {
  id: string;
  name: string;
  atmosphere: { background: number; fogDensity: number; environmentIntensity?: number };
  camera: CameraPath;
  build(root: THREE.Group, kit: RoomKit): RoomInstance;
};
