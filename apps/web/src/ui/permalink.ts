import type { Camera } from "../canvas/view";

const DEFAULT_LINK_SCALE = 16;

export function cameraFromHash(hash: string = location.hash): Camera | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const x = Number(params.get("x") ?? Number.NaN);
  const y = Number(params.get("y") ?? Number.NaN);
  const z = Number(params.get("z") ?? Number.NaN);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5, scale: z > 0 ? z : DEFAULT_LINK_SCALE };
}

export function hashFor(camera: Camera): string {
  return `#x=${Math.floor(camera.x)}&y=${Math.floor(camera.y)}&z=${Number(camera.scale.toFixed(2))}`;
}

export function linkFor(camera: Camera): string {
  return `${location.origin}${location.pathname}${hashFor(camera)}`;
}

export function replaceHash(camera: Camera) {
  const hash = hashFor(camera);
  if (hash !== location.hash) history.replaceState(null, "", hash);
}
