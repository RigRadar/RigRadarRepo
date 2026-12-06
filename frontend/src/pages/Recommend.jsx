import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import usePageTitle from "../hooks/usePageTitle";
import StatusMessage from "../components/StatusMessage";
import { formatPrice } from "../utils/format";
import { CATEGORIES } from "../utils/statisticInfo";

const MAX_REQUEST_LENGTH = 2000;
const MAX_BUDGET = 100000;
const BUDGET_PATTERN = /^\d+(\.\d{1,2})?$/;

const EXAMPLES = [
  "I need a gaming graphics card under €400.",
  "Recommend a CPU for gaming and multitasking.",
  "I want 32GB of RAM for my PC.",
];

// Why the simple price search was used instead of the AI.
const FALLBACK_REASONS = {
  AI_UNAVAILABLE: "The AI service is not available right now.",
  AI_TIMEOUT: "The AI took too long to answer.",
  AI_ERROR: "The AI could not process this request.",
  NO_RECENT_PRICES:
    "None of our saved prices are recent enough for the AI to use.",
};

const ERROR_MESSAGES = {
  INVALID_REQUEST: `Describe what you are looking for, in up to ${MAX_REQUEST_LENGTH} characters.`,
  INVALID_CATEGORY: "That category is not available. Choose one from the list.",
  INVALID_BUDGET: "That budget is not valid. Enter an amount above 0.",
  DATABASE_UNAVAILABLE:
    "Recommendations are temporarily unavailable. Please try again in a moment.",
  default:
    "We could not get a recommendation. Try rewording your request, or try again in a moment.",
};

function checkBudget(value) {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (!BUDGET_PATTERN.test(trimmed) || Number(trimmed) <= 0 || Number(trimmed) > MAX_BUDGET) {
    return `Enter a budget above 0 and up to ${MAX_BUDGET.toLocaleString("en-IE")}, with up to 2 decimal places.`;
  }
  return "";
}

function isValidWebUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Old and research-only prices are always labelled, never shown as live.
function priceText(item) {
  const { price, priceStatus } = item;
  if (price === null || price === undefined) return "Price unavailable";
  const formatted = formatPrice(price);
  if (priceStatus === "live") return formatted;
  if (priceStatus === "old") return `Old price: ${formatted}`;
  if (priceStatus === "research_only") return `Research price: ${formatted}`;
  return "Price unavailable";
}

// The AI sends the budget as an object and the fallback as a number.
function budgetAmount(budget) {
  if (typeof budget === "number") return budget;
  if (budget && typeof budget.amount === "number") return budget.amount;
  return null;
}

function RecommendationCard({ item }) {
  const date = formatDate(item.dateCollected);
  const hasScore =
    typeof item.score === "number" && typeof item.maxScore === "number";

  return (
    <li className="product-card">
      <div className="product-card-body">
        <span className="badge">{item.category}</span>

        <h3 className="product-card-title">
          <Link
            to={`/products/${item.productId}`}
            className="product-card-link"
          >
            {item.name}
          </Link>
        </h3>

        <p className="price">{priceText(item)}</p>

        <p className="product-card-store">
          {item.storeName}
          {" · "}
          {date ? `Price saved ${date}` : "Collection date unavailable"}
        </p>

        {hasScore && (
          <p className="text-sm text-gray-700">
            Match score: {item.score} of {item.maxScore}
          </p>
        )}

        {Array.isArray(item.reasons) && item.reasons.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-gray-700">
            {item.reasons.map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        )}

        {Array.isArray(item.assumptions) && item.assumptions.length > 0 && (
          <div className="text-sm text-gray-700">
            <p className="font-semibold">Assumptions</p>
            <ul className="list-disc pl-5">
              {item.assumptions.map((assumption, i) => <li key={i}>{assumption}</li>)}
            </ul>
          </div>
        )}

        {Array.isArray(item.limitations) && item.limitations.length > 0 && (
          <div className="text-sm text-gray-700">
            <p className="font-semibold">What could not be matched or checked</p>
            <ul className="list-disc pl-5">
              {item.limitations.map((limitation, i) => <li key={i}>{limitation}</li>)}
            </ul>
          </div>
        )}

        {isValidWebUrl(item.storeUrl) ? (
          <a
            href={item.storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="store-link relative z-10"
          >
            View at {item.storeName}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <span className="muted">No link available</span>
        )}
      </div>
    </li>
  );
}

function Results({ data, onRetry }) {
  if (!data) {
    return (
      <StatusMessage
        type="error"
        message={ERROR_MESSAGES.default}
        onRetry={onRetry}
      />
    );
  }

  const recommendations = data.recommendations ?? [];
  const category = data.criteria?.category;
  const budget = budgetAmount(data.criteria?.budget);

  // Questions and "nothing found" are shown as a plain message.
  if (data.status === "clarification_required") {
    return (
      <StatusMessage
        type="empty"
        message={
          data.message ??
          "Tell us which part you are looking for, for example a GPU or a CPU."
        }
      />
    );
  }
  if (data.status !== "matched" || recommendations.length === 0) {
    return (
      <StatusMessage
        type="empty"
        message={
          data.message ??
          "No matching products were found. Try a higher budget or a different part."
        }
      />
    );
  }

  const usedFallback = data.source === "fallback";

  return (
    <section aria-labelledby="results-heading" className="mt-8">
      <h2 id="results-heading" className="text-xl font-semibold mb-2">
        Recommendations
      </h2>

      <p className="sr-only" role="status">
        Found {recommendations.length} recommendation
        {recommendations.length === 1 ? "" : "s"}.
      </p>

      {usedFallback ? (
        <p className="text-sm text-gray-800 mb-2">
          These results come from a simple price search, not the AI.{" "}
          {FALLBACK_REASONS[data.fallbackReason] ?? ""}
        </p>
      ) : (
        <p className="text-sm text-gray-800 mb-2">
          Recommended by AI, using only products saved in our database.
        </p>
      )}

      {(category || budget !== null) && (
        <p className="text-sm text-gray-700 mb-2">
          We understood your request as:
          {category ? ` category ${category}` : ""}
          {category && budget !== null ? "," : ""}
          {budget !== null ? ` budget up to ${formatPrice(budget)}` : ""}.
        </p>
      )}

      {data.message && <p className="text-sm text-gray-800 mb-2">{data.message}</p>}

      <ol className="grid gap-4 sm:grid-cols-2">
        {recommendations.map((item) => (
          <RecommendationCard key={item.productId} item={item} />
        ))}
      </ol>

      <p className="price-disclaimer">
        Prices are saved prices and may have changed. Check the retailer for the
        current price and stock.
      </p>
    </section>
  );
}

export default function Recommend() {
  usePageTitle("AI Recommendation");

  const [prompt, setPrompt] = useState("");
  const [category, setCategory] = useState("");
  const [budget, setBudget] = useState("");
  const [state, setState] = useState({ phase: "idle", data: null, errorCode: null });
  const abortRef = useRef(null);

  // Cancel a request that is still running when the user leaves the page.
  useEffect(() => () => abortRef.current?.abort(), []);

  const budgetError = checkBudget(budget);
  const canSubmit =
    prompt.trim() !== "" && !budgetError && state.phase !== "loading";

  const submit = async () => {
    if (prompt.trim() === "" || budgetError || state.phase === "loading") return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const body = { request: prompt.trim() };
    if (category) body.category = category;
    if (budget.trim() !== "") body.budget = Number(budget.trim());

    setState({ phase: "loading", data: null, errorCode: null });

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => null);

      if (!res.ok || !json?.data) {
        setState({
          phase: "error",
          data: null,
          errorCode: json?.error?.code ?? "UNKNOWN",
        });
        return;
      }
      setState({ phase: "done", data: json.data, errorCode: null });
    } catch (err) {
      if (err.name === "AbortError") return;
      setState({ phase: "error", data: null, errorCode: "NETWORK" });
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submit();
  };

  const chooseExample = (text) => {
    setPrompt(text);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      <div className="text-center mb-8">
        <h1 className="text-3xl font-bold mb-3">
          AI Recommendation
        </h1>

        <p className="text-gray-600">
          Tell us what PC components you need, and let AI
          help you find suitable options.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="w-full">
        <label
          htmlFor="recommendation-prompt"
          className="block text-sm font-medium mb-2"
        >
          What are you looking for?
        </label>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            id="recommendation-prompt"
            type="text"
            value={prompt}
            maxLength={MAX_REQUEST_LENGTH}
            autoComplete="off"
            aria-describedby="recommendation-help"
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. I need a gaming GPU under €400"
            className="flex-1 min-w-0 border border-gray-400 rounded-lg px-4 py-3 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <button
            type="submit"
            disabled={!canSubmit}
            className="px-6 py-3 min-h-[44px] rounded-lg bg-blue-700 text-white font-medium hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Get recommendation
          </button>
        </div>

        <p id="recommendation-help" className="mt-2 text-sm text-gray-600">
          Describe the part, what you will use it for and your budget.
        </p>

        <div className="grid gap-4 sm:grid-cols-2 mt-4">
          <div className="filter-group">
            <label htmlFor="recommend-category">Category (optional)</label>
            <select
              id="recommend-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Let the AI decide</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-group">
            <label htmlFor="recommend-budget">Maximum budget in € (optional)</label>
            <input
              id="recommend-budget"
              type="number"
              min="0"
              step="0.01"
              value={budget}
              aria-invalid={budgetError ? "true" : undefined}
              aria-describedby={budgetError ? "recommend-budget-error" : undefined}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>

          {budgetError && (
            <p id="recommend-budget-error" role="alert" className="field-error">
              {budgetError}
            </p>
          )}
        </div>
      </form>

      {state.phase === "idle" && (
        <div className="mt-6 text-sm text-gray-600">
          <p className="font-medium mb-2">
            Example searches (select one to use it):
          </p>
          <ul className="list-disc pl-5 space-y-1">
            {EXAMPLES.map((text) => (
              <li key={text}>
                <button
                  type="button"
                  onClick={() => chooseExample(text)}
                  className="text-left text-blue-800 underline hover:text-blue-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6">
        {state.phase === "loading" && (
          <StatusMessage
            type="loading"
            message="Finding recommendations. This can take up to 20 seconds..."
          />
        )}

        {state.phase === "error" && (
          <StatusMessage
            type="error"
            message={ERROR_MESSAGES[state.errorCode] ?? ERROR_MESSAGES.default}
            onRetry={submit}
          />
        )}

        {state.phase === "done" && (
          <Results data={state.data} onRetry={submit} />
        )}
      </div>
    </div>
  );
}
