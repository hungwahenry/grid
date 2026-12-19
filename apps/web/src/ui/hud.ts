function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing from index.html`);
  return node as T;
}

const paletteEl = el<HTMLDivElement>("palette");
const placeEl = el<HTMLButtonElement>("place");
const coordsEl = el<HTMLDivElement>("coords");
const onlineEl = el<HTMLDivElement>("online");
const statusEl = el<HTMLDivElement>("status");
const toastEl = el<HTMLDivElement>("toast");

const dockEl = el<HTMLElement>("dock");
const pixelInfoEl = el<HTMLDivElement>("pixel-info");
const shareEl = el<HTMLButtonElement>("share");
const timelapseOpenEl = el<HTMLButtonElement>("timelapse-open");
const timelapseBarEl = el<HTMLElement>("timelapse");
const tlPlayEl = el<HTMLButtonElement>("tl-play");
const tlSeekEl = el<HTMLInputElement>("tl-seek");
const tlTimeEl = el<HTMLSpanElement>("tl-time");
const tlSpeedEl = el<HTMLButtonElement>("tl-speed");
const tlCloseEl = el<HTMLButtonElement>("tl-close");

export const humanCheckCard = el<HTMLDivElement>("human-check");
export const turnstileSlot = el<HTMLDivElement>("turnstile-slot");

const TOAST_DURATION_MS = 3500;

export function renderPalette(palette: string[], onPick: (c: number) => void) {
  paletteEl.replaceChildren(
    ...palette.map((color, i) => {
      const b = document.createElement("button");
      b.className = "swatch";
      b.style.setProperty("--swatch", color);
      b.title = color;
      b.setAttribute("aria-label", `Color ${color}`);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => onPick(i));
      return b;
    }),
  );
}

export function showSelectedColor(c: number | null) {
  paletteEl.querySelectorAll<HTMLButtonElement>(".swatch").forEach((b, i) => {
    b.setAttribute("aria-pressed", String(i === c));
  });
}

export function onPlaceClick(handler: () => void) {
  placeEl.addEventListener("click", handler);
}

export function setPlaceButton(label: string, enabled: boolean, waiting = false) {
  placeEl.textContent = label;
  placeEl.disabled = !enabled;
  placeEl.classList.toggle("waiting", waiting);
}

export function setCoords(p: { x: number; y: number } | null) {
  coordsEl.textContent = p ? `${p.x}, ${p.y}` : "—";
}

export function setOnline(count: number) {
  onlineEl.textContent = `${count.toLocaleString()} online`;
}

export function setStatus(text: string | null) {
  statusEl.textContent = text ?? "";
  statusEl.hidden = text === null;
}

let toastTimer = 0;
export function toast(text: string) {
  toastEl.textContent = text;
  toastEl.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove("show"), TOAST_DURATION_MS);
}

export function setPixelInfo(text: string | null) {
  pixelInfoEl.textContent = text ?? "";
  pixelInfoEl.hidden = text === null;
}

export function onShareClick(handler: () => void) {
  shareEl.addEventListener("click", handler);
}

export function onTimelapseClick(handler: () => void) {
  timelapseOpenEl.addEventListener("click", handler);
}

export interface TimelapseControls {
  toggle(): void;
  seek(index: number): void;
  cycleSpeed(): void;
  close(): void;
}

export function bindTimelapseControls(controls: TimelapseControls) {
  tlPlayEl.addEventListener("click", () => controls.toggle());
  tlSeekEl.addEventListener("input", () => controls.seek(Number(tlSeekEl.value)));
  tlSpeedEl.addEventListener("click", () => controls.cycleSpeed());
  tlCloseEl.addEventListener("click", () => controls.close());
}

export function showTimelapse(visible: boolean) {
  timelapseBarEl.hidden = !visible;
  dockEl.hidden = visible;
  shareEl.hidden = visible;
  timelapseOpenEl.hidden = visible;
}

export function setTimelapseLoading(fraction: number) {
  for (const control of [tlPlayEl, tlSeekEl, tlSpeedEl]) control.disabled = true;
  tlSeekEl.max = "1";
  tlSeekEl.value = "0";
  tlTimeEl.textContent = `Loading… ${Math.round(fraction * 100)}%`;
}

export interface TimelapseDisplay {
  applied: number;
  count: number;
  playing: boolean;
  speed: number;
  label: string;
}

export function setTimelapseState(state: TimelapseDisplay) {
  for (const control of [tlPlayEl, tlSeekEl, tlSpeedEl]) control.disabled = false;
  tlSeekEl.max = String(state.count);
  tlSeekEl.value = String(state.applied);
  tlPlayEl.textContent = state.playing ? "Pause" : state.applied >= state.count ? "Replay" : "Play";
  tlSpeedEl.textContent = `${state.speed}×`;
  tlTimeEl.textContent = state.label;
}
