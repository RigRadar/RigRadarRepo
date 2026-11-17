
import { useState } from "react";

import useFetch from "../hooks/useFetch";
import StatusMessage from "../components/StatusMessage";
import ProductCard from "../components/ProductCard";
import ProductTable from "../components/ProductTable";

const PAGE_SIZE = 20;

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

export default function Catalogue() {
  const [view, setView] = useState("cards");
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(INITIAL_FILTERS);

  const params = new URLSearchParams({
    page: String(page),
    pageSize: String(PAGE_SIZE),
  });

  Object.entries(filters).forEach(([key, value]) => {
    if (value.trim() !== "") {
      params.set(key, value.trim());
    }
  });

  const { data, loading, error, retry } = useFetch(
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

  const filterLabels = {
    search: "Search",
    category: "Category",
    minPrice: "Minimum price",
    maxPrice: "Maximum price",
    priceStatus: "Price status",
    sort: "Sort",
  };

  return (
    <div>
      <div className="catalogue-header">
        <h1>Catalogue</h1>

        <div className="view-toggle" role="group" aria-label="Choose view">
          <button
            className="toggle-btn"
            aria-pressed={view === "cards"}
            onClick={() => setView("cards")}
          >
            Cards
          </button>

          <button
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
      </section>

      {/* Active filters */}
      {activeFilters.length > 0 && (
        <div className="active-filters" aria-label="Active filters">
          <span>Active filters:</span>

          {activeFilters.map(([key, value]) => (
            <button
              key={key}
              type="button"
              className="filter-chip"
              onClick={() => removeFilter(key)}
              aria-label={`Remove ${filterLabels[key]} filter`}
            >
              {filterLabels[key]}: {value}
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

      {loading && (
        <StatusMessage
          type="loading"
          message="Loading products..."
        />
      )}

      {!loading && error && (
        <StatusMessage
          type="error"
          message={error}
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

      {!loading && !error && products.length > 0 && (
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

          <div className="pagination">
            <button
              className="toggle-btn"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>

            <span className="text-sm text-gray-600">
              Page {data.page} of {data.totalPages}
            </span>

            <button
              className="toggle-btn"
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  );
}
