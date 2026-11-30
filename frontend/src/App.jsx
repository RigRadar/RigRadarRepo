import { BrowserRouter, Routes, Route, NavLink, useLocation } from "react-router-dom";
import Home from "./pages/Home";
import Catalogue from "./pages/Catalogue";
import ProductDetail from "./pages/ProductDetail";
import Recommend from "./pages/Recommend";
import About from "./pages/About";
import Statistics from "./pages/Statistics";
import NotFound from "./pages/NotFound";

function NavItem({ to, children }) {
  return (
    <NavLink to={to} className="nav-link">
      {children}
    </NavLink>
  );
}

function Navbar() {
  const { pathname } = useLocation();
  if (pathname === "/") return null;

  return (
    <nav className="navbar">
      <NavItem to="/catalogue">Catalogue</NavItem>
      <NavItem to="/recommend">AI Recommendation</NavItem>
      <NavItem to="/statistics">Statistics</NavItem>
      <NavItem to="/about">About Us</NavItem>
    </nav>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div>
        <Navbar />
        <main className="page-container">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalogue" element={<Catalogue />} />
            <Route path="/products/:id" element={<ProductDetail />} />
            <Route path="/recommend" element={<Recommend />} />
            <Route path="/statistics" element={<Statistics />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}