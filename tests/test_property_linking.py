"""Linking expenses to rental properties by tenant name, against a real PostgreSQL.

Skipped unless TEST_DATABASE_URL is set; see test_expense_db_persistence.py.
"""

import os
import uuid

import pytest
from sqlalchemy import create_engine, make_url, text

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
        conn.execute(
            text(
                "INSERT INTO rental_properties (id, alias, address, tenant) VALUES "
                "(1, 'Stonefield', 'a', 'Jose Soto & Andrea Zepeda'), "
                "(2, 'Kostka', 'b', 'Jose Tellez & Veronica Flores')"
            )
        )
    yield app_module
    engine.dispose()
    with admin.connect() as conn:
        conn.execute(text(f'DROP DATABASE "{name}" WITH (FORCE)'))
    admin.dispose()


def add(app, description, category, property_id=None):
    with app._get_engine().begin() as conn:
        return conn.execute(
            text(
                "INSERT INTO all_expenses (date, bank, description, debit, credit, category, property_id) "
                "VALUES ('2026-05-01', 'chase', :d, 'NaN', 100, :c, :p) RETURNING id"
            ),
            {"d": description, "c": category, "p": property_id},
        ).scalar_one()


def property_of(app, expense_id):
    with app._get_engine().connect() as conn:
        return conn.execute(
            text("SELECT property_id FROM all_expenses WHERE id = :i"), {"i": expense_id}
        ).scalar_one()


def test_rent_from_tenant_is_linked(app):
    rent = add(app, "Zelle Payment From Jose Soto Bacu4X4Qeq1T", "Real State")

    app._link_properties_by_tenant()

    assert property_of(app, rent) == 1


def test_other_categories_sharing_a_tenant_name_are_not_linked(app):
    # Regression: the Stonefield tenant is also a handyman, paid as "Ruben Soto" for work on
    # any property; those payments were all linked to Stonefield.
    handyman = add(app, "Zelle Payment To Ruben Soto Jpm99Ci8Ldba", "Home Improvement")
    merchant = add(app, "FLORES TACOS TUCSON AZ", "Restaurants")

    app._link_properties_by_tenant()

    assert property_of(app, handyman) is None
    assert property_of(app, merchant) is None


def test_manual_link_is_kept(app):
    kept = add(app, "Zelle Payment From Veronica Flores 1", "Real State", property_id=1)

    app._link_properties_by_tenant()

    assert property_of(app, kept) == 1
