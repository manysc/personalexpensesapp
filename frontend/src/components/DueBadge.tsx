import { todayIso } from "@/lib/period";

/** Whole days from today to an ISO date (negative when it's past). */
export function daysUntil(iso: string, today: string = todayIso()): number {
  const toUtc = (d: string) => {
    const [y, m, day] = d.slice(0, 10).split("-").map(Number);
    return Date.UTC(y, m - 1, day);
  };
  return Math.round((toUtc(iso) - toUtc(today)) / 86_400_000);
}

/** "Overdue" / "In 12 days" next to a due date; nothing when it's comfortably far off. */
export default function DueBadge({ date, soonDays = 30 }: { date: string; soonDays?: number }) {
  const days = daysUntil(date);
  if (days < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">
        <span aria-hidden>!</span> Overdue by {-days} day{days === -1 ? "" : "s"}
      </span>
    );
  }
  if (days <= soonDays) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
        <span aria-hidden>◷</span> {days === 0 ? "Due today" : `In ${days} day${days === 1 ? "" : "s"}`}
      </span>
    );
  }
  return null;
}
