import { Link } from "react-router-dom";
import usePageTitle from "../hooks/usePageTitle";

export default function NotFound() {
  usePageTitle("Page not found");

  return (
    <div>
      <h1>Page not found</h1>
      <p className="block-text">
        The page you are looking for does not exist or may have moved.
      </p>
      <Link to="/" className="proceed-button">Back to home</Link>{" "}
      <Link to="/catalogue" className="store-link">Browse the catalogue</Link>
    </div>
  )
}
