
import { Link, useNavigate } from "react-router-dom";
import { formatPrice, formatRating } from "../utils/format";

export default function ProductTable({ products }) {
  const navigate = useNavigate();

  const getPrice = (product) => {
    const { price, priceStatus } = product;

    if (price === null || price === undefined) {
      return "Price unavailable";
    }

    const formatted = formatPrice(price);

    switch (priceStatus) {
      case "live":
        return formatted;
      case "old":
        return `Old: ${formatted}`;
      case "research_only":
        return `Research: ${formatted}`;
      case "missing":
      default:
        return "Price unavailable";
    }
  };

  return (
    <div className="table-wrap">
      <table className="product-table">
        <caption className="sr-only">Product listings</caption>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Category</th>
            <th scope="col">Store</th>
            <th scope="col">Price</th>
            <th scope="col">Rating</th>
            <th scope="col">Retailer link</th>
          </tr>
        </thead>

        <tbody>
          {products.map((p) => (
            <tr
              key={p.id}
              className="product-row"
              onClick={() => navigate(`/products/${p.productId}`)}
            >
              <td className="font-medium">
                <Link
                  to={`/products/${p.productId}`}
                  className="product-card-link-plain"
                  onClick={(e) => e.stopPropagation()}
                >
                  {p.name}
                </Link>
              </td>

              <td>{p.category}</td>
              <td>{p.storeName}</td>

              <td className="price">
                {getPrice(p)}
              </td>

              <td>
                {p.avgRating !== null && p.avgRating !== undefined
                  ? formatRating(p.avgRating)
                  : "Not rated"}
              </td>

              <td>
                {p.storeUrl ? (
                  <a
                    href={p.storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="store-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    View at {p.storeName}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  <span className="muted">No link available</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
