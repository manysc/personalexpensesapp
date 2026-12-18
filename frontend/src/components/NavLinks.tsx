"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

interface NavItem {
  href: string;
  label: string;
  exact?: boolean;
}

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Home", exact: true },
      { href: "/business", label: "Business" },
    ],
  },
  {
    label: "Transactions",
    items: [
      { href: "/expenses", label: "Expenses" },
      { href: "/import", label: "Import" },
    ],
  },
  {
    label: "Setup",
    items: [
      { href: "/rentals", label: "Rentals" },
      { href: "/vehicles", label: "Vehicles" },
      { href: "/categories", label: "Categories" },
    ],
  },
];

function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

/** Open action items, refreshed on every navigation (resolving one elsewhere updates the badge). */
function useOpenActionCount(pathname: string): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/expenses/action-items")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((items: unknown[]) => {
        if (!cancelled) setCount(Array.isArray(items) ? items.length : null);
      })
      .catch(() => {
        if (!cancelled) setCount(null);
      });
    const onChange = () => {
      fetch("/api/expenses/action-items")
        .then((r) => (r.ok ? r.json() : []))
        .then((items: unknown[]) => {
          if (!cancelled) setCount(Array.isArray(items) ? items.length : null);
        })
        .catch(() => {});
    };
    window.addEventListener("action-items-changed", onChange);
    return () => {
      cancelled = true;
      window.removeEventListener("action-items-changed", onChange);
    };
  }, [pathname]);
  return count;
}

function Badge({ count }: { count: number }) {
  return (
    <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] leading-5 font-semibold text-white">
      {count}
      <span className="sr-only"> open action items</span>
    </span>
  );
}

export default function NavLinks() {
  const pathname = usePathname();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const actionCount = useOpenActionCount(pathname);
  // The mobile menu closes itself on navigation: it is open only for the path it was opened on.
  const menuOpen = menuFor === pathname;

  const link = (item: NavItem, mobile: boolean) => {
    const active = isActive(pathname, item);
    const showBadge = item.href === "/" && actionCount != null && actionCount > 0;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={
          mobile
            ? `flex items-center rounded-md px-3 py-2 text-sm font-medium ${active ? "bg-blue-50 text-blue-700" : "text-gray-700 hover:bg-gray-100"}`
            : `flex items-center border-b-2 py-4 text-sm font-medium transition-colors ${
                active ? "border-blue-600 text-blue-700" : "border-transparent text-gray-600 hover:text-blue-700"
              }`
        }
      >
        {item.label}
        {showBadge && <Badge count={actionCount} />}
      </Link>
    );
  };

  return (
    <nav aria-label="Main" className="flex flex-1 items-center">
      {/* Desktop: groups separated by a hairline */}
      <div className="hidden flex-1 items-center md:flex">
        {GROUPS.map((group, gi) => (
          <div key={group.label} className={`flex items-center gap-5 ${gi > 0 ? "ml-5 border-l border-gray-200 pl-5" : ""}`}>
            {group.items.map((item) => link(item, false))}
          </div>
        ))}
      </div>

      {/* Mobile: a menu button and a drawer */}
      <div className="ml-auto md:hidden">
        <button
          type="button"
          onClick={() => setMenuFor(menuOpen ? null : pathname)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-100"
        >
          <svg aria-hidden className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            {menuOpen ? (
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            ) : (
              <path d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75Zm0 5.25a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 10Zm.75 4.5a.75.75 0 0 0 0 1.5h14.5a.75.75 0 0 0 0-1.5H2.75Z" />
            )}
          </svg>
          Menu
          {actionCount != null && actionCount > 0 && <Badge count={actionCount} />}
        </button>
        {menuOpen && (
          <div id="mobile-nav" className="absolute inset-x-0 top-14 z-40 border-b border-gray-200 bg-white px-4 pb-4 shadow-lg">
            {GROUPS.map((group) => (
              <div key={group.label} className="mt-3">
                <p className="px-3 text-xs font-semibold tracking-wide text-gray-600 uppercase">{group.label}</p>
                <div className="mt-1 flex flex-col">{group.items.map((item) => link(item, true))}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </nav>
  );
}
