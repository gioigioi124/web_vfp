from contextlib import contextmanager
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import app
from app.repositories.debt_repo import DebtRepository


class _FakeCursor:
    def __init__(self, responses):
        self._responses = list(responses)
        self._idx = -1
        self.executed = []

    def execute(self, sql, params=None):
        self.executed.append((sql, list(params or [])))
        self._idx += 1

    def fetchone(self):
        rows = self._responses[self._idx]
        return rows[0] if rows else None

    def fetchall(self):
        return self._responses[self._idx]


def test_debt_reconciliation_attaches_ctbh0_items_once_and_keeps_balances():
    repo = DebtRepository()
    fake_cur = _FakeCursor(
        [
            [("Cong ty Minh Phat", 500_000_000.0)],  # DmDt
            [(34_700_400.0,)],  # opening_sql
            [
                ("S1_01", "X1", date(2026, 12, 1), "HD0039", "29E 31452", 44_339_400.0, 0.0),
                ("S1_01", "X1", date(2026, 12, 1), "HD0039", "29E 31452", 0.0, 0.0),  # skipped zero
                ("S1_02", "C1", date(2026, 12, 2), "PT0010", "Thu tien mat", 0.0, 10_000_000.0),
            ],  # ledger_sql
            [
                ("S1_01", "S1_01_1", "VT01", "Mut cuon F16 51m", "cuon", 23.0, 1.0, 23.0, 23.0, 23.0, 1_927_800.0, 1_927_800.0, 44_339_400.0, 44_339_400.0, 0.0, 0.0),
            ],  # _fetch_voucher_items_map
        ]
    )

    @contextmanager
    def _fake_cursor(_db):
        yield fake_cur

    with patch("app.repositories.debt_repo.get_db_cursor", _fake_cursor):
        res = repo.get_customer_debt_reconciliation(
            ma_dt="KH0012",
            ngay_bd="2026-12-01",
            ngay_kt="2026-12-31",
            tk="131",
        )

    assert res.ma_dt == "KH0012"
    assert res.ten_dt == "Cong ty Minh Phat"
    assert res.du_dau == 34_700_400.0
    assert res.tong_ps_tang == 44_339_400.0
    assert res.tong_ps_giam == 10_000_000.0
    assert res.du_cuoi == 69_039_800.0
    assert len(res.entries) == 2

    first = res.entries[0]
    assert first.so_ct == "HD0039"
    assert len(first.items) == 1
    assert first.items[0].ten_vt == "Mut cuon F16 51m"
    assert first.items[0].so_luong == 23.0
    assert first.items[0].don_gia == 1_927_800.0
    assert first.items[0].thanh_tien == 44_339_400.0

    second = res.entries[1]
    assert second.ma_ct == "C1"
    assert second.items == []

    # Verify TOP (5000) truncation was removed and non-CtBH voucher (C1 / S1_02) is skipped from CtBH0 query
    ledger_sql, _ = fake_cur.executed[2]
    assert "TOP (5000)" not in ledger_sql
    ctbh0_sql, ctbh0_params = fake_cur.executed[3]
    assert "CtBH0" in ctbh0_sql
    assert ctbh0_params == ["S1_01"]


def test_debt_reconciliation_handles_100pct_discount_zero_net_price():
    repo = DebtRepository()
    fake_cur = _FakeCursor(
        [
            [("Khach le", 0.0)],
            [(0.0,)],
            [
                ("S1_99", "X1", date(2026, 12, 3), "HD0999", "Khuyen mai", 0.0, 0.0),
                ("S1_99B", "X1", date(2026, 12, 3), "HD1000", "Chiet khau 100%", 1000.0, 0.0),
            ],
            [
                ("S1_99B", "S1_99B_1", "VT02", "Hang tang", "cai", 2.0, 1.0, 2.0, 2.0, 2.0, 0.0, 50_000.0, 0.0, 100_000.0, 100.0, 100_000.0),
            ],
        ]
    )

    @contextmanager
    def _fake_cursor(_db):
        yield fake_cur

    with patch("app.repositories.debt_repo.get_db_cursor", _fake_cursor):
        res = repo.get_customer_debt_reconciliation(
            ma_dt="KH999",
            ngay_bd="2026-12-01",
            ngay_kt="2026-12-31",
        )

    assert len(res.entries) == 1
    item = res.entries[0].items[0]
    assert item.don_gia == 0.0
    assert item.thanh_tien == 0.0
    assert item.chiet_khau == 100.0
    assert item.don_gia_goc == 50_000.0


def test_debt_reconciliation_router_empty_ma_dt():
    client = TestClient(app)
    resp = client.get("/api/debt/reconciliation?ma_dt=")
    assert resp.status_code == 200
    body = resp.json()
    assert body["success"] is True
    assert body["data"]["ma_dt"] == ""
    assert body["data"]["entries"] == []
