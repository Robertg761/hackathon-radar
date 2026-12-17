"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

// One toast stack for the whole page: new signals arriving live, and
// confirmation (with Undo) after liking, entering or dismissing a hackathon.

type Tone = "signal" | "sky" | "coral" | "taste" | "neutral";

export type ToastInput = {
  /** Reusing a key replaces the earlier toast instead of stacking. */
  key?: string;
  label: string;
  text: string;
  tone?: Tone;
  /** A button inside the toast, e.g. Undo. */
  action?: { label: string; run: () => void };
  /** Clicking the body of the toast, e.g. jump to the card. */
  onOpen?: () => void;
  ms?: number;
};

type Toast = ToastInput & { id: number; ms: number };

const ToastContext = createContext<(t: ToastInput) => void>(() => {});

/** Show a toast: `const toast = useToast(); toast({ label, text })`. */
export function useToast() {
  return useContext(ToastContext);
}

const MAX = 3;

const TONE: Record<Tone, { border: string; text: string; bar: string }> = {
  signal: {
    border: "border-signal/50",
    text: "text-signal",
    bar: "bg-signal",
  },
  sky: { border: "border-sky/50", text: "text-sky", bar: "bg-sky" },
  coral: { border: "border-coral/50", text: "text-coral", bar: "bg-coral" },
  // Learned taste (Supermemory) is violet everywhere it appears.
  taste: {
    border: "border-violet-300/50",
    text: "text-violet-300",
    bar: "bg-violet-300",
  },
  neutral: { border: "border-edge", text: "text-mute", bar: "bg-mute" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const close = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
    setToasts((list) => list.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (input: ToastInput) => {
      const id = nextId.current++;
      const toast: Toast = { ...input, id, ms: input.ms ?? 6000 };
      setToasts((list) =>
        [...list.filter((x) => !toast.key || x.key !== toast.key), toast].slice(
          -MAX,
        ),
      );
      timers.current.set(
        id,
        setTimeout(() => close(id), toast.ms),
      );
    },
    [close],
  );

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => clearTimeout(t));
  }, []);

  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Sits above the mobile "Tune" button; bottom right on wide screens. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-3 bottom-[4.75rem] z-[60] grid justify-items-center gap-2 sm:inset-x-auto sm:right-4 sm:justify-items-end lg:bottom-4"
      >
        {toasts.map((t) => {
          const tone = TONE[t.tone ?? "signal"];
          return (
            <div
              key={t.id}
              className={`toast-in pointer-events-auto relative flex w-full max-w-sm items-stretch overflow-hidden rounded-md border bg-ink/95 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.8)] backdrop-blur sm:w-[22rem] ${tone.border}`}
              style={{ ["--toast-ms" as string]: `${t.ms}ms` }}
            >
              <button
                type="button"
                disabled={!t.onOpen}
                onClick={() => {
                  t.onOpen?.();
                  close(t.id);
                }}
                className="min-w-0 flex-1 px-4 py-3 text-left disabled:cursor-default"
              >
                <span className={`hud block ${tone.text}`}>{t.label}</span>
                <span className="mt-0.5 line-clamp-2 block text-sm text-zinc-100">
                  {t.text}
                </span>
              </button>
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action!.run();
                    close(t.id);
                  }}
                  className="hud shrink-0 border-l border-line px-4 text-zinc-100 transition hover:bg-white/5 hover:text-signal"
                >
                  {t.action.label}
                </button>
              )}
              <button
                type="button"
                aria-label="Close notification"
                onClick={() => close(t.id)}
                className="grid w-10 shrink-0 place-items-center border-l border-line text-faint transition hover:bg-white/5 hover:text-zinc-100"
              >
                <svg
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  aria-hidden
                >
                  <path d="m4 4 8 8M12 4l-8 8" />
                </svg>
              </button>
              <span
                aria-hidden
                className={`toast-timer absolute inset-x-0 bottom-0 h-0.5 opacity-70 ${tone.bar}`}
              />
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
