import { useState } from "react";
import { sampleProducts } from "../data/sampleProducts";
import ProductCard from "../components/ProductCard";
import ProductTable from "../components/ProductTable";

export default function Catalogue() {
  const [view, setView] = useState("cards"); // "cards" | "table"
  const products = sampleProducts; // later: data from the API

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

      {view === "cards" ? (
        <div className="product-grid">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <ProductTable products={products} />
      )}
    </div>
  );
}