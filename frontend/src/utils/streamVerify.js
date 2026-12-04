import { getAuthToken } from "./authToken.js";
import { getStoredGuestId } from "./guestId.js";
import { BACKEND_URL } from "../config/backend.js";

const RETRYABLE_STATUS = new Set([502, 503, 504]);
/**
 * Free backends can take a while to wake up after a deploy or idle spin-down.
 * Keep retrying for roughly 26 seconds before giving up.
 */
const RETRY_DELAYS_MS = [2000, 4000, 8000, 12000];

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const error = new Error("Aborted");
      error.name = "AbortError";
      reject(error);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const error = new Error("Aborted");
      error.name = "AbortError";
      reject(error);
    };
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

/**
 * The backend sleeps on free infrastructure. A cold start can briefly answer
 * 502/503/504 or fail at the network layer, so give it a few short retries
 * before surfacing the error to the user.
 */
async function fetchWithRetry(url, options, signal) {
  const maxAttempts = RETRY_DELAYS_MS.length + 1;
  let lastError;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (RETRYABLE_STATUS.has(response.status) && attempt < maxAttempts - 1) {
        await wait(RETRY_DELAYS_MS[attempt], signal);
        continue;
      }
      return response;
    } catch (error) {
      if (error.name === "AbortError" || signal?.aborted) {
        throw error;
      }
      lastError = error;
      if (attempt < maxAttempts - 1) {
        await wait(RETRY_DELAYS_MS[attempt], signal);
        continue;
      }
      throw error;
    }
  }

  throw lastError || new Error("Failed to fetch");
}

export async function streamVerify({
  query,
  skipCache = false,
  signal,
  token,
  onProgress,
  onResult,
  onError,
}) {
  let hasTerminalEvent = false;

  try {
    const headers = {
      "Content-Type": "application/json",
    };

    const activeToken = token || (await getAuthToken());
    if (activeToken) {
      headers["Authorization"] = `Bearer ${activeToken}`;
    } else {
      const guestId = getStoredGuestId();
      if (guestId) {
        headers["X-Guest-Id"] = guestId;
      }
    }

    const response = await fetchWithRetry(`${BACKEND_URL}/get/validate-stream`, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, skipCache }),
      signal,
    });

    if (!response.ok) {
      let errorData;
      try {
        errorData = await response.json();
      } catch {
        errorData = { error: `Request failed with status ${response.status}` };
      }

      if (response.status === 401 && !token) {
        try {
          const freshToken = await getAuthToken({ skipCache: true });
          if (freshToken) {
            return streamVerify({
              query,
              skipCache,
              signal,
              token: freshToken,
              onProgress,
              onResult,
              onError,
            });
          }
        } catch {
          // ignore retry failure
        }
      }

      hasTerminalEvent = true;
      onError?.(errorData, response.status);
      return;
    }

    if (!response.body) {
      hasTerminalEvent = true;
      onError?.({ error: "No response body received" }, response.status);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() || "";

      for (const block of blocks) {
        if (!block.trim()) continue;
        const lines = block.split("\n");
        let event = "message";
        let data = "";

        for (const line of lines) {
          if (line.startsWith(":")) {
            // Heartbeat ping comment
            continue;
          }
          if (line.startsWith("event:")) {
            event = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            data += (data ? "\n" : "") + line.slice(5).trim();
          }
        }

        if (data) {
          try {
            const parsed = JSON.parse(data);
            if (event === "progress") {
              onProgress?.(parsed.stage);
            } else if (event === "result") {
              hasTerminalEvent = true;
              onResult?.(parsed);
            } else if (event === "error") {
              hasTerminalEvent = true;
              onError?.(parsed, response.status);
            }
          } catch (e) {
            console.error("Failed to parse SSE event data:", data, e);
          }
        }
      }
    }

    if (!hasTerminalEvent && !signal?.aborted) {
      onError?.({ error: "Connection closed unexpectedly before receiving a result." }, 0);
    }
  } catch (error) {
    if (signal?.aborted || error.name === "AbortError") {
      return;
    }
    onError?.({ error: error.message || "Network error" }, 0);
  }
}
