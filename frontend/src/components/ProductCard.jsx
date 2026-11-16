
import { useState } from "react";
import { Link } from "react-router-dom";
import { formatPrice, formatRating } from "../utils/format";

export default function ProductCard({ product }) {
  const [imageFailed, setImageFailed] = useState(false);

  const {
    productId,
    name,
    category,
    storeName,
    price,
    priceStatus,
    avgRating,
    imageUrl,
    storeUrl,
    specs,
  } = product;

  const hasImage = imageUrl && !imageFailed;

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
        {hasImage ? (
          <img
            src={imageUrl}
            alt={name}
            loading="lazy"
            className="product-card-img"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <span
            className="muted"
            role="img"
            aria-label="No image is available"
          >
            No image available
          </span>
        )}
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
