"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ColorSchemeChoice = "dark" | "light" | "system";

type ThemeContextValue = {
  scheme: ColorSchemeChoice;
  isDark: boolean;
  setScheme: (choice: ColorSchemeChoice) => void;
  toggleScheme: () => void;
  motionPaused: boolean;
  setMotionPaused: (paused: boolean) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  scheme: "dark",
  isDark: true,
  setScheme: () => {},
  toggleScheme: () => {},
  motionPaused: false,
  setMotionPaused: () => {},
});

const STORAGE_KEY = "color-scheme";
const MOTION_KEY = "dspaces_motion_paused";

function resolveIsDark(choice: ColorSchemeChoice): boolean {
  if (choice === "dark") return true;
  if (choice === "light") return false;
  if (typeof window === "undefined") return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applySchemeToDom(choice: ColorSchemeChoice, isDark: boolean) {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  const metaValue = choice === "system" ? "light dark" : choice;
  if (meta) meta.setAttribute("content", metaValue);
  document.documentElement.classList.toggle("dark", isDark);
  document.documentElement.classList.toggle("theme-light", !isDark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [scheme, setSchemeState] = useState<ColorSchemeChoice>("dark");
  const [isDark, setIsDark] = useState(true);
  const [motionPaused, setMotionPausedState] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const initial: ColorSchemeChoice =
        raw === "light" || raw === "dark" ? raw : raw === "light dark" ? "system" : "dark";
      const dark = resolveIsDark(initial);
      setSchemeState(initial);
      setIsDark(dark);
      applySchemeToDom(initial, dark);

      const paused = localStorage.getItem(MOTION_KEY) === "1";
      setMotionPausedState(paused);
      if (paused) document.documentElement.setAttribute("data-motion", "paused");
      else document.documentElement.removeAttribute("data-motion");
    } catch {
      applySchemeToDom("dark", true);
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (scheme === "system") {
        const dark = mq.matches;
        setIsDark(dark);
        applySchemeToDom("system", dark);
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next: ColorSchemeChoice =
          e.newValue === "light" || e.newValue === "dark"
            ? e.newValue
            : e.newValue === "light dark"
              ? "system"
              : "dark";
        const dark = resolveIsDark(next);
        setSchemeState(next);
        setIsDark(dark);
        applySchemeToDom(next, dark);
      }
    };
    mq.addEventListener("change", onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [scheme]);

  const setScheme = useCallback((choice: ColorSchemeChoice) => {
    const dark = resolveIsDark(choice);
    setSchemeState(choice);
    setIsDark(dark);
    applySchemeToDom(choice, dark);
    try {
      if (choice === "system") localStorage.setItem(STORAGE_KEY, "light dark");
      else localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Ignore private browsing storage blocks
    }
  }, []);

  const toggleScheme = useCallback(() => {
    const target: ColorSchemeChoice = isDark ? "light" : "dark";
    setScheme(target);
  }, [isDark, setScheme]);

  const setMotionPaused = useCallback((paused: boolean) => {
    setMotionPausedState(paused);
    if (typeof document !== "undefined") {
      if (paused) document.documentElement.setAttribute("data-motion", "paused");
      else document.documentElement.removeAttribute("data-motion");
    }
    try {
      if (paused) localStorage.setItem(MOTION_KEY, "1");
      else localStorage.removeItem(MOTION_KEY);
    } catch {
      // Ignore storage failures
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{ scheme, isDark, setScheme, toggleScheme, motionPaused, setMotionPaused }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
