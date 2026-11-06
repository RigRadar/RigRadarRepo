import { Link, useNavigate } from "react-router-dom";
import { formatPrice, formatRating } from "../utils/format";

export default function ProductTable({ products }) {
  const navigate = useNavigate();

  return (
    <div className="table-wrap">
      <table className="product-table">
        <thead>
          <tr>
            <th>Product</th>
            <th>Category</th>
            <th>Store</th>
            <th>Price</th>
            <th>Rating</th>
            <th>Link</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr
              key={p.id}
              className="product-row"
              onClick={() => navigate(`/products/${p.id}`)}
            >
              <td className="font-medium">
                <Link to={`/products/${p.id}`} className="product-card-link-plain">
                  {p.name}
                </Link>
              </td>
              <td>{p.category}</td>
              <td>{p.store_name}</td>
              <td className="price">{formatPrice(p.price)}</td>
              <td>{formatRating(p.avg_rating)}</td>
              <td>
                {p.store_link ? (
                  <a
                    href={p.store_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="store-link"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Here
                  </a>
                ) : (
                  <span className="muted">None</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}