import { useEffect, useRef } from "react";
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
    <nav className="navbar" aria-label="Main">
      <NavItem to="/catalogue">Catalogue</NavItem>
      <NavItem to="/recommend">AI Recommendation</NavItem>
      <NavItem to="/statistics">Statistics</NavItem>
      <NavItem to="/about">About Us</NavItem>
      <NavItem to="/">Home</NavItem>
    </nav>
  );
}

// Moves focus to the main content when the user goes to a different page, so
// keyboard and screen reader users start at the top of the new page.
function Main({ children }) {
  const { pathname } = useLocation();
  const mainRef = useRef(null);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false; // leave the skip link as the first Tab stop on load
      return;
    }
    mainRef.current?.focus();
  }, [pathname]);

  return (
    <main
      id="main"
      ref={mainRef}
      tabIndex={-1}
      className="page-container"
      style={{ outline: "none" }}
    >
      {children}
    </main>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div>
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <Navbar />
        <Main>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalogue" element={<Catalogue />} />
            <Route path="/products/:id" element={<ProductDetail />} />
            <Route path="/recommend" element={<Recommend />} />
            <Route path="/statistics" element={<Statistics />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Main>
      </div>
    </BrowserRouter>
  );
}