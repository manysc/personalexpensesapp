"""Dashboard data: category kinds, summary debit/credit split, coverage, and list sorting/filters.

Runs against a real PostgreSQL; skipped unless TEST_DATABASE_URL is set (see test_expense_db_persistence.py).
"""

import inspect
import json
import os
import uuid

import pytest
from sqlalchemy import create_engine, make_url, text
from sqlalchemy.orm import Session

ADMIN_URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not ADMIN_URL, reason="TEST_DATABASE_URL is not set")


@pytest.fixture
def app(monkeypatch):
    name = f"expenses_test_{uuid.uuid4().hex[:12]}"
    admin = create_engine(ADMIN_URL, isolation_level="AUTOCOMMIT")
    with admin.connect() as conn:
        conn.execute(text(f'CREATE DATABASE "{name}"'))
    url = make_url(ADMIN_URL).set(database=name)
    monkeypatch.setenv("DATABASE_URL", url.render_as_string(hide_password=False))

    from personal_expenses_app.api import app as app_module

    engine = create_engine(url)
    monkeypatch.setattr(app_module, "_get_engine", lambda: engine)
    app_module._Base.metadata.create_all(engine)
    app_module._run_migrations(engine)
    with engine.begin() as conn:
        conn.execute(text("INSERT INTO rental_properties (alias, address) VALUES ('Kostka', 'a')"))
    yield app_module
    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
    admin.dispose()


def call(app, endpoint, **kwargs):
    """Call a route function directly, filling FastAPI Query defaults the way a request would."""
    params = {}
    for name, param in inspect.signature(endpoint).parameters.items():
        if name == "session":
            continue
        default = param.default
        params[name] = getattr(default, "default", default)
    params.update(kwargs)
    with Session(app._get_engine()) as session:
        result = endpoint(session=session, **params)
    if hasattr(result, "body"):
        return json.loads(result.body)
    return result


def add(app, date, description, category, debit=None, credit=None, **extra):
    columns = {
        "date": date,
        "bank": "chase",
        "description": description,
        "category": category,
        "debit": "NaN" if debit is None else debit,
        "credit": "NaN" if credit is None else credit,
        **extra,
    }
    names = ", ".join(columns)
    values = ", ".join(f":{k}" for k in columns)
    with app._get_engine().begin() as conn:
        return conn.execute(
            text(f"INSERT INTO all_expenses ({names}) VALUES ({values}) RETURNING id"), columns
        ).scalar_one()


# --------------------------------------------------------------------------- category kinds


def test_kind_column_is_seeded_once_and_user_changes_survive(app):
    from personal_expenses_app.api.app import _run_migrations

    engine = app._get_engine()
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE categories DROP COLUMN kind"))
        conn.execute(
            text("INSERT INTO categories (name, keywords) VALUES ('Income', '[]'), ('Transfers', '[]'), ('Groceries', '[]')")
        )

    _run_migrations(engine)
    with engine.connect() as conn:
        kinds = dict(conn.execute(text("SELECT name, kind FROM categories")).all())
    assert kinds == {"Income": "income", "Transfers": "transfer", "Groceries": "expense"}

    with engine.begin() as conn:
        conn.execute(text("UPDATE categories SET kind = 'expense' WHERE name = 'Transfers'"))
    _run_migrations(engine)
    with engine.connect() as conn:
        assert conn.execute(text("SELECT kind FROM categories WHERE name = 'Transfers'")).scalar_one() == "expense"


def test_category_update_without_kind_keeps_it(app):
    created = call(app, app.create_category, body=app.CategoryRequest(name="Salary", keywords=[], kind="income"))
    assert created.kind == "income"

    updated = call(app, app.update_category, category_id=created.id, body=app.CategoryRequest(name="Salary", keywords=["PAYROLL"]))
    assert updated.kind == "income"

    changed = call(
        app, app.update_category, category_id=created.id, body=app.CategoryRequest(name="Salary", keywords=[], kind="transfer")
    )
    assert changed.kind == "transfer"


def test_rental_update_without_monthly_rent_keeps_it(app):
    created = call(
        app, app.create_rental_property, body=app.RentalPropertyRequest(alias="Franklin", address="b", monthly_rent=1850)
    )
    assert created.monthly_rent == 1850

    kept = call(
        app, app.update_rental_property, property_id=created.id, body=app.RentalPropertyRequest(alias="Franklin", address="c")
    )
    assert kept.monthly_rent == 1850

    cleared = call(
        app,
        app.update_rental_property,
        property_id=created.id,
        body=app.RentalPropertyRequest(alias="Franklin", address="c", monthly_rent=None),
    )
    assert cleared.monthly_rent is None


# --------------------------------------------------------------------------- summary


def test_summary_splits_debits_and_credits_and_keeps_total(app):
    add(app, "2026-03-01", "Zelle Payment From Tenant", "Real State", credit=1500, property_id=1)
    add(app, "2026-03-05", "MORTGAGE", "Real State", debit=900, property_id=1)
    # 100 over 3 months: 33.33, 33.33, 33.34
    add(app, "2026-03-10", "INSURANCE", "Real State", debit=100, property_id=1, amortize_months=3)

    rows = call(app, app.expenses_summary)
    by_month = {r["month"]: r for r in rows}

    march = by_month["2026-03"]
    assert march["credits"] == pytest.approx(1500)
    assert march["debits"] == pytest.approx(933.33)
    assert march["total"] == pytest.approx(march["debits"] - march["credits"])
    assert by_month["2026-05"]["debits"] == pytest.approx(33.34)
    assert sum(r["debits"] for r in rows) == pytest.approx(1000)


def test_summary_date_filter_applies_after_amortization(app):
    add(app, "2025-12-15", "ANNUAL PLAN", "Digital Subscriptions", debit=120, amortize_months=12)

    rows = call(app, app.expenses_summary, date_from="2026-01-01", date_to="2026-12-31")

    assert [r["month"] for r in rows] == [f"2026-{m:02d}" for m in range(1, 12)]
    assert sum(r["total"] for r in rows) == pytest.approx(110)


# --------------------------------------------------------------------------- coverage


def test_coverage_counts_balanced_dates_across_a_year_boundary(app):
    add(app, "2025-12-30", "A", "Groceries", debit=10)
    add(app, "2025-12-31 00:00:00", "B", "Groceries", debit=10, balanced_date="2026-01-02")
    add(app, "2026-01-18", "C", "Groceries", debit=10)

    coverage = call(app, app.expenses_coverage)

    assert coverage.first_date == "2025-12-30"
    assert coverage.last_date == "2026-01-18"
    assert [(m.month, m.transactions, m.last_date) for m in coverage.months] == [
        ("2025-12", 1, "2025-12-30"),
        ("2026-01", 2, "2026-01-18"),
    ]
    assert [(y.year, y.months_with_data) for y in coverage.years] == [("2025", ["2025-12"]), ("2026", ["2026-01"])]


def test_coverage_of_an_empty_database(app):
    coverage = call(app, app.expenses_coverage)
    assert coverage.first_date is None and coverage.months == []


# --------------------------------------------------------------------------- list sort and filters


def test_list_sorts_by_net_amount(app):
    add(app, "2026-01-01", "small", "Groceries", debit=5)
    add(app, "2026-01-02", "refund", "Shopping", credit=40)
    add(app, "2026-01-03", "big", "Travel", debit=300)

    desc = call(app, app.list_expenses, sort="amount", order="desc")
    asc = call(app, app.list_expenses, sort="amount", order="asc")

    assert [e.description for e in desc.items] == ["big", "small", "refund"]
    assert [e.description for e in asc.items] == ["refund", "small", "big"]


def test_list_filters_by_amount_uncategorized_and_kind(app):
    with app._get_engine().begin() as conn:
        conn.execute(text("INSERT INTO categories (name, keywords, kind) VALUES ('Transfers', '[]', 'transfer')"))
    add(app, "2026-01-01", "groceries", "Groceries", debit=50)
    add(app, "2026-01-02", "unknown", "Other", debit=20)
    add(app, "2026-01-03", "no category", None, debit=70)
    add(app, "2026-01-04", "autopay", "Transfers", debit=500)

    def descriptions(**kwargs):
        return sorted(e.description for e in call(app, app.list_expenses, **kwargs).items)

    assert descriptions(amount_min=40, amount_max=100) == ["groceries", "no category"]
    assert descriptions(uncategorized=True) == ["no category", "unknown"]
    assert descriptions(kind="transfer") == ["autopay"]
    # Categories missing from the categories table count as spending.
    assert descriptions(kind="expense") == ["groceries", "no category", "unknown"]
