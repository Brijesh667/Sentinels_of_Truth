import { useEffect, useState, useRef, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAppAuth } from "../auth/useAppAuth";
import axiosClient from "../utils/axiosClient";
import { streamVerify } from "../utils/streamVerify";
import SuggestionDropdown from "./SuggestionDropdown";
import ResponseCard from "./ResponseCard";
import HistorySheet from "./HistorySheet";
import ThoughtLine from "./reactbits/ThoughtLine";
import Button from "./ui/Button";
import Card from "./ui/Card";
import ClaimTextarea from "./ui/comp-73";
import { ShimmerButton } from "@/registry/magic-ui/shimmer-button";
import { Button as MovingBorderButton } from "@/registry/aceternity-ui/moving-border";
import ButtonBackgroundShine from "@/registry/ui-layouts/btn-bg-shine";

const STAGE_LABELS = {
  checking_cache: "Checking verified records...",
  searching: "Searching reputable sources...",
  analyzing: "Weighing the evidence...",
};

function TypewriterSubtext({ text }) {
  const isReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const [displayedCount, setDisplayedCount] = useState(() =>
    isReducedMotion ? text.length : 0
  );
  const [isFinished, setIsFinished] = useState(() => Boolean(isReducedMotion));

  useEffect(() => {
    if (isReducedMotion) {
      return;
    }

    let intervalId = null;
    // Start typing right after headline animation finishes (~700ms)
    const startDelay = setTimeout(() => {
      let index = 0;
      intervalId = setInterval(() => {
        index += 1;
        setDisplayedCount(index);
        if (index >= text.length) {
          clearInterval(intervalId);
          setIsFinished(true);
        }
      }, 25);
    }, 700);

    return () => {
      clearTimeout(startDelay);
      if (intervalId) clearInterval(intervalId);
    };
  }, [text, isReducedMotion]);

  const displayedText = text.slice(0, displayedCount);

  return (
    <p
      className="relative text-base sm:text-lg md:text-xl text-fg-muted dark:text-slate-300 max-w-xl mx-auto leading-relaxed font-normal min-h-[3.25rem] sm:min-h-[3.5rem] md:min-h-[3.75rem]"
      aria-label={text}
    >
      {/* Invisible placeholder reserving exact layout height & width to guarantee zero CLS */}
      <span className="invisible select-none block" aria-hidden="true">
        {text}
      </span>
      {/* Visible typewriter text overlaid exactly */}
      <span className="absolute inset-0 select-text" aria-hidden="true">
        {displayedText}
        {!isFinished && (
          <span className="inline-block w-[1.5px] h-[1em] ml-0.5 align-middle bg-primary animate-pulse" />
        )}
      </span>
    </p>
  );
}

export default function QueryForm({
  isLanding = false,
  title,
  subtitle,
} = {}) {
  const { isSignedIn, openSignIn } = useAppAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState("");
  const [steps, setSteps] = useState([]);
  const [isStopped, setIsStopped] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [isDailyLimitReached, setIsDailyLimitReached] = useState(false);
  const [historyTrigger, setHistoryTrigger] = useState(0);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [isSlowColdStart, setIsSlowColdStart] = useState(false);
  const [ripples, setRipples] = useState([]);

  const abortControllerRef = useRef(null);
  const textareaRef = useRef(null);
  const autoRunHandledRef = useRef(false);
  const coldStartTimerRef = useRef(null);
  const stopTimerRef = useRef(null);
  const handleSubmitRef = useRef();

  // Auto-grow textarea
  const adjustTextareaHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const minHeight = 96;
    const maxHeight = 220;
    const scrollH = el.scrollHeight;
    const clampedH = Math.min(Math.max(scrollH, minHeight), maxHeight);
    el.style.height = `${clampedH}px`;
    el.style.overflowY = scrollH > maxHeight ? "auto" : "hidden";
  }, []);

  // Listen for external claim select (e.g. from cards on landing page)
  useEffect(() => {
    const handler = (e) => {
      const text = e.detail;
      if (text && typeof text === "string") {
        const clean = text.slice(0, 300);
        setQuery(clean);
        if (textareaRef.current) {
          textareaRef.current.value = clean;
          adjustTextareaHeight();
          textareaRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
          textareaRef.current.focus();
        }
        handleSubmitRef.current?.(clean);
      }
    };
    window.addEventListener("sot:set-claim", handler);
    return () => window.removeEventListener("sot:set-claim", handler);
  }, [adjustTextareaHeight]);

  // Handle location state prefill / auto-run or ?q= query param
  useEffect(() => {
    if (autoRunHandledRef.current) return;

    const searchParams = new URLSearchParams(location.search);
    const qParam = searchParams.get("q");
    const incomingText = location.state?.claim || qParam;

    if (incomingText) {
      autoRunHandledRef.current = true;
      const cleanClaim = String(incomingText).slice(0, 300);
      setQuery(cleanClaim);

      if (location.state?.autorun) {
        setTimeout(() => {
          handleSubmit(cleanClaim);
        }, 120);
      } else {
        setTimeout(() => {
          adjustTextareaHeight();
          textareaRef.current?.focus();
        }, 80);
      }

      try {
        window.history.replaceState({}, document.title);
      } catch {}
    }
  }, [location.state, location.search, adjustTextareaHeight]);

  // Listen for open-history event from Navbar or URL
  useEffect(() => {
    const handleOpenHistory = () => {
      setHistorySheetOpen(true);
    };
    window.addEventListener("sot:open-history", handleOpenHistory);

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("openHistory") === "1") {
        setHistorySheetOpen(true);
        params.delete("openHistory");
        const newSearch = params.toString();
        const newUrl = window.location.pathname + (newSearch ? `?${newSearch}` : "");
        window.history.replaceState({}, document.title, newUrl);
      }
    } catch {}

    return () => window.removeEventListener("sot:open-history", handleOpenHistory);
  }, []);

  // Countdown timer for GAP rate limit
  useEffect(() => {
    if (cooldown <= 0) return;
    const interval = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [cooldown]);

  // Abort on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (coldStartTimerRef.current) {
        clearTimeout(coldStartTimerRef.current);
      }
      if (stopTimerRef.current) {
        clearTimeout(stopTimerRef.current);
      }
    };
  }, []);

  const handleInputChange = (e) => {
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
    }
    if (isStopped) {
      setIsStopped(false);
    }
    const value = e.target.value;
    if (value.length <= 300) {
      setQuery(value);
      setTimeout(adjustTextareaHeight, 0);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (cooldown > 0) return;
      handleSubmit();
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  };

  const handleSuggestionClick = (suggestion) => {
    let rawData = suggestion?.data;
    if (typeof rawData === "string") {
      try {
        rawData = JSON.parse(rawData);
      } catch {}
    }

    const claimText =
      typeof suggestion === "string"
        ? suggestion
        : suggestion?.text ||
          rawData?.claim ||
          rawData?.text ||
          "";

    setShowSuggestions(false);
    setSuggestions([]);
    setQuery("");

    if (rawData && (rawData.verification_status || rawData.summary)) {
      let sources = rawData.sources;
      if (typeof sources === "string") {
        try {
          sources = JSON.parse(sources);
        } catch {}
      }

      setResult({
        data: {
          ...rawData,
          sources: Array.isArray(sources) ? sources : [],
        },
        origin: "verified_db",
        cached: true,
        query: claimText,
        isFromDbSuggestion: true,
      });
      setSubmittedQuery(claimText);
      setIsStopped(false);
      setLoading(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    } else if (claimText) {
      handleSubmit(claimText);
    }
  };

  const handleReverify = (overrideQuery) => {
    const textToReverify = (
      typeof overrideQuery === "string"
        ? overrideQuery
        : submittedQuery || result?.query || result?.data?.claim || query
    ).trim();
    if (!textToReverify) return;

    setQuery(textToReverify);
    if (textareaRef.current) {
      textareaRef.current.value = textToReverify;
      setTimeout(adjustTextareaHeight, 0);
    }

    handleSubmit(textToReverify, { skipCache: true });
  };

  const handleSelectHistory = (historyItem) => {
    if (historyItem) {
      setResult(historyItem);
      const histText = historyItem.query || historyItem.claim || "";
      setSubmittedQuery(histText);
      setQuery("");
      setIsStopped(false);
      setLoading(false);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (coldStartTimerRef.current) {
      clearTimeout(coldStartTimerRef.current);
    }
    setLoading(false);
    setIsSlowColdStart(false);
    setStage("");

    // Restore the entered claim back into the input box
    if (submittedQuery) {
      setQuery(submittedQuery);
      if (textareaRef.current) {
        textareaRef.current.value = submittedQuery;
        setTimeout(adjustTextareaHeight, 0);
        textareaRef.current.focus();
      }
    }

    // Set 20s countdown on verify button
    setCooldown(20);

    // Show stopped notice and auto-dismiss after 5 seconds
    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
    }
    setIsStopped(true);
    stopTimerRef.current = setTimeout(() => {
      setIsStopped(false);
    }, 5000);
  };

  const handleSubmit = async (overrideQuery, options = {}) => {
    handleSubmitRef.current = handleSubmit;
    const textToSubmit = (typeof overrideQuery === "string" ? overrideQuery : query).trim();
    if (!textToSubmit || cooldown > 0 || loading || isDailyLimitReached) {
      return;
    }

    if (stopTimerRef.current) {
      clearTimeout(stopTimerRef.current);
    }
    setIsStopped(false);

    const skipCache = Boolean(options?.skipCache);

    setSubmittedQuery(textToSubmit);
    setQuery("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setIsStopped(false);
    setIsSlowColdStart(false);
    setStage(skipCache ? "searching" : "checking_cache");
    setSteps([
      skipCache
        ? "Searching reputable sources..."
        : "Checking verified records...",
    ]);
    setResult(null);
    setShowSuggestions(false);
    setSuggestions([]);

    // 5-second cold start grace timer
    if (coldStartTimerRef.current) clearTimeout(coldStartTimerRef.current);
    coldStartTimerRef.current = setTimeout(() => {
      setIsSlowColdStart(true);
    }, 5000);

    await streamVerify({
      query: textToSubmit,
      skipCache,
      signal: controller.signal,
      onProgress: (newStage) => {
        if (coldStartTimerRef.current) clearTimeout(coldStartTimerRef.current);
        setIsSlowColdStart(false);

        setStage(newStage);
        const stageLabel =
          STAGE_LABELS[newStage] ||
          (newStage === "checking_cache"
            ? "Checking verified records..."
            : newStage === "searching"
            ? "Searching reputable sources..."
            : "Weighing the evidence...");
        setSteps((prev) =>
          prev.includes(stageLabel) ? prev : [...prev, stageLabel]
        );
      },
      onResult: async (alphaResponse) => {
        if (coldStartTimerRef.current) clearTimeout(coldStartTimerRef.current);
        setLoading(false);
        setIsSlowColdStart(false);
        setStage("");

        // Start 20-second countdown on verify button
        setCooldown(20);

        if (alphaResponse?.success === false) {
          setResult({
            error: alphaResponse.error || "Verification failed. Please try again.",
            took_ms: alphaResponse.took_ms,
            query: textToSubmit,
          });
          return;
        }

        setResult(alphaResponse);

        if (!isSignedIn && alphaResponse?.guestRemaining === 0) {
          setTimeout(() => {
            openSignIn();
          }, 800);
        }

        setHistoryTrigger((prev) => prev + 1);
      },
      onError: (errorData, status) => {
        if (coldStartTimerRef.current) clearTimeout(coldStartTimerRef.current);
        setLoading(false);
        setIsSlowColdStart(false);
        setStage("");

        const rawError = String(errorData?.error || "").trim();
        const isNetworkError =
          status === 0 ||
          status >= 500 ||
          /failed to fetch|networkerror|network error|load failed/i.test(rawError);

        // A cold backend should be retryable immediately; real rate limits keep
        // their retry window.
        setCooldown(
          isNetworkError
            ? 0
            : errorData?.retryAfter || errorData?.retryAfterSeconds || 20
        );

        if (errorData?.code === "LOGIN_REQUIRED") {
          openSignIn();
          return;
        }

        if (errorData?.code === "GAP" && errorData.retryAfterSeconds) {
          setCooldown(errorData.retryAfterSeconds);
          return;
        }

        if (errorData?.code === "DAILY_LIMIT") {
          setIsDailyLimitReached(true);
          return;
        }

        if (status === 429) {
          return;
        }

        const errorMessage = isNetworkError
          ? "We couldn't reach the verification service. It may be starting up — please try again in a few seconds."
          : rawError || "We couldn't reach the verification service. Please try again.";

        setResult({
          error: errorMessage,
          code: errorData?.code,
          query: textToSubmit,
          isServiceError: isNetworkError,
        });
      },
    });
  };

  const handleVerifyClick = (e) => {
    if (!query.trim()) {
      textareaRef.current?.focus();
      return;
    }
    if (loading || cooldown > 0 || isDailyLimitReached) return;
    const button = e.currentTarget;
    if (button) {
      const rect = button.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const newRipple = { id: Date.now() + Math.random(), x, y };
      setRipples((prev) => [...prev, newRipple]);
      setTimeout(() => {
        setRipples((prev) => prev.filter((r) => r.id !== newRipple.id));
      }, 500);
    }
    handleSubmit();
  };

  // Autocomplete suggestion fetcher
  useEffect(() => {
    if (loading || !query || query.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const response = await axiosClient.post("/sug/suggestion", {
          query: query.trim(),
        });

        if (response.data) {
          let suggestionsArray = [];
          if (Array.isArray(response.data)) {
            suggestionsArray = response.data;
          } else if (
            response.data.suggestions &&
            Array.isArray(response.data.suggestions)
          ) {
            suggestionsArray = response.data.suggestions.map((item) => ({
              score: item.score,
              text:
                item.data.claim || item.data.text || JSON.stringify(item.data),
              data: item.data,
            }));
          }

          if (suggestionsArray.length > 0) {
            setSuggestions(suggestionsArray);
            setShowSuggestions(true);
          } else {
            setSuggestions([]);
            setShowSuggestions(false);
          }
        }
      } catch {
        setSuggestions([]);
        setShowSuggestions(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [query, loading]);

  // Click outside to dismiss suggestions
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (e.target.closest(".suggestion-container") === null) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("click", handleClickOutside);
    return () => document.removeEventListener("click", handleClickOutside);
  }, []);

  return (
    <div className={`max-w-2xl sm:max-w-3xl mx-auto space-y-6 ${isLanding ? "px-0 py-0" : "px-4 py-8"}`}>
      {/* 1. Header & Top Action Bar */}
      {isLanding ? (
        <div className="max-w-3xl mx-auto pb-2 relative">
          <div className="text-center space-y-3">
            <h1 className="hero-headline-entrance font-serif font-semibold text-3xl sm:text-5xl md:text-6xl tracking-[-0.04em] leading-[1.08] min-h-[2.5rem] sm:min-h-[3.75rem] md:min-h-[4.5rem] bg-gradient-to-b from-slate-100 via-white to-slate-400 bg-clip-text text-transparent drop-shadow-sm">
              {title || "Is it true? Check before you share"}
            </h1>
            <TypewriterSubtext
              text={
                subtitle ||
                "Paste a claim, news headline, or WhatsApp forward. Get a clear verdict, the sources behind it, and how sure we are"
              }
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-line">
          <div>
            <h1 className="font-serif font-bold text-3xl sm:text-4xl text-fg tracking-tight">
              {title || "Check a claim"}
            </h1>
            <p className="text-sm sm:text-base text-fg-muted mt-1 leading-relaxed">
              {subtitle || "Paste a claim or forward. We'll cross-reference live sources and show the receipts."}
            </p>
          </div>

          {isSignedIn && (
            <div className="shrink-0 flex items-center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setHistorySheetOpen(true)}
                className="gap-2 text-xs sm:text-sm font-medium min-h-[40px] px-3.5"
                aria-label="Open verification history"
              >
                <svg className="w-4 h-4 text-fg-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>History</span>
              </Button>
            </div>
          )}
        </div>
      )}

      {/* 2. Input Box */}
      <div className="relative z-10 suggestion-container max-w-2xl mx-auto">
        <ClaimTextarea
          id="claim-input"
          ref={textareaRef}
          aria-label="Claim or statement to verify"
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          placeholder="Type or paste a claim, headline, or forward..."
          rows={2}
          maxLength={300}
          className="border border-line bg-surface shadow-[0_24px_70px_-38px_rgba(0,0,0,0.9)] transition-colors duration-200 focus-within:border-[var(--accent)]/60 focus-within:ring-2 focus-within:ring-[var(--accent)]/10"
          textareaClassName="min-h-[72px] scrollbar-thin pt-4"
          style={{ fontSize: "16px", minHeight: "72px" }}
          footer={
            <div className="mx-4 flex flex-wrap items-center justify-between gap-3 pb-3.5 pt-2 text-xs sm:mx-5 sm:pb-4">
              <div className="flex items-center gap-3">
                <span className="hidden text-fg-muted sm:inline">
                  Ctrl + Enter to check
                </span>
                <div
                  className={
                    query.length >= 300
                      ? "font-semibold text-danger"
                      : query.length >= 270
                      ? "font-medium text-warning"
                      : "text-fg-muted"
                  }
                  aria-live="polite"
                >
                  {query.length}/300
                </div>
              </div>

              <div className="flex items-center gap-2">
                {loading ? (
                  <ButtonBackgroundShine
                    onClick={handleStop}
                    className="min-h-[40px] px-4 font-semibold text-xs sm:text-sm gap-1.5"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <rect x="6" y="6" width="12" height="12" rx="2" />
                    </svg>
                    <span>Stop</span>
                  </ButtonBackgroundShine>
                ) : cooldown > 0 ? (
                  <MovingBorderButton
                    duration={2500}
                    borderRadius="0.75rem"
                    containerClassName="h-10 min-w-[110px]"
                    borderClassName="bg-[radial-gradient(#f59e0b_40%,transparent_60%)]"
                    className="text-xs sm:text-sm font-semibold text-warning bg-surface-2 dark:bg-slate-900 border-warning/40 px-3 cursor-pointer"
                    onClick={() => navigate("/about#usage-limits")}
                    title="Cooldown active. Click to view Usage Limits & Rate Limiting"
                    aria-label={`Please wait ${cooldown} seconds. Click to view Usage Limits & Rate Limiting.`}
                  >
                    <span>Wait {cooldown}s</span>
                  </MovingBorderButton>
                ) : isDailyLimitReached ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate("/about#usage-limits")}
                    className="inline-flex items-center px-4 py-2 rounded-xl bg-surface-2 border border-line text-xs font-semibold text-danger min-h-[40px] hover:border-danger/40 cursor-pointer transition-colors"
                    title="Daily limit reached. Click to view Usage Limits & Rate Limiting"
                  >
                    <span>Daily limit reached</span>
                  </Button>
                ) : (
                  <ShimmerButton
                    onClick={handleVerifyClick}
                    className="h-10 min-h-[40px] text-xs sm:text-sm font-semibold"
                  >
                    <span className="flex items-center gap-2">
                      <span>{isLanding ? "Check it" : "Verify"}</span>
                      <div className="relative h-4 w-4 overflow-hidden flex items-center justify-center">
                        <svg
                          className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.5"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                        </svg>
                      </div>
                    </span>
                  </ShimmerButton>
                )}
              </div>
            </div>
          }
        />

        {/* Suggestion Dropdown */}
        {!loading && showSuggestions && suggestions.length > 0 && (
          <SuggestionDropdown
            suggestions={suggestions}
            onSelect={handleSuggestionClick}
            onSelectSuggestion={handleSuggestionClick}
            visible={showSuggestions}
          />
        )}
      </div>

      {/* 3. Real-Time Verification Progress (Claim & ThoughtLine) */}
      {loading && !result && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Claim display during verification */}
          {submittedQuery && (
            <Card className="p-4 sm:p-5">
              <span className="text-[11px] sm:text-xs font-semibold text-fg-muted uppercase tracking-wider block mb-1">
                You asked:
              </span>
              <p className="font-serif text-lg sm:text-xl font-medium text-fg leading-snug">
                {submittedQuery}
              </p>
            </Card>
          )}

          {/* Thinking / ThoughtLine */}
          <Card className="p-6 space-y-3">
            <ThoughtLine
              working={true}
              steps={steps}
              label="Verifying"
              doneLabel="Verified in"
              glyph="sparkle"
              fontSize={15}
              breathPeriod={1.6}
              breathDepth={0.45}
              settleDuration={300}
              settleBlur={2}
              collapsible
              collapseOnSettle
              showTimer
            />

            {isSlowColdStart && (
              <p className="text-xs text-fg-muted/80 italic pt-2 border-t border-line/60">
                Connecting to verification service. The initial check can take a moment...
              </p>
            )}
          </Card>
        </div>
      )}

      {/* 4. Verdict Card Result */}
      <ResponseCard
        result={result}
        isStopped={isStopped}
        currentQuery={submittedQuery}
        onReverify={handleReverify}
        onCheckAnother={() => {
          setResult(null);
          setIsStopped(false);
          setQuery("");
          setSubmittedQuery("");
          textareaRef.current?.focus();
        }}
      />

      {/* 5. History Slide-Over Drawer */}
      <HistorySheet
        isOpen={historySheetOpen}
        onClose={() => setHistorySheetOpen(false)}
        onSelectHistory={handleSelectHistory}
        refreshTrigger={historyTrigger}
      />
    </div>
  );
}
