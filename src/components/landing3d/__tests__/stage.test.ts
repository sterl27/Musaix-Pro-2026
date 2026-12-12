import { describe, expect, it } from 'vitest';
import { BASE_FOV, easeScroll, fitVerticalFov, pickPixelRatio } from '../engine/framing';
import { DEFAULT_ROOM, getRoom, ROOMS } from '../rooms';

describe('framing', () => {
  it('keeps the base field of view on wide screens and widens it on tall ones', () => {
    expect(fitVerticalFov(BASE_FOV, 16 / 9)).toBe(BASE_FOV);
    const portrait = fitVerticalFov(BASE_FOV, 9 / 19.5);
    expect(portrait).toBeGreaterThan(BASE_FOV);
    expect(portrait).toBeLessThanOrEqual(78);
    expect(fitVerticalFov(BASE_FOV, Number.NaN)).toBe(BASE_FOV);
  });

  it('caps the pixel ratio by device, software GL and screen area', () => {
    expect(pickPixelRatio(3, { width: 390, height: 844, mobile: true })).toBe(1.75);
    expect(pickPixelRatio(3, { width: 1200, height: 700 })).toBe(2);
    expect(pickPixelRatio(2, { width: 1280, height: 800 })).toBe(1.9);
    expect(pickPixelRatio(2, { width: 1280, height: 800, softwareGl: true })).toBe(1);
    expect(pickPixelRatio(2, { width: 3840, height: 2160 })).toBe(1);
    expect(pickPixelRatio(0, { width: 800, height: 600 })).toBe(1);
  });

  it('eases scroll from 0 to 1 and clamps outside it', () => {
    expect(easeScroll(-1)).toBe(0);
    expect(easeScroll(0.5)).toBe(0.5);
    expect(easeScroll(2)).toBe(1);
  });
});

describe('rooms', () => {
  it('lists each room once, with a camera path', () => {
    const ids = ROOMS.map((room) => room.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const room of ROOMS) {
      expect(room.camera.startPos).toHaveLength(3);
      expect(room.camera.endTarget).toHaveLength(3);
      expect(typeof room.build).toBe('function');
    }
  });

  it('opens on the studio and falls back to it for an unknown room', () => {
    expect(DEFAULT_ROOM).toBe('studio');
    expect(getRoom(undefined).id).toBe('studio');
    expect(getRoom('nowhere').id).toBe('studio');
  });
});
