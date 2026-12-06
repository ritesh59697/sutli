import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";
const KEY = "sutli.theme";

export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === "light" ? "light" : "dark"));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    // Both theme-color tags (one per system scheme) follow the page's theme, not the system's.
    const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim();
    document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute("content", ground));
  }, [theme]);
  const next: Theme = theme === "light" ? "dark" : "light";
  const flip = () => {
    setTheme(next);
    try { localStorage.setItem(KEY, next); } catch { /* storage unavailable: theme still switches for this visit */ }
  };
  return (
    <button className="btn icon-btn" onClick={flip} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      {theme === "light" ? <Moon size={16} aria-hidden /> : <Sun size={16} aria-hidden />}
    </button>
  );
}
