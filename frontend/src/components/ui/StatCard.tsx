import Link from "next/link";

export interface Delta {
  /** Relative change, e.g. 0.12 for +12%. null = no comparison available. */
  ratio: number | null;
  /** What it's compared with, e.g. "vs Jan–Nov 2025". */
  versus: string;
  /** Whether a rise is good (income) or bad (spending). */
  upIsGood: boolean;
  /**
   * The compared value, formatted. When the value crossed zero or moved more than 3×, a percentage
   * misleads, so the chip says "was …" instead.
   */
  previous?: { value: number; label: string; current: number };
}

interface StatCardProps {
  label: string;
  value: string;
  /** Second line under the value, e.g. "Savings rate 18%". */
  detail?: React.ReactNode;
  delta?: Delta;
  /** Up to ~12 points; the last one is drawn in the accent. */
  trend?: number[];
  href?: string;
  hrefLabel?: string;
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 96;
  const h = 28;
  const min = Math.min(...points, 0);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [(i / (points.length - 1)) * (w - 6) + 3, h - 3 - ((p - min) / span) * (h - 6)] as const);
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg aria-hidden width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <polyline points={xy.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke="#b4b2a9" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={4} fill="#2a78d6" stroke="#ffffff" strokeWidth={2} />
    </svg>
  );
}

function DeltaChip({ delta }: { delta: Delta }) {
  if (delta.ratio == null || !Number.isFinite(delta.ratio)) {
    return <span className="text-xs text-gray-600">No comparison {delta.versus.replace(/^vs /, "for ")}</span>;
  }
  const up = delta.ratio > 0;
  const prev = delta.previous;
  if (prev && (Math.sign(prev.value) !== Math.sign(prev.current) || Math.abs(delta.ratio) >= 3)) {
    const good = up === delta.upIsGood;
    return (
      <span className="text-xs text-gray-600">
        <span className={`font-semibold ${good ? "text-green-800" : "text-red-700"}`}>
          <span aria-hidden>{up ? "▲" : "▼"} </span>
          was {prev.label}
        </span>{" "}
        {delta.versus.replace(/^vs /, "in ")}
      </span>
    );
  }
  const flat = Math.abs(delta.ratio) < 0.005;
  const good = flat ? null : up === delta.upIsGood;
  const tone = good == null ? "text-gray-700" : good ? "text-green-800" : "text-red-700";
  const arrow = flat ? "→" : up ? "▲" : "▼";
  const pct = `${up ? "+" : ""}${(delta.ratio * 100).toFixed(Math.abs(delta.ratio) < 0.1 ? 1 : 0)}%`;
  return (
    <span className="text-xs text-gray-600">
      <span className={`font-semibold ${tone}`}>
        <span aria-hidden>{arrow} </span>
        {flat ? "No change" : pct}
      </span>{" "}
      {delta.versus}
    </span>
  );
}

/** A headline number: label, value, optional delta vs a named period, optional sparkline. */
export default function StatCard({ label, value, detail, delta, trend, href, hrefLabel }: StatCardProps) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-gray-600">{label}</p>
        {trend && <Sparkline points={trend} />}
      </div>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      {detail && <div className="mt-0.5 text-sm text-gray-700">{detail}</div>}
      {delta && (
        <div className="mt-1">
          <DeltaChip delta={delta} />
        </div>
      )}
      {href && hrefLabel && <span className="mt-2 inline-block text-xs font-medium text-blue-700">{hrefLabel} →</span>}
    </>
  );
  const box = "flex flex-col rounded-lg border border-gray-200 bg-white p-4 shadow-xs";
  return href ? (
    <Link href={href} className={`${box} transition-colors hover:border-blue-300 focus:outline-hidden focus:ring-2 focus:ring-blue-400`}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
