import { useState } from "react";

/** What a typed number becomes once it is used: whole, and inside min..max. */
export function settle(text: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(text));
  if (!text.trim() || !Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * A number box that can be emptied and retyped, with − and + buttons.
 * `onChange` always receives a number inside min..max, so a save is never out of range;
 * the box itself only snaps to that number when it loses focus.
 */
export function NumberStepper({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const set = (n: number) => {
    const next = Math.min(max, Math.max(min, n));
    setText(String(next));
    onChange(next);
  };
  const btn =
    "h-10 w-10 shrink-0 rounded-lg border text-lg font-semibold disabled:opacity-40";
  return (
    <div className="text-xs font-medium">
      <span>{label}</span>
      <div className="mt-1 flex items-center gap-1">
        <button
          type="button"
          aria-label={`Lower: ${label}`}
          className={btn}
          disabled={value <= min}
          onClick={() => set(value - 1)}
        >
          −
        </button>
        <input
          aria-label={label}
          inputMode="numeric"
          maxLength={3}
          value={text}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, "");
            setText(t);
            onChange(settle(t, min, max, value));
          }}
          onBlur={() => setText(String(value))}
          className="h-10 w-full min-w-0 rounded-lg border bg-background px-2 text-center text-sm"
        />
        <button
          type="button"
          aria-label={`Raise: ${label}`}
          className={btn}
          disabled={value >= max}
          onClick={() => set(value + 1)}
        >
          +
        </button>
      </div>
      <span className="mt-1 block font-normal text-muted-foreground">
        {min} to {max}
      </span>
    </div>
  );
}
