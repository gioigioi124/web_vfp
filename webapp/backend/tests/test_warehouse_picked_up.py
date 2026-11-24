from contextlib import contextmanager
from datetime import datetime
from unittest.mock import MagicMock, patch

from app.repositories.voucher_repo import VoucherRepository


def _mock_cursor_ctx(mock_cur):
    @contextmanager
    def _ctx(_db_name=None):
        yield mock_cur

    return _ctx


def _sample_header_row(stt: str = "S1000000000014763665", *, picked_up=None):
    row = [
        stt,            # 0 Stt
        "S1",           # 1 Ma_DvCs
        "X1",           # 2 Ma_Ct
        "2",            # 3 Nh_Ct
        "VND",          # 4 Ma_Tte
        1.0,            # 5 Ty_Gia
        datetime(2026, 12, 1),  # 6 Ngay_Ps
        datetime(2026, 12, 1),  # 7 Ngay_Ct
        "K01/001",      # 8 So_Ct
        "79A-123",      # 9 Ma_Xe
        "",             # 10 Ma_Bp
        "",             # 11 Ma_HD
        "KH01",         # 12 Ma_Dt
        "131",          # 13 Ma_Nx
        "1311",         # 14 Tk2
        "",             # 15 Tk3
        "",             # 16 Tk_Du3
        "",             # 17 Tk4
        "Nguyen Van A", # 18 Ong_Ba
        "Ha Noi",       # 19 Dia_Chi
        "xuat ban",     # 20 Dien_Giai0
        "",             # 21 Desc_EN0
        0.0, 0.0, 0.0, 0.0, 0.0,  # 22..26 TTien_Nt*
        0.0, 0.0, 0.0, 0.0, 0.0,  # 27..31 TTien*
        "2",            # 32 Loai_Ck
        0.0,            # 33 TyLeCK
        0,              # 34 Han_Tt
        "",             # 35 Ma_Thue
        0.0,            # 36 Thue_GTGT
        "",             # 37 Ma_DtGtGt
        "",             # 38 Ten_DtGtGt
        "",             # 39 So_Ct0
        None,           # 40 Ngay_Ct0
        "",             # 41 Stt_HBTL
        1,              # 42 Confirmed
        0,              # 43 Posted
        0,              # 44 Printed
        "KHO1",         # 45 UserName
        "Khach hang A", # 46 Ten_Dt
        "",             # 47 Ten_Xe
        "",             # 48 Ten_Bp
        "",             # 49 Ten_Nx
        "",             # 50 Ten_Tk2
        "",             # 51 Ten_HD
        "Ha Noi",       # 52 DmDt_Dia_Chi
        "0901234567",   # 53 DmDt_Phone
    ]
    if picked_up is not None:
        row.append(picked_up)  # 54 PickedUp
    return tuple(row)


def test_list_vouchers_warehouse_uses_count_only_and_batched_stt_px():
    repo = VoucherRepository()
    cur = MagicMock()
    cur.fetchone.return_value = (2,)
    cur.fetchall.side_effect = [
        [
            _sample_header_row("S1WH_PICKED", picked_up=0),
            _sample_header_row("S1WH_OPEN", picked_up=0),
        ],
        [("S1WH_PICKED",)],
    ]

    with patch("app.repositories.voucher_repo.get_db_cursor", side_effect=_mock_cursor_ctx(cur)):
        resp = repo.list_vouchers(ngay_ct1="2026-12-01", ngay_ct2="2026-12-01", db_mode="warehouse")

    assert cur.execute.call_count == 3
    summary_sql = cur.execute.call_args_list[0][0][0]
    page_sql = cur.execute.call_args_list[1][0][0]
    picked_sql, picked_params = cur.execute.call_args_list[2][0]

    assert "SUM(" not in summary_sql
    assert "COUNT(1)" in summary_sql
    assert "SELECT h.Stt" in page_sql
    assert "vp.Stt_PX" not in page_sql
    assert f"{repo.vp_db}.dbo.CtBH0 vp" in picked_sql
    assert "vp.Stt_PX IN (?,?)" in picked_sql
    assert picked_params == ["S1WH_PICKED", "S1WH_OPEN"]

    assert [it.stt for it in resp.items] == ["S1WH_OPEN", "S1WH_PICKED"]
    assert resp.items[0].picked_up is False
    assert resp.items[1].picked_up is True


def test_list_vouchers_sales_skips_vp_stt_px_check():
    repo = VoucherRepository()
    cur = MagicMock()
    cur.fetchone.return_value = (1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    cur.fetchall.return_value = [_sample_header_row("S1SALES_1", picked_up=0)]

    with patch("app.repositories.voucher_repo.get_db_cursor", side_effect=_mock_cursor_ctx(cur)):
        resp = repo.list_vouchers(ngay_ct1="2026-12-01", ngay_ct2="2026-12-01", db_mode="sales")

    assert cur.execute.call_count == 2
    page_sql = cur.execute.call_args_list[1][0][0]
    assert "vp.Stt_PX" not in page_sql
    assert "CAST(0 AS bit) AS PickedUp" in page_sql
    assert len(resp.items) == 1
    assert resp.items[0].picked_up is False


def test_get_voucher_detail_warehouse_maps_picked_up_and_can_skip():
    repo = VoucherRepository()
    cur = MagicMock()
    cur.fetchone.side_effect = [_sample_header_row("S1WH_PICKED", picked_up=0), (1,)]
    cur.fetchall.return_value = []

    with patch("app.repositories.voucher_repo.get_db_cursor", side_effect=_mock_cursor_ctx(cur)):
        detail = repo.get_voucher_detail("S1WH_PICKED", db_mode="warehouse", include_picked_up=True)

    assert detail is not None
    assert cur.execute.call_count == 3
    header_sql = cur.execute.call_args_list[0][0][0]
    picked_sql = cur.execute.call_args_list[2][0][0]
    assert "Stt_PX" not in header_sql
    assert f"{repo.vp_db}.dbo.CtBH0" in picked_sql
    assert detail.picked_up is True

    cur_skip = MagicMock()
    cur_skip.fetchone.return_value = _sample_header_row("S1WH_PICKED", picked_up=0)
    cur_skip.fetchall.return_value = []
    with patch("app.repositories.voucher_repo.get_db_cursor", side_effect=_mock_cursor_ctx(cur_skip)):
        detail_skipped = repo.get_voucher_detail("S1WH_PICKED", db_mode="warehouse", include_picked_up=False)

    assert detail_skipped is not None
    assert cur_skip.execute.call_count == 2
    assert detail_skipped.picked_up is False


def test_row_to_header_schema_backward_compatible_without_picked_up_col():
    repo = VoucherRepository()
    schema = repo._row_to_header_schema(_sample_header_row("S1LEGACY", picked_up=None))
    assert schema.stt == "S1LEGACY"
    assert schema.picked_up is False


def test_pickup_list_short_circuits_when_all_candidates_picked_up():
    from app.repositories.pickup_repo import pickup_repository

    cur = MagicMock()
    cur.fetchall.side_effect = [
        [("K1000001",), ("K1000002",)],  # Step 1: 2 N5 candidates
        [("K1000001",), ("K1000002",)],  # Step 2: both already picked up
    ]

    with patch("app.repositories.pickup_repo.get_db_cursor", side_effect=_mock_cursor_ctx(cur)):
        slips = pickup_repository.list_ready_to_pickup(
            ma_ct="N5", ngay_ct1="2026-11-01", ngay_ct2="2026-11-30"
        )

    assert slips == []
    assert cur.execute.call_count == 2  # Step 3 CROSS APPLY/fn_TCVNToUnicode skipped
