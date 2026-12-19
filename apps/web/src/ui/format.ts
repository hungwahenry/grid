import type { RejectReason } from "@grid/shared";

export function formatDuration(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function rejectionText(reason: RejectReason, retryMs: number): string {
  switch (reason) {
    case "unverified":
      return "Quick check that you're human, then place again.";
    case "cooldown":
      return `Still cooling down: ${formatDuration(retryMs)} to go.`;
    case "ip_limit":
      return `Too many pixels from your network. Try again in ${formatDuration(retryMs)}.`;
    case "too_fast":
      return "Slow down a little.";
    case "invalid":
      return "That placement wasn't valid.";
    case "error":
      return "Something went wrong. Try again.";
  }
}
