import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import fibBadge from "@/assets/fib-badge.png";

const navLinks = [
  { label: "Home", path: "/" },
  { label: "About", path: "/about" },
  { label: "Chain of Command", path: "/chain-of-command" },
  { label: "Media", path: "/media" },
  { label: "Join FIB", path: "/join" },
  { label: "2nd Dep", path: "/2nd-dep" },
  { label: "High Command Info", path: "/high-command-info" },
  { label: "Task Logs", path: "/task-logs" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 border-b border-gold bg-background/90 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <Link to="/" className="flex items-center gap-3">
          <img src={fibBadge} alt="FIB Badge" className="h-10 w-10 object-contain" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-widest text-primary">FIB</span>
            <span className="text-[10px] tracking-wider text-muted-foreground">PARADISE STATE RP</span>
          </div>
        </Link>

        {/* Desktop */}
        <div className="hidden lg:flex items-center gap-5">
          {navLinks.map((l) => (
            <Link
              key={l.path}
              to={l.path}
              className={`text-sm font-medium tracking-wide transition-colors hover:text-primary ${
                pathname === l.path ? "text-primary" : "text-foreground/70"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </div>

        {/* Mobile toggle */}
        <button aria-label="Toggle navigation" className="lg:hidden text-foreground" onClick={() => setOpen(!open)}>
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {/* Mobile menu */}
      {open && (
        <div className="lg:hidden border-t border-gold bg-background/95 backdrop-blur-md">
          {navLinks.map((l) => (
            <Link
              key={l.path}
              to={l.path}
              onClick={() => setOpen(false)}
              className={`block px-6 py-3 text-sm font-medium transition-colors hover:bg-secondary ${
                pathname === l.path ? "text-primary bg-secondary" : "text-foreground/70"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </div>
      )}
    </nav>
  );
}
