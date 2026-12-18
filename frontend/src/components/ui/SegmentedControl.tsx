"use client";

interface Option<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  size?: "sm" | "md";
}

/** A row of mutually exclusive buttons (radio group semantics). */
export default function SegmentedControl<T extends string>({ label, options, value, onChange, size = "md" }: SegmentedControlProps<T>) {
  const pad = size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm";
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-md border border-gray-300 bg-white p-0.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`rounded-sm font-medium transition-colors focus:outline-hidden focus:ring-2 focus:ring-blue-400 ${pad} ${
              active ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-gray-100"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
