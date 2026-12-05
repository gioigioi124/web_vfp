"""Hằng số và tiện ích SQL dùng chung cho phân hệ chứng từ VP_2014."""

from __future__ import annotations

import calendar
from datetime import date
from typing import Any, Dict, Optional, Tuple

from app.utils.errors import SqlUnavailableError, is_sql_connection_error

_DOC_SPECS: Dict[str, Dict[str, Any]] = {
    "purchase": {
        "header_table": "CtMH",
        "detail_table": "CtMH0",
        "default_ma_ct": "N1",
        "default_nh_ct": "1",
        "has_ngay_ps": True,
        "has_tax": True,
        "has_ma_nx": True,
        "has_posted": True,
        "detail_kind": "inventory",
    },
    "inv-io": {
        "header_table": "CtNX",
        "detail_table": "CtNX0",
        "default_ma_ct": "NX",
        "default_nh_ct": "1",
        "has_ngay_ps": True,
        "has_tax": False,
        "has_ma_nx": True,
        "has_posted": True,
        "detail_kind": "inventory",
    },
    "inv-transfer": {
        "header_table": "CtCK",
        "detail_table": "CtCK0",
        "default_ma_ct": "CK",
        "default_nh_ct": "2",
        "has_ngay_ps": True,
        "has_tax": False,
        "has_ma_nx": True,
        "has_posted": True,
        "detail_kind": "transfer",
    },
    "gl-voucher": {
        "header_table": "CtK",
        "detail_table": "CtK0",
        "default_ma_ct": "PK",
        "default_nh_ct": "1",
        "has_ngay_ps": False,
        "has_tax": False,
        "has_ma_nx": False,
        "has_posted": False,
        "detail_kind": "gl",
    },
}


def month_bounds(ngay_ct: Optional[str]) -> Tuple[str, str]:
    target = date.today()
    if ngay_ct and ngay_ct.strip():
        try:
            parts = [int(p) for p in ngay_ct.strip()[:10].split("-")]
            if len(parts) == 3:
                target = date(parts[0], parts[1], parts[2])
        except Exception:
            pass
    last_day = calendar.monthrange(target.year, target.month)[1]
    return (
        f"{target.year:04d}-{target.month:02d}-01",
        f"{target.year:04d}-{target.month:02d}-{last_day:02d}",
    )


def reraise_if_sql_unavailable(exc: Exception) -> None:
    if is_sql_connection_error(exc):
        raise SqlUnavailableError() from exc


def build_header_select_fragments(
    module_key: str, spec: Dict[str, Any], fn_uni: str
) -> Tuple[str, str, str, str, str]:
    """Tạo các đoạn SELECT chuẩn cho bảng header (dùng chung cho list_vouchers và get_voucher)."""
    posted_col = "ISNULL(h.Posted, 1)" if spec["has_posted"] else "ISNULL(h.Confirmed, 1)"
    tk_col = "RTRIM(ISNULL(h.Tk, ''))" if module_key != "gl-voucher" else "''"
    ma_nx_col = "RTRIM(ISNULL(h.Ma_Nx, ''))" if spec["has_ma_nx"] else "''"
    extra_hdr_cols = (
        "RTRIM(ISNULL(h.Ma_HD, '')), RTRIM(ISNULL(h.Ma_Bp, '')), RTRIM(ISNULL(h.Ma_Km, '')), RTRIM(ISNULL(h.Ma_Xe, ''))"
        if module_key != "gl-voucher"
        else "'', '', '', ''"
    )
    tax_cols = (
        "ISNULL(h.TTien_Nt0, 0), ISNULL(h.TTien_Nt3, 0), RTRIM(ISNULL(h.So_Ct0, '')), h.Ngay_Ct0, "
        "RTRIM(ISNULL(h.So_Seri0, '')), RTRIM(ISNULL(h.Ma_Thue, '')), ISNULL(h.Thue_GTGT, 0), "
        f"RTRIM(ISNULL(h.Tk3, '')), RTRIM(ISNULL(h.Tk_Du3, '')), RTRIM(ISNULL(h.Ma_DtGtGt, '')), {fn_uni}(ISNULL(h.Ten_DtGtGt, '')), ''"
        if spec["has_tax"]
        else (
            "ISNULL(h.TTien_Nt, 0), 0, '', NULL, '', '', 0, '', '', '', '', RTRIM(ISNULL(h.Ct_Di_Kem, ''))"
            if module_key == "gl-voucher"
            else "ISNULL(h.TTien_Nt, 0), 0, '', NULL, '', '', 0, '', '', '', '', ''"
        )
    )
    return posted_col, tk_col, ma_nx_col, extra_hdr_cols, tax_cols
