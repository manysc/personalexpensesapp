import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-300 focus:ring-blue-400",
  secondary: "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:text-gray-400 focus:ring-gray-300",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300 focus:ring-red-400",
  ghost: "text-gray-700 hover:bg-gray-100 disabled:text-gray-400 focus:ring-gray-300",
};

const SIZES = { sm: "px-3 py-1 text-xs", md: "px-4 py-1.5 text-sm" };

export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" = "md"): string {
  return `inline-flex items-center justify-center gap-1.5 rounded-sm font-medium transition-colors focus:outline-hidden focus:ring-2 disabled:cursor-not-allowed ${VARIANTS[variant]} ${SIZES[size]}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "md";
}

export default function Button({ variant = "secondary", size = "md", className = "", type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant, size)} ${className}`} {...rest} />;
}
