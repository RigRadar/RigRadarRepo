import { Link } from "react-router-dom";
import usePageTitle from "../hooks/usePageTitle";

export default function Home() {
  usePageTitle("Home");

  return (
    <div>
      <h1>Welcome to RigRadar!</h1>
      <p className="block-text">
        Find and compare PC components across retailers, then open a product to
        see its specifications, price and where the price came from.
      </p>
      <Link to="/catalogue" className="proceed-button">Browse the catalogue</Link>
    </div>
  )
}
