"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

export type ToastTone = "success" | "info" | "warning" | "error";

type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
};

type ToastContextValue = {
  toast: (message: string, tone?: ToastTone) => void;
};

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
});

function inferTone(message: string): ToastTone {
  const lower = message.toLowerCase();
  if (
    lower.includes("error") ||
    lower.includes("failed") ||
    lower.includes("invalid") ||
    lower.includes("denied") ||
    lower.includes("removed") ||
    lower.includes("already") ||
    lower.includes("not supported") ||
    lower.includes("could not") ||
    lower.includes("please enter")
  ) {
    return "error";
  }
  if (lower.includes("wait") || lower.includes("raised") || lower.includes("listener")) {
    return "warning";
  }
  if (
    lower.includes("copied") ||
    lower.includes("success") ||
    lower.includes("linked") ||
    lower.includes("updated") ||
    lower.includes("sent") ||
    lower.includes("allowed") ||
    lower.includes("downloaded") ||
    lower.includes("saved")
  ) {
    return "success";
  }
  return "info";
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seqRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, explicitTone?: ToastTone) => {
      if (!message) return;
      const id = ++seqRef.current;
      const tone = explicitTone || inferTone(message);
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      setTimeout(() => dismiss(id), 4000);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Positioned cleanly at bottom-right (above mobile nav bar) so it never obscures Topbar buttons or profile menu */}
      <div
        className="fixed bottom-20 md:bottom-5 right-4 z-[9999] flex flex-col gap-2.5 max-w-[min(92vw,24rem)] pointer-events-none no-print"
        aria-live="polite"
        aria-atomic="false"
      >
        {items.map((item) => {
          const styles =
            item.tone === "error"
              ? "border-rose-500/40 bg-[#1a0b12]/95 text-rose-100 shadow-rose-950/40"
              : item.tone === "warning"
                ? "border-amber-400/40 bg-[#1a1308]/95 text-amber-100 shadow-amber-950/40"
                : item.tone === "success"
                  ? "border-emerald-400/40 bg-[#091914]/95 text-emerald-50 shadow-emerald-950/40"
                  : "border-cyan-400/40 bg-[#0c1420]/95 text-slate-100 shadow-cyan-950/40";

          return (
            <div
              key={item.id}
              role={item.tone === "error" ? "alert" : "status"}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur-xl animate-enter ${styles}`}
            >
              <span className="mt-0.5 shrink-0" aria-hidden="true">
                {item.tone === "success" && (
                  <svg className="h-4 w-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                )}
                {item.tone === "error" && (
                  <svg className="h-4 w-4 text-rose-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                  </svg>
                )}
                {item.tone === "warning" && (
                  <svg className="h-4 w-4 text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
                {item.tone === "info" && (
                  <svg className="h-4 w-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
              </span>
              <span className="flex-1 leading-snug">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
