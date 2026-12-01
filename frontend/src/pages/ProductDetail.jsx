import { Link, useParams } from "react-router-dom";
import useFetch from "../hooks/useFetch";
import usePageTitle from "../hooks/usePageTitle";
import { friendlyError } from "../utils/friendlyError";
import StatusMessage from "../components/StatusMessage";
import ProductImage from "../components/ProductImage";
import { formatPrice } from "../utils/format";

const PRICE_STATUS_LABELS = {
  live: "Live price",
  old: "Old price",
  research_only: "Research only",
  missing: "Price missing",
};

function isValidWebUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function hasValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}

function displayValue(value) {
  return hasValue(value) ? value : "Not available";
}

function formatDate(value) {
  if (!hasValue(value)) return "Collection date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IE", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function RetailerLink({ url, storeName }) {
  if (!isValidWebUrl(url)) {
    return <span className="muted">No valid retailer link available</span>;
  }
  const label = hasValue(storeName) ? storeName : "retailer";
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="store-link"
    >
      View at {label}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

export default function ProductDetail() {
  const params = useParams();
  const id = params.productId ?? params.id;

  const { data, loading, error, errorCode, retry } = useFetch(
    `/api/products/${encodeURIComponent(id)}`
  );

  const product = data?.data ?? null;

  usePageTitle(product?.name ? product.name : "Product");

  const backLink = (
    <Link to="/catalogue" className="store-link mx-6">
      <span aria-hidden="true">← </span>Back to catalogue
    </Link>
  );

  if (loading) {
    return (
      <div className="product-detail-page">
        {backLink}
        <StatusMessage type="loading" message="Loading product..." />
      </div>
    );
  }

  if (errorCode === "PRODUCT_NOT_FOUND" || errorCode === "INVALID_PRODUCT_ID") {
    return (
      <div className="p-6">
        <h1>Product not found</h1>
        <p className="muted">
          The product may have been removed or the address may be incorrect.
        </p>
        <Link to="/catalogue" className="store-link">
          Back to catalogue
        </Link>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="product-detail-page">
        {backLink}
        <StatusMessage
          type="error"
          message={friendlyError(
            errorCode,
            "Product details could not be loaded. Please try again."
          )}
          onRetry={retry}
        />
      </div>
    );
  }

  const name = hasValue(product.name) ? product.name : "Unnamed product";
  const offers = product.offers ?? [];

  // The offer behind the headline price: the cheapest live one. If nothing is
  // live there is no current price, and we fall back to the first listed offer
  // only for its retailer link and date.
  const liveOffer =
    product.cheapestLivePrice !== null && product.cheapestLivePrice !== undefined
      ? offers.find(
          (o) => o.priceStatus === "live" && o.price === product.cheapestLivePrice
        )
      : null;
  const primaryOffer = liveOffer ?? offers[0] ?? null;
  const hasLivePrice = Boolean(liveOffer);

  return (
    <div className="product-detail-page">
      {backLink}

      <h1 className="detail-title">{name}</h1>

      <div className="detail-layout">
        <div className="product-card-img-wrap detail-img">
          <ProductImage product={product} />
        </div>

        <dl className="detail-list">
          <dt>Category</dt>
          <dd>{displayValue(product.category)}</dd>

          <dt>Architecture</dt>
          <dd>{displayValue(product.architecture)}</dd>

          <dt>Specifications</dt>
          <dd className="detail-specs">{displayValue(product.specs)}</dd>

          <dt>Current price</dt>
          <dd className="price">
            {hasLivePrice
              ? formatPrice(product.cheapestLivePrice)
              : "No current live price available"}
          </dd>

          <dt>Retailer</dt>
          <dd>{displayValue(primaryOffer?.storeName)}</dd>

          <dt>Date collected</dt>
          <dd>{formatDate(primaryOffer?.dateCollected)}</dd>
        </dl>
      </div>

      <div className="retailer-section">
        {primaryOffer ? (
          <RetailerLink
            url={primaryOffer.storeUrl}
            storeName={primaryOffer.storeName}
          />
        ) : (
          <p className="muted">No retailer listings are available.</p>
        )}

        <p className="price-disclaimer">
          Prices and stock availability may have changed since the date the
          information was collected. Please check the retailer's website for the
          latest information.
        </p>
      </div>

      {offers.length > 0 && (
        <section aria-labelledby="offers-heading" className="offers-section">
          <h2 id="offers-heading">All saved prices</h2>
          <div className="table-wrap">
            <table className="product-table">
              <caption className="sr-only">All saved prices for {name}</caption>
              <thead>
                <tr>
                  <th scope="col">Retailer</th>
                  <th scope="col">Price</th>
                  <th scope="col">Status</th>
                  <th scope="col">Date collected</th>
                  <th scope="col">Link</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((offer) => (
                  <tr key={offer.id}>
                    <td>{displayValue(offer.storeName)}</td>
                    <td className="price">
                      {offer.price !== null && offer.price !== undefined
                        ? formatPrice(offer.price)
                        : "Not available"}
                    </td>
                    <td>
                      {PRICE_STATUS_LABELS[offer.priceStatus] ?? "Unknown"}
                    </td>
                    <td>{formatDate(offer.dateCollected)}</td>
                    <td>
                      <RetailerLink
                        url={offer.storeUrl}
                        storeName={offer.storeName}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}