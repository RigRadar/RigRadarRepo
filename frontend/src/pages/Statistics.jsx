import { useState } from "react";
import useFetch from "../hooks/useFetch";
import usePageTitle from "../hooks/usePageTitle";
import StatusMessage from "../components/StatusMessage";
import StatisticChart from "../components/StatisticChart";
import StatisticTable from "../components/StatisticTable";
import { CATEGORIES, MIN_PRODUCTS, infoFor } from "../utils/statisticInfo";

const ERROR_MESSAGES = {
    DATABASE_UNAVAILABLE: "Statistics are temporarily unavailable. Please try again in a moment.",
    INVALID_FILTER: "Those filters are not valid. Clear them and try again.",
    UNKNOWN_STATISTIC: "This statistic is no longer available. Choose another one.",
    default: "The statistics could not be loaded. Please try again.",
};

function errorMessage(code) {
    return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.default;
}

// The list endpoint says which filters each statistic accepts. Accept either
// ["category", "search"] or { category: [...], search: ... }.
function filterNames(filters) {
    if (Array.isArray(filters)) {
        return filters.map((f) => (typeof f === "string" ? f : f?.name)).filter(Boolean);
    }
    if (filters && typeof filters === "object") return Object.keys(filters);
    return [];
}

function pointCount(stat) {
    const { chartType, data } = stat;
    if (!data) return 0;
    if (chartType === "bar") return data.labels?.length ?? 0;
    if (chartType === "histogram") {
        return (data.bins ?? []).reduce((sum, b) => sum + (b.count ?? 0), 0);
    }
    if (chartType === "scatter") return data.points?.length ?? 0;
    return 0;
}

function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleDateString("en-IE", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
    });
}

// Everything for one statistic. It is remounted (via key) when the user picks
// a different statistic, so filters and the old chart reset automatically.
function StatisticView({ statistic }) {
    const info = infoFor(statistic.id);
    const names = filterNames(statistic.filters);
    const hasCategory = names.includes("category");
    const hasSearch = names.includes("search");
    const defaultCategory = info.defaultCategory ?? "";
    const categoryOptions = info.categoryOptions ?? CATEGORIES;

    const [category, setCategory] = useState(defaultCategory);
    const [searchDraft, setSearchDraft] = useState("");
    const [search, setSearch] = useState("");

    const params = new URLSearchParams();
    if (hasCategory && category) params.set("category", category);
    if (hasSearch && search) params.set("search", search);
    const query = params.toString();

    const { data, loading, error, errorCode, retry } = useFetch(
        `/api/statistics/${encodeURIComponent(statistic.id)}${query ? `?${query}` : ""}`
    );

    const stat = data?.data ?? null;
    const filtersChanged = category !== defaultCategory || search !== "";

    const clearFilters = () => {
        setCategory(defaultCategory);
        setSearch("");
        setSearchDraft("");
    };

    let body;
    if (loading) {
        body = <StatusMessage type="loading" message="Building the chart from the latest data..." />;
    } else if (error || !stat) {
        body = (
        <StatusMessage type="error" message={errorMessage(errorCode)} onRetry={retry} />
        );
    } else {
        const count = typeof stat.n === "number" ? stat.n : pointCount(stat);
        const date = stat.dateCollected ? formatDate(stat.dateCollected) : null;

        if (count === 0 || pointCount(stat) === 0) {
        body = (
            <StatusMessage
            type="empty"
            message="There is no data for this statistic with the current filters. Try clearing them."
            />
        );
        } else if (count < MIN_PRODUCTS) {
        body = (
            <StatusMessage
            type="empty"
            message={`There is too little data to draw a useful chart (${count} product${count === 1 ? "" : "s"}). Try a wider selection.`}
            />
        );
        } else {
        body = (
            <figure className="stats-figure">
            <h2 className="stats-chart-title">{stat.title}</h2>
            {info.explanation && <p>{info.explanation}</p>}

            <StatisticChart stat={stat} />

            {stat.summary && <p className="stats-summary">{stat.summary}</p>}

            <p className="muted">
                Based on {count} product{count === 1 ? "" : "s"}.{" "}
                {date ? `Data collected: ${date}.` : "Collection date unavailable."}
            </p>
            <p className="price-disclaimer">
                These figures use the latest saved price for each product, whatever its
                status. Saved prices can be out of date, so they are not live prices.
            </p>

            <StatisticTable stat={stat} />
            </figure>
        );
        }
    }

    // One short sentence for screen readers. The whole chart is not announced.
    const statCount = stat ? (typeof stat.n === "number" ? stat.n : pointCount(stat)) : 0;
    // Loading, empty and error cases are already announced by StatusMessage,
    // so this only announces a chart that loaded successfully.
    const chartReady =
        !loading && !error && stat && statCount >= MIN_PRODUCTS && pointCount(stat) > 0;
    const status = chartReady
        ? `${stat.title} chart loaded, based on ${statCount} product${statCount === 1 ? "" : "s"}.`
        : "";

    return (
        <div>

        {(hasCategory || hasSearch) && (
            <form
                className="catalogue-filters"
                onSubmit={(e) => {
                e.preventDefault();
                setSearch(searchDraft.trim());
                }}
            >
                {hasCategory && (
                <div className="filter-group">
                    <label htmlFor="stats-category">Category</label>
                    <select
                    id="stats-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    >
                    {!info.defaultCategory && <option value="">All categories</option>}
                    {categoryOptions.map((c) => (
                        <option key={c} value={c}>
                        {c}
                        </option>
                    ))}
                    </select>
                </div>
                )}

                {hasSearch && (
                <div className="filter-group">
                    <label htmlFor="stats-search">Product name contains</label>
                    <input
                    id="stats-search"
                    type="search"
                    placeholder="Search by product name..."
                    value={searchDraft}
                    maxLength={100}
                    onChange={(e) => setSearchDraft(e.target.value)}
                    />
                </div>
                )}

                {hasSearch && (
                <div className="filter-group justify-end">
                    <button type="submit" className="toggle-btn rounded-md border border-gray-500 w-fit">
                    Apply search
                    </button>
                </div>
                )}
            </form>
            )}

            {filtersChanged && (
            <div className="active-filters" role="group" aria-label="Active filters">
                <span>Active filters:</span>

                {category !== defaultCategory && (
                <button
                    type="button"
                    className="filter-chip"
                    onClick={() => setCategory(defaultCategory)}
                    aria-label={`Remove filter Category: ${category || "All"}`}
                >
                    Category: {category || "All"}
                    <span aria-hidden="true"> ×</span>
                </button>
                )}

                {search && (
                <button
                    type="button"
                    className="filter-chip"
                    onClick={() => {
                    setSearch("");
                    setSearchDraft("");
                    }}
                    aria-label={`Remove filter Search: ${search}`}
                >
                    Search: {search}
                    <span aria-hidden="true"> ×</span>
                </button>
                )}

                <button type="button" className="clear-filters-btn" onClick={clearFilters}>
                Clear all filters
                </button>
            </div>
            )}

        <p role="status" className="sr-only">{status}</p>

        {body}
        </div>
    );
}

export default function Statistics() {
    const list = useFetch("/api/statistics");
    const [selectedId, setSelectedId] = useState(null);

    const statistics = list.data?.data ?? [];
    const selected =
        statistics.find((s) => s.id === selectedId) ?? statistics[0] ?? null;

    usePageTitle(selected ? `Statistics: ${selected.title}` : "Statistics");

    let content;
    if (list.loading) {
        content = <StatusMessage type="loading" message="Loading statistics..." />;
    } else if (list.error) {
        content = (
        <StatusMessage
            type="error"
            message={errorMessage(list.errorCode)}
            onRetry={list.retry}
        />
        );
    } else if (statistics.length === 0) {
        content = <StatusMessage type="empty" message="No statistics are available yet." />;
    } else {
        content = (
        <>
            <div className="stats-picker" role="group" aria-label="Choose a statistic">
            {statistics.map((s) => {
                const info = infoFor(s.id);
                const active = selected?.id === s.id;
                return (
                <button
                    key={s.id}
                    type="button"
                    className="stats-option"
                    aria-pressed={active}
                    onClick={() => setSelectedId(s.id)}
                >
                    <span className="stats-option-title">{s.title}</span>
                    {info.description && (
                    <span className="stats-option-desc">{info.description}</span>
                    )}
                </button>
                );
            })}
            </div>

            {selected && <StatisticView key={selected.id} statistic={selected} />}
        </>
        );
    }

    return (
        <div className="stats-page">
        <h1>Statistics</h1>
        <p className="muted">
            Pick a statistic to see it drawn from the data saved in the database.
        </p>
        {content}
        </div>
    );
}