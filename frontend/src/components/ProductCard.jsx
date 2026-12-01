import { Link } from "react-router-dom";
import { formatPrice, formatRating } from "../utils/format";
import ProductImage from "./ProductImage";

export default function ProductCard({ product }) {
  const {
    productId,
    name,
    category,
    storeName,
    price,
    priceStatus,
    avgRating,
    storeUrl,
    specs,
  } = product;

  const renderPrice = () => {
    if (priceStatus === "live" && price !== null) {
      return formatPrice(price);
    }

    if (priceStatus === "old" && price !== null) {
      return `Old price: ${formatPrice(price)}`;
    }

    if (priceStatus === "research_only" && price !== null) {
      return `Research price: ${formatPrice(price)}`;
    }

    return "Price unavailable";
  };

  return (
    <article className="product-card">
      <div className="product-card-img-wrap">
        <ProductImage product={product} lazy />
      </div>

      <div className="product-card-body">
        <span className="badge">{category}</span>

        <h2 className="product-card-title">
          <Link
            to={`/products/${productId}`}
            className="product-card-link"
          >
            {name}
          </Link>
        </h2>

        {specs && (
          <p className="product-card-specs">
            {specs}
          </p>
        )}

        <p className="product-card-store">
          {storeName}
          {avgRating !== null && avgRating !== undefined &&
            ` · ${formatRating(avgRating)}`}
        </p>

        <p className="price">
          {renderPrice()}
        </p>

        {storeUrl ? (
          <a
            href={storeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="store-link relative z-10"
          >
            View at {storeName}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : (
          <span className="muted">
            No link available
          </span>
        )}
      </div>
    </article>
  );
}