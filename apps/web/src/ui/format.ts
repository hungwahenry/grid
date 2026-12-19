import type { PixelInfo, RejectReason } from "@grid/shared";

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

export function timeAgo(ms: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - ms) / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export function describePixel(x: number, y: number, info: PixelInfo | null, painted: boolean): string {
  const where = `${x}, ${y}`;
  if (!info) return where;
  if (info.placedAt === null) return `${where} · ${painted ? "painted before history was kept" : "never painted"}`;
  const times = `${info.changes} time${info.changes === 1 ? "" : "s"}`;
  return `${where} · last painted ${timeAgo(info.placedAt)} · painted ${times}`;
}

export function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
