import { Link } from "react-router-dom";

export default function Home() {
  
  return (
    <div>
      <h1>Welcome to RigRadar!</h1>
      <Link to="/catalogue">Proceed</Link>
    </div>
  )
}