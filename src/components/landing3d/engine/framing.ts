/** Pure framing helpers, kept free of three.js so they are cheap to test. */

export const BASE_FOV = 46;
const FRAMING_REF_ASPECT = 1.25;
const MAX_PORTRAIT_FOV = 78;
const MAX_RENDER_PIXELS = 3_700_000;

/**
 * Widens the vertical field of view on tall screens, so a phone in portrait
 * still sees the width of the room a desktop sees.
 */
export function fitVerticalFov(baseFov: number, aspect: number, refAspect = FRAMING_REF_ASPECT, maxFov = MAX_PORTRAIT_FOV): number {
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= refAspect) return baseFov;
  const halfBase = (baseFov * Math.PI) / 360;
  const halfH = Math.atan((Math.tan(halfBase) * refAspect) / aspect);
  return Math.min(maxFov, (halfH * 360) / Math.PI);
}

/** Caps the pixel ratio so big or high-density screens don't render millions of pixels a frame. */
export function pickPixelRatio(
  devicePixelRatio: number,
  { width, height, softwareGl = false, mobile = false }: { width: number; height: number; softwareGl?: boolean; mobile?: boolean },
): number {
  if (softwareGl) return 1;
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const cap = mobile ? 1.75 : 2;
  let ratio = Math.min(dpr, cap);
  const area = Math.max(1, width) * Math.max(1, height);
  if (area * ratio * ratio > MAX_RENDER_PIXELS) ratio = Math.max(1, Math.sqrt(MAX_RENDER_PIXELS / area));
  return Math.round(ratio * 100) / 100;
}

/** Smoothstep: eases the scroll-driven camera dolly in and out. */
export function easeScroll(progress: number): number {
  const t = Math.min(1, Math.max(0, progress));
  return t * t * (3 - 2 * t);
}
