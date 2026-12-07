export type ThemeChoice = "system" | "light" | "dark";

const KEY = "flh-theme";

export function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch { /* privates Fenster */ }
  return "system";
}

export function themeMode(choice: ThemeChoice, systemDark: boolean) {
  return choice === "system" ? (systemDark ? "dark" : "light") : choice;
}

export function applyTheme(choice = readTheme()) {
  document.documentElement.dataset.theme = themeMode(choice, window.matchMedia("(prefers-color-scheme: dark)").matches);
}

export function saveTheme(choice: ThemeChoice) {
  try { localStorage.setItem(KEY, choice); } catch { /* gilt dann nur für diesen Tab */ }
  applyTheme(choice);
}

export function bootTheme() {
  applyTheme();
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => applyTheme());
}

function checkTheme() {
  if (themeMode("system", true) !== "dark" || themeMode("system", false) !== "light" || themeMode("dark", false) !== "dark" || themeMode("light", true) !== "light") {
    throw new Error("theme");
  }
}
checkTheme();
