import { Link, useParams } from "react-router-dom";
import { sampleProducts } from "../data/sampleProducts";
import { formatPrice, formatRating } from "../utils/format";

export default function ProductDetail() {
  const { id } = useParams();
  const product = sampleProducts.find((p) => p.id === Number(id));

  if (!product) {
    return (
      <div>
        <h1>Product not found</h1>
        <Link to="/catalogue" className="store-link">
          Back to catalogue
        </Link>
      </div>
    );
  }

  const { name, category, architecture, specs, store_name, price, avg_rating, image_url, store_link } = product;

  return (
    <div>
      <Link to="/catalogue" className="store-link mx-6">
        ← Back to catalogue
      </Link>
      <h1>{name}</h1>

      <div className="detail-layout">
        <div className="product-card-img-wrap detail-img">
          {image_url ? (
            <img src={image_url} alt={name} className="product-card-img" />
          ) : (
            <span className="muted">No image</span>
          )}
        </div>

        <dl className="detail-list">
          <dt>Category</dt>
          <dd>{category}</dd>
          <dt>Architecture</dt>
          <dd>{architecture}</dd>
          <dt>Specs</dt>
          <dd>{specs || "Not listed"}</dd>
          <dt>Store</dt>
          <dd>{store_name}</dd>
          <dt>Price</dt>
          <dd className="price">{formatPrice(price)}</dd>
          <dt>Rating</dt>
          <dd>{formatRating(avg_rating)}</dd>
        </dl>
      </div>

      {store_link ? (
        <a href={store_link} target="_blank" rel="noopener noreferrer" className="proceed-button inline-block">
          View at {store_name}
        </a>
      ) : (
        <p className="muted mx-6">No store link available</p>
      )}
    </div>
  );
}