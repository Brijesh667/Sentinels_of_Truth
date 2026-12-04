import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import search from "../utils/web_search_tool.js";

const NON_CLAIM_RESPONSE =
  "That looks like casual chat, not a factual claim. Paste a statement, headline, or forward and I'll check the evidence. For example: “The Indian rupee is stronger than the US dollar.”";

/**
 * Only very short, obvious small-talk messages are treated as non-claims.
 *
 * Everything else is sent to the web-search + verification pipeline. This is
 * deliberately fail-open: it is much better to investigate a statement that
 * turns out to be casual than to turn away a real claim (which was happening
 * when the model chose not to call a search tool).
 */
const CASUAL_ONLY_PATTERNS = [
  /^(hi+|hello+|hey+|yo+|sup|hola|namaste|namaskar)(\s+(there|bhai|bro|friend|dost))?[\s!.,?]*$/i,
  /^good\s*(morning|afternoon|evening|night)[\s!.,?]*$/i,
  /^(thanks?|thank\s+you|thx|ty|much appreciated)[\s!.,?]*$/i,
  /^(ok(ay)?|k+|cool|nice|great|awesome|got it|sure|bye|goodbye|see you)[\s!.,?]*$/i,
  /^(how are you( doing)?|how'?s it going|what'?s up|who are you|what can you do|what is this( app| site)?|how does this work|help)[\s!.,?]*$/i,
  /^(tell me a joke|make me laugh|say something funny)[\s!.,?]*$/i,
];

function isCasualOnly(query) {
  const text = String(query || "").trim();
  if (!text || text.length > 80) return false;
  return CASUAL_ONLY_PATTERNS.some((pattern) => pattern.test(text));
}

/** Remove chatty wrappers so Tavily gets the actual assertion to search for. */
function toSearchQuery(query) {
  const cleaned = String(query || "")
    .replace(/^\s*(bhai|bro|please|pls|hey|ok(?:ay)?)\b[,\s]+/i, "")
    .replace(
      /^\s*(is it true that|is this true|verify(?: this)?|fact[\s-]?check(?: this)?|check(?: this)?)\b[:\s]+/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || String(query || "").trim();
}

const finalSystemInstruction = `
You are a rigorous fact verification engine.

Return ONLY valid JSON:

{
  "claim": "string",
  "verification_status": "verified" or "fake",
  "summary": "string",
  "sources": ["https://example.com"],
  "confidence": number
}

Rules:
- JSON only
- No markdown
- No explanation outside the JSON
- claim must be the original user query
- verification_status only "verified" or "fake"
- confidence between 0 and 100
- summary based only on the retrieved evidence
- sources must use URLs only, copied exactly from the allowed list
- If the evidence is insufficient, contradictory, or unrelated, say so in the summary and keep confidence low
Note: sources must contain original url links
`;

const verificationSchema = z.object({
  claim: z.string().min(1),
  verification_status: z.enum(["verified", "fake"]),
  summary: z.string().min(10),
  sources: z.array(z.string()),
  confidence: z.number().min(0).max(100),
});

function extractUrlsFromAnyShape(obj) {
  const urls = [];

  function walk(value) {
    if (!value) return;

    if (typeof value === "string") {
      if (value.startsWith("http")) {
        urls.push(value.trim());
      }
      return;
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        walk(item);
      }
      return;
    }

    if (typeof value === "object") {
      if (typeof value.url === "string" && value.url.startsWith("http")) {
        urls.push(value.url.trim());
      }

      if (typeof value.link === "string" && value.link.startsWith("http")) {
        urls.push(value.link.trim());
      }

      if (typeof value.href === "string" && value.href.startsWith("http")) {
        urls.push(value.href.trim());
      }

      for (const key in value) {
        walk(value[key]);
      }
    }
  }

  walk(obj);

  return [...new Set(urls)];
}

async function alphaDecision({ query, signal, onProgress }) {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }

  if (isCasualOnly(query)) {
    return {
      success: true,
      call_function: false,
      is_claim: false,
      response: NON_CLAIM_RESPONSE,
    };
  }

  if (onProgress) {
    onProgress("searching");
  }

  const primaryQuery = toSearchQuery(query);
  console.log(`[${new Date().toISOString()}] search start`);

  let searchResult = await search(primaryQuery, 4, signal);

  if (
    signal?.aborted ||
    !searchResult?.success ||
    !Array.isArray(searchResult.sources) ||
    searchResult.sources.length === 0
  ) {
    // One fallback attempt with the untouched user text.
    if (primaryQuery !== String(query || "").trim()) {
      searchResult = await search(String(query || "").trim(), 4, signal);
    }
  }

  console.log(`[${new Date().toISOString()}] search done`);

  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }

  if (
    !searchResult?.success ||
    !Array.isArray(searchResult.sources) ||
    searchResult.sources.length === 0
  ) {
    return {
      success: false,
      is_claim: true,
      error:
        "I couldn't find enough live evidence to check this right now. Please try again in a moment.",
    };
  }

  const extractedUrls = extractUrlsFromAnyShape(searchResult);

  return {
    success: true,
    call_function: true,
    is_claim: true,
    original_query: query,
    response: {
      extractedUrls,
      toolResults: searchResult,
    },
  };
}

async function finalVerifier({
  apiKey,
  model,
  original_query,
  response,
  signal,
  onProgress,
}) {
  if (signal?.aborted) {
    const err = new Error("Aborted");
    err.name = "AbortError";
    throw err;
  }

  if (onProgress) {
    onProgress("analyzing");
  }

  console.log(`[${new Date().toISOString()}] analysis start`);

  try {
    const provider = createGoogleGenerativeAI({ apiKey });

    const result = await generateObject({
      model: provider(model),
      schema: verificationSchema,
      abortSignal: signal,

      system: `
${finalSystemInstruction}

Current date: ${new Date().toISOString().slice(0, 10)}

STRICT RULE:
Use ONLY these URLs in sources:
${JSON.stringify(response.extractedUrls)}
`,

      prompt: `
Original Query:
${original_query}

Evidence:
${JSON.stringify(response.toolResults, null, 2)}
`,
    });

    console.log(`[${new Date().toISOString()}] analysis done`);

    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    // Keep only URLs that were actually present in the retrieved evidence.
    const allowedUrls = new Map(
      (response.extractedUrls || []).map((url) => [
        String(url).trim().replace(/\/+$/, ""),
        String(url).trim(),
      ])
    );

    const data = {
      ...result.object,
      sources: [
        ...new Set(
          result.object.sources
            .map((url) => allowedUrls.get(String(url).trim().replace(/\/+$/, "")))
            .filter(Boolean)
        ),
      ],
    };

    return {
      success: true,
      is_claim: true,
      data,
    };
  } catch (error) {
    if (signal?.aborted || error.name === "AbortError") {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    return {
      success: false,
      error: error.message || "Final verification failed",
    };
  }
}

export default async function alpha(obj) {
  try {
    const { apiKey, model, query, signal, onProgress } = obj;

    if (!apiKey || !model || !query) {
      return {
        success: false,
        error: "apiKey, model and query are required",
      };
    }

    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    const alphaResult = await alphaDecision({
      query,
      signal,
      onProgress,
    });

    if (signal?.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }

    if (!alphaResult.success) {
      return alphaResult;
    }

    if (!alphaResult.call_function) {
      return alphaResult;
    }

    return await finalVerifier({
      apiKey,
      model,
      original_query: alphaResult.original_query,
      response: alphaResult.response,
      signal,
      onProgress,
    });
  } catch (error) {
    if (obj?.signal?.aborted || error.name === "AbortError") {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    return {
      success: false,
      error: error.message || "Unexpected error",
    };
  }
}
