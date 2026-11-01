import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div>
      <h1>Page not found</h1>
      <Link to="/" className="proceed-button">Back to home</Link>
    </div>
  )
}