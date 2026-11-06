import { Link } from "react-router-dom";
import { formatPrice, formatRating } from "../utils/format";

export default function ProductCard({ product }) {
  const { id, name, category, store_name, price, avg_rating, image_url, store_link, specs } = product;

  return (
    <article className="product-card">
      <div className="product-card-img-wrap">
        {image_url ? (
          <img src={image_url} alt={name} loading="lazy" className="product-card-img" />
        ) : (
          <span className="muted">No image</span>
        )}
      </div>

      <div className="product-card-body">
        <span className="badge">{category}</span>
        <h2 className="product-card-title">
          <Link to={`/products/${id}`} className="product-card-link">
            {name}
          </Link>
        </h2>
        {specs && <p className="product-card-specs">{specs}</p>}

        <p className="product-card-store">
          {store_name} · {formatRating(avg_rating)}
        </p>
        <p className="price">{formatPrice(price)}</p>

        {store_link ? (
          <a
            href={store_link}
            target="_blank"
            rel="noopener noreferrer"
            className="store-link relative z-10"
          >
            View at {store_name}
          </a>
        ) : (
          <span className="muted">No link available</span>
        )}
      </div>
    </article>
  );
}