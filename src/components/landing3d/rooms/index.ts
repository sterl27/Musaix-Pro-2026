import type { RoomDefinition } from '../engine/types';
import { studioRoom } from './studio';

/**
 * Every room the 3D front door can show. To add one (an ancestors' room, say):
 *   1. Write rooms/<name>.ts exporting a RoomDefinition (see studio.ts).
 *   2. List it here.
 *   3. Show it with <StudioLanding room="<id>" />, or switch at runtime with stage.setRoom().
 * Avatars or models a room loads go through `kit.track()` so they are freed when the room leaves.
 */
export const ROOMS = [studioRoom] as const satisfies readonly RoomDefinition[];

export type RoomId = (typeof ROOMS)[number]['id'];

export const DEFAULT_ROOM: RoomId = 'studio';

export function getRoom(id: string | undefined): RoomDefinition {
  return ROOMS.find((room) => room.id === id) ?? ROOMS.find((room) => room.id === DEFAULT_ROOM)!;
}
