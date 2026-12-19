import { config } from "../config/env";

const TIMEOUT_MS = 5000;

interface SiteverifyResponse {
  success: boolean;
  "error-codes"?: string[];
}

export async function verifyTurnstileToken(token: string): Promise<boolean> {
  const turnstile = config.turnstile;
  if (!turnstile) return true;
  try {
    const res = await fetch(turnstile.verifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: turnstile.secretKey, response: token }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const data = (await res.json()) as SiteverifyResponse;
    if (!data.success) console.warn("turnstile rejected a token:", data["error-codes"]?.join(", ") || "no reason");
    return data.success === true;
  } catch (err) {
    console.error("turnstile siteverify failed:", err);
    return false;
  }
}
