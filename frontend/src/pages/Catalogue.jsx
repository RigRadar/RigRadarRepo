import { useState } from "react";

import useFetch from "../hooks/useFetch";
import usePageTitle from "../hooks/usePageTitle";
import StatusMessage from "../components/StatusMessage";
import ProductCard from "../components/ProductCard";
import ProductTable from "../components/ProductTable";
import { friendlyError } from "../utils/friendlyError";

const PAGE_SIZE = 20;
const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/;

const INITIAL_FILTERS = {
  search: "",
  category: "",
  minPrice: "",
  maxPrice: "",
  priceStatus: "",
  sort: "",
};

const categories = [
  "CPU",
  "GPU",
  "RAM",
  "Motherboard",
  "PSU",
  "Wi-Fi Card",
  "CPU Cooler",
  "Case",
  "SSD",
  "Case Fan",
];

const FILTER_LABELS = {
  search: "Search",
  category: "Category",
  minPrice: "Minimum price",
  maxPrice: "Maximum price",
  priceStatus: "Price status",
  sort: "Sort",
};

// Readable text for values that the API sends as codes.
const VALUE_LABELS = {
  priceStatus: {
    live: "Live",
    old: "Old",
    research_only: "Research only",
    missing: "Missing",
  },
  sort: {
    price_asc: "Price: low to high",
    price_desc: "Price: high to low",
    name: "Name",
  },
};

function filterValueText(key, value) {
  const trimmed = value.trim();
  if (key === "minPrice" || key === "maxPrice") return `€${trimmed}`;
  return VALUE_LABELS[key]?.[trimmed] ?? trimmed;
}

// Catches a bad budget in the form, so the user gets a clear message instead
// of a server error.
function checkBudget(minPrice, maxPrice) {
  const min = minPrice.trim();
  const max = maxPrice.trim();

  if ((min && !PRICE_PATTERN.test(min)) || (max && !PRICE_PATTERN.test(max))) {
    return "Enter budgets as numbers of 0 or more, with up to 2 decimal places.";
  }
  if (min && max && Number(min) > Number(max)) {
    return "The minimum budget cannot be higher than the maximum budget.";
  }
  return "";
}

export default function Catalogue() {
  usePageTitle("Catalogue");

  const [view, setView] = useState("cards");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(INITIAL_FILTERS);

  const budgetError = checkBudget(filters.minPrice, filters.maxPrice);

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });

  Object.entries(filters).forEach(([key, value]) => {
    const isBudget = key === "minPrice" || key === "maxPrice";
    if (isBudget && budgetError) return; // do not send a budget we know is wrong
    if (value.trim() !== "") {
      params.set(key, value.trim());
    }
  });

  const { data, loading, error, errorCode, retry } = useFetch(
    `/api/products?${params.toString()}`
  );

  const products = data?.data ?? [];

  const updateFilter = (name, value) => {
    setFilters((previous) => ({
      ...previous,
      [name]: value,
    }));
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  };

  const activeFilters = Object.entries(filters).filter(
    ([, value]) => value.trim() !== ""
  );

  const removeFilter = (name) => {
    updateFilter(name, "");
  };

  const goToPage = (nextPage) => {
    setPage(nextPage);
    window.scrollTo({ top: 0 });
  };

  const hasResults = !loading && !error && products.length > 0;
  const firstShown = hasResults ? (data.page - 1) * data.pageSize + 1 : 0;
  const lastShown = hasResults ? firstShown + products.length - 1 : 0;

  return (
    <div>
      <div className="catalogue-header">
        <h1>Catalogue</h1>

        <div className="view-toggle" role="group" aria-label="Choose view">
          <button
            type="button"
            className="toggle-btn"
            aria-pressed={view === "cards"}
            onClick={() => setView("cards")}
          >
            Cards
          </button>

          <button
            type="button"
            className="toggle-btn"
            aria-pressed={view === "table"}
            onClick={() => setView("table")}
          >
            Table
          </button>
        </div>
      </div>

      {/* Search and filters */}
      <section className="catalogue-filters" aria-label="Catalogue filters">
        <div className="filter-group">
          <label htmlFor="catalogue-search">Search products</label>
          <input
            id="catalogue-search"
            type="search"
            placeholder="Search by product name..."
            value={filters.search}
            onChange={(e) => updateFilter("search", e.target.value)}
          />
        </div>

        <div className="filter-group">
          <label htmlFor="category-filter">Category</label>

          <select
            id="category-filter"
            value={filters.category}
            onChange={(e) => updateFilter("category", e.target.value)}
          >
            <option value="">All categories</option>

            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="min-price">Minimum budget (€)</label>
          <input
            id="min-price"
            type="number"
            min="0"
            step="0.01"
            placeholder="Minimum price"
            value={filters.minPrice}
            aria-invalid={budgetError ? "true" : undefined}
            aria-describedby={budgetError ? "budget-error" : undefined}
            onChange={(e) => updateFilter("minPrice", e.target.value)}
          />
        </div>

        <div className="filter-group">
          <label htmlFor="max-price">Maximum budget (€)</label>
          <input
            id="max-price"
            type="number"
            min="0"
            step="0.01"
            placeholder="Maximum price"
            value={filters.maxPrice}
            aria-invalid={budgetError ? "true" : undefined}
            aria-describedby={budgetError ? "budget-error" : undefined}
            onChange={(e) => updateFilter("maxPrice", e.target.value)}
          />
        </div>

        <div className="filter-group">
          <label htmlFor="price-status">Price status</label>
          <select
            id="price-status"
            value={filters.priceStatus}
            onChange={(e) => updateFilter("priceStatus", e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="live">Live</option>
            <option value="old">Old</option>
            <option value="research_only">Research only</option>
            <option value="missing">Missing</option>
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="catalogue-sort">Sort by</label>
          <select
            id="catalogue-sort"
            value={filters.sort}
            onChange={(e) => updateFilter("sort", e.target.value)}
          >
            <option value="">Default</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="name">Name</option>
          </select>
        </div>

        {budgetError && (
          <p id="budget-error" role="alert" className="field-error">
            {budgetError} The budget filter is not applied until this is fixed.
          </p>
        )}
      </section>

      {/* Active filters */}
      {activeFilters.length > 0 && (
        <div className="active-filters" role="group" aria-label="Active filters">
          <span>Active filters:</span>

          {activeFilters.map(([key, value]) => (
            <button
              key={key}
              type="button"
              className="filter-chip"
              onClick={() => removeFilter(key)}
              aria-label={`Remove filter ${FILTER_LABELS[key]}: ${filterValueText(key, value)}`}
            >
              {FILTER_LABELS[key]}: {filterValueText(key, value)}
              <span aria-hidden="true"> ×</span>
            </button>
          ))}

          <button
            type="button"
            className="clear-filters-btn"
            onClick={clearFilters}
          >
            Clear all filters
          </button>
        </div>
      )}

      {/* Announced to screen readers whenever the results change */}
      <p className="muted results-summary" role="status">
        {hasResults
          ? `Showing ${firstShown} to ${lastShown} of ${data.total} listings.`
          : ""}
      </p>

      {loading && (
        <StatusMessage
          type="loading"
          message="Loading products..."
        />
      )}

      {!loading && error && (
        <StatusMessage
          type="error"
          message={friendlyError(errorCode)}
          onRetry={retry}
        />
      )}

      {!loading && !error && products.length === 0 && (
        <StatusMessage
          type="empty"
          message={
            activeFilters.length > 0
              ? "No products match your search or filters. Try changing or clearing your filters."
              : "No products found."
          }
        />
      )}

      {hasResults && (
        <>
          {view === "cards" ? (
            <div className="product-grid">
              {products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                />
              ))}
            </div>
          ) : (
            <ProductTable products={products} />
          )}

          <nav className="pagination" aria-label="Pagination">
            <button
              type="button"
              className="toggle-btn"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
            >
              Previous
            </button>

            <span className="text-sm text-gray-600">
              Page {data.page} of {data.totalPages}
            </span>

            <button
              type="button"
              className="toggle-btn"
              disabled={page >= data.totalPages}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </div>
  );
}
