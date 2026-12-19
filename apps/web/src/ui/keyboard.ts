import type { View } from "../canvas/view";

interface KeyboardActions {
  view(): View | null;
  place(): void;
}

export function bindKeyboard(actions: KeyboardActions) {
  window.addEventListener("keydown", (e) => {
    const view = actions.view();
    if (!view || e.metaKey || e.ctrlKey || e.altKey) return;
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
