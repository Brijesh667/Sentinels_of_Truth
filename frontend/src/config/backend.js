/**
 * One source of truth for the backend URL.
 *
 * - Local development: localhost unless explicitly configured.
 * - Production: never fall back to localhost, even if a stale env var says so.
 * - If the deploy is missing VITE_BACKEND_URL, use the known live API.
 */
const PRODUCTION_FALLBACK = "https://sentinels-backend-im4k.onrender.com";
const LOCAL_FALLBACK = "http://localhost:5000";

const configured = String(import.meta.env.VITE_BACKEND_URL || "").trim();

function isLocalUrl(value) {
  try {
    const url = new URL(value);
    return ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"].includes(
      url.hostname
    );
  } catch {
    return false;
  }
}

const useConfigured =
  configured && !(import.meta.env.PROD && isLocalUrl(configured));

const baseUrl = useConfigured
  ? configured
  : import.meta.env.PROD
  ? PRODUCTION_FALLBACK
  : LOCAL_FALLBACK;

export const BACKEND_URL = baseUrl.replace(/\/+$/, "");

export default BACKEND_URL;
