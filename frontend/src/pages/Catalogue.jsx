import { useState } from "react";
import useFetch from "../hooks/useFetch";
import StatusMessage from "../components/StatusMessage";
import ProductCard from "../components/ProductCard";
import ProductTable from "../components/ProductTable";

const PAGE_SIZE = 20;

export default function Catalogue() {
  const [view, setView] = useState("cards");
  const [page, setPage] = useState(1);

  const { data, loading, error, retry } = useFetch(
    `/api/products?page=${page}&pageSize=${PAGE_SIZE}`
  );

  const products = data?.data ?? [];

  return (
    <div>
      <div className="catalogue-header">
        <h1>Catalogue</h1>
        <div className="view-toggle" role="group" aria-label="Choose view">
          <button className="toggle-btn" aria-pressed={view === "cards"} onClick={() => setView("cards")}>
            Cards
          </button>
          <button className="toggle-btn" aria-pressed={view === "table"} onClick={() => setView("table")}>
            Table
          </button>
        </div>
      </div>

      {loading && <StatusMessage type="loading" message="Loading products..." />}

      {!loading && error && (
        <StatusMessage type="error" message={error} onRetry={retry} />
      )}

      {!loading && !error && products.length === 0 && (
        <StatusMessage type="empty" message="No products found." />
      )}

      {!loading && !error && products.length > 0 && (
        <>
          {view === "cards" ? (
            <div className="product-grid">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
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