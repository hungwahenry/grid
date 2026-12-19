import type { View } from "../canvas/view";

interface KeyboardActions {
  view(): View | null;
  place(): void;
  timelapse(): { toggle(): void; close(): void } | null;
}

export function bindKeyboard(actions: KeyboardActions) {
  window.addEventListener("keydown", (e) => {
    const view = actions.view();
    if (!view || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLInputElement) return;
    if (e.target instanceof HTMLButtonElement && (e.key === " " || e.key === "Enter")) return;

    const timelapse = actions.timelapse();
    if (timelapse) {
      if (e.key === "Escape") timelapse.close();
      else if (e.key === " ") timelapse.toggle();
      else return;
      e.preventDefault();
      return;
    }

    const step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case "ArrowLeft": view.moveSelection(-step, 0); break;
      case "ArrowRight": view.moveSelection(step, 0); break;
      case "ArrowUp": view.moveSelection(0, -step); break;
      case "ArrowDown": view.moveSelection(0, step); break;
      case "Enter": actions.place(); break;
      case "Escape": view.select(null); break;
      case "+": case "=": view.zoomBy(1.5); break;
      case "-": case "_": view.zoomBy(1 / 1.5); break;
      default: return;
    }
    e.preventDefault();
  });
}
