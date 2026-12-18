"use client";

import { useRouter } from "next/navigation";

export default function BackButton() {
  const router = useRouter();
  return (
    <button
      onClick={() => router.back()}
      type="button"
      className="inline-flex items-center text-sm font-medium text-blue-700 hover:text-blue-900 hover:underline"
    >
      ← Back
    </button>
  );
}
