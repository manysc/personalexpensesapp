"use client";

import { cloneElement, isValidElement, useId } from "react";

export const inputClass =
  "w-full rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-500 focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-400 disabled:bg-gray-50 disabled:text-gray-500";

interface FieldProps {
  label: React.ReactNode;
  /** A single input/select/textarea; it gets the id the label points at. */
  children: React.ReactElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>;
  hint?: React.ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
}

/** A label tied to its control (htmlFor/id), with an optional hint and error. */
export default function Field({ label, children, hint, error, required, className = "" }: FieldProps) {
  const generated = useId();
  const id = (isValidElement(children) && children.props.id) || generated;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-gray-700">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </label>
      {cloneElement(children, { id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-gray-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
