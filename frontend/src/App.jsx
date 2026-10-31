import { BrowserRouter, Routes, Route, NavLink, useLocation } from "react-router-dom";
import Home from "./pages/Home";
import Catalogue from "./pages/Catalogue";
import ProductDetail from "./pages/ProductDetail";
import Recommend from "./pages/Recommend";
import About from "./pages/About";
import NotFound from "./pages/NotFound";

function NavItem({ to, children }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `px-3 py-2 rounded-md text-sm font-medium ${
          isActive ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-gray-100"
        }`
      }
    >
      {children}
    </NavLink>
  );
}

function Navbar() {
  const { pathname } = useLocation();
  if (pathname === "/") return null;

  return (
    <nav className="flex gap-2 border-b bg-white px-4 py-3">
      <NavItem to="/catalogue">Catalogue</NavItem>
      <NavItem to="/recommend">AI Recommendation</NavItem>
      <NavItem to="/about">About Us</NavItem>
    </nav>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <div> 
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 py-6">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalogue" element={<Catalogue />} />
            <Route path="/products/:id" element={<ProductDetail />} />
            <Route path="/recommend" element={<Recommend />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}