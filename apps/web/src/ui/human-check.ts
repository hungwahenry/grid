const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileOptions {
  sitekey: string;
  action?: string;
  theme?: "light" | "dark" | "auto";
  appearance?: "always" | "execute" | "interaction-only";
  callback?(token: string): void;
  "error-callback"?(code: string): boolean | void;
  "before-interactive-callback"?(): void;
  "after-interactive-callback"?(): void;
}

interface Turnstile {
  render(container: HTMLElement, options: TurnstileOptions): string;
  reset(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export interface HumanCheckHandlers {
  onToken(token: string): void;
  onError(message: string): void;
}

let loading: Promise<Turnstile> | null = null;

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    script.onerror = () => reject(new Error("turnstile failed to load"));
    document.head.append(script);
  }).catch((err: unknown) => {
    loading = null;
    throw err;
  });
  return loading;
}

export class HumanCheck {
  private widgetId: string | null = null;

  constructor(
    private readonly card: HTMLElement,
    private readonly slot: HTMLElement,
    private readonly handlers: HumanCheckHandlers,
  ) {}

  async start(siteKey: string) {
    let turnstile: Turnstile;
    try {
      turnstile = await loadTurnstile();
    } catch {
      this.handlers.onError("Couldn't load the human check. Check your connection or ad blocker.");
      return;
    }
    if (this.widgetId !== null) {
      turnstile.reset(this.widgetId);
      return;
    }
    this.widgetId = turnstile.render(this.slot, {
      sitekey: siteKey,
      action: "place",
      theme: "dark",
      appearance: "interaction-only",
      callback: (token) => this.handlers.onToken(token),
      "error-callback": () => {
        this.hide();
        this.handlers.onError("The human check failed. Try again.");
        return true;
      },
      "before-interactive-callback": () => this.card.classList.add("show"),
      "after-interactive-callback": () => this.hide(),
    });
  }

  hide() {
    this.card.classList.remove("show");
  }
}
