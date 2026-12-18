# UX review and roadmap

A senior-UX review of the app, made in November 2026 and compared against similar public apps. Phases 1 and 2 are shipped; Phases 3–5 are the roadmap.

## Benchmark

| App | Pattern | Here |
|---|---|---|
| Monarch Money | A period picker that drives every widget; a cash-flow report (income, spending, savings rate); rules made from a transaction; a Sankey diagram | Period control, KPI row and cash-flow chart (done); rules in Phase 3; Sankey in Phase 4 |
| YNAB Reflect / Actual Budget | Category types (income, expense, transfer); trends compared with the same period last year | `categories.kind`, year-over-year chart, year table (done) |
| Copilot Money | Cumulative spending compared with a prior period; a "To review" inbox | Running total by month (done; data arrives as monthly statements, not live feeds); inbox in Phase 3 |
| Rocket Money | Alerts when a bill's price goes up; subscription list | `utility_changed` action items already exist; recurring detection is later |
| Lunch Money | Multi-currency with historical exchange rates; a keyboard-first table; command palette | Later (Banamex is converted at a fixed 18.5 pesos per dollar) |
| Stessa | Per-property P&L by tax year, NOI, rent roll | Business KPIs, property table, NOI by year (done); monthly P&L and Schedule E in Phase 4 |
| Fuelly / Drivvo | Cost per mile, service due dates, total cost of ownership | Phase 4 |

## What changed (Phases 1–2)

**Foundations**
- Shared UI primitives:
  - `Modal`: dialog semantics, Esc to close, focus trap, focus returned on close, an unsaved-changes guard.
  - `ConfirmDialog`, toasts, `Field` (labels linked to inputs), `Button`, `StatCard`, `SegmentedControl`, and the empty, error and loading states.
- Consistent formatting:
  - One money format.
  - Dates read as "Mar 14, 2026".
  - Date math uses strings, which fixes the off-by-one month end.
- Stable chart colors from a validated palette.

**Navigation**
- Links grouped into Overview, Transactions and Setup.
- A sticky header, a mobile menu, and `aria-current`.
- A badge with the count of open action items.

**Expenses**
- Sortable columns. Sorting by amount uses net (debit − credit).
- Descriptions are real links: keyboard, middle-click, new tab.
- An "Uncategorized" pill on rows with no category or "Other".
- New filters:
  - period presets, including one per year with data;
  - amount range;
  - "Uncategorized only";
  - removable chips for active filters.
- Bulk edit starts at "Choose…", asks before clearing a field, and confirms with a toast.

**Risky flows**
- "Keep out" asks first, since it excludes the transaction from future imports.
- Deletes name the item being deleted, and a deleted expense returns you to /expenses.
- Locked amounts say why they're locked.
- A failed receipt upload says so.
- The add-expense form defaults to cash and today, and has a Vehicle field.
- Import:
  - The year defaults to the current year.
  - A bank's checkbox selects only months that have a file.
  - Month status is written in text.
  - After a run or a check: "Review the imported months" and "Open Action Items" links.

**Setup pages**
- Categories:
  - a `kind` field;
  - search;
  - sort by match order;
  - a warning that keyword edits re-categorize existing expenses;
  - "View expenses" links.
- Rentals: monthly rent, lease-renewal countdowns, "View expenses".
- Vehicles: due-date badges, the latest recorded mileage, "View expenses".

**Dashboards**
- Period control: This year, Last 12 months, All time, a year, a month, or a custom range. It's kept in the URL.
- A "Data through …" line, and partial months marked as still coming in.
- Comparisons are like-for-like: the same complete months a year earlier.
- Home:
  - KPIs: Spending, Income, Net cash flow with savings rate, Projected year-end (or a monthly or 12-month average), and Needs attention.
  - Charts and tables: spending year over year (running total or by month), cash flow, where the money went with top movers, largest purchases, a category × month heatmap, monthly stacked bars (13 months or fewer), year by year, monthly summary, and notes.
- Business:
  - KPIs: rent collected, collection rate (needs `monthly_rent`), property costs, NOI with margin, and unpaid rent.
  - A property table with prior-year NOI; rent vs costs; NOI by year; costs by category.

## Roadmap

**Phase 3: review inbox**
- A `/review` queue of new imports plus "Other" rows, with j/k/c keyboard shortcuts.
- "Always categorize '…' as X" from a transaction, previewed with `RuleBasedExpenseCategorizer.plan_keyword_reapply` before saving.
- Inline category editing in the table.

**Phase 4: business and vehicles**
- Monthly P&L per property, a rent roll, Schedule E grouping, and a year-end export.
- Vehicle total cost of ownership and cost per mile. Needs a cost field and an expense link on `vehicle_services`.
- A cash-flow Sankey per year.

**Phase 5: import flow**
- A stepper: Upload → Run → Check → Review.
- A bank × month coverage matrix per year (from `/expenses/coverage` and `/statements`).
- A run summary: inserted, duplicates, kept out.

**Later**
- Budgets per category.
- Recurring and subscription detection, with an upcoming-bills calendar.
- Keeping the original MXN amount, with historical exchange rates.
- Merchant normalization and tags.
- A command palette (Ctrl+K).
- Dark mode (Tailwind 4 `@custom-variant dark`; pick separate dark chart colors instead of inverting).
