"""Facade repository cho Chứng từ Tiền mặt / Ngân hàng (CtT / CtT0), Sổ quỹ và Báo có.

Giữ nguyên toàn bộ public interface và các symbol module-level (`get_db_cursor`,
`get_db_transaction`, `voucher_repository`) để 100% tương thích unit tests.
"""

from __future__ import annotations

from app.config import settings
from app.database import get_db_cursor, get_db_transaction
from app.repositories.cash_vouchers import (
    BaoCoImportMixin,
    CashLedgerMixin,
    CashVoucherMutationMixin,
    CashVoucherQueryMixin,
    _CTT0_BATCH_SIZE,
    _NH_CT_BY_MA_CT,
)
from app.repositories.voucher_repo import voucher_repository
from app.utils.excel_parser import (
    clean_cell_text as _clean_cell_text,
    parse_amount as _parse_amount,
    parse_excel_date as _parse_excel_date,
    parse_tabular_upload,
    parse_xlsx_rows,
)


class CashVoucherRepository(
    CashVoucherQueryMixin,
    CashVoucherMutationMixin,
    CashLedgerMixin,
    BaoCoImportMixin,
):
    def __init__(self):
        self.vp_db = settings.DB_VP
        self.sys_db = settings.DB_SYS
        self.fn_uni = f"{self.vp_db}.dbo.fn_TCVNToUnicode"
        self.fn_tcvn = f"{self.vp_db}.dbo.fn_UnicodeToTCVN"

    def _facade(self):
        import app.repositories.cash_voucher_repo as facade
        return facade


cash_voucher_repository = CashVoucherRepository()

__all__ = [
    "CashVoucherRepository",
    "_CTT0_BATCH_SIZE",
    "_NH_CT_BY_MA_CT",
    "_clean_cell_text",
    "_parse_amount",
    "_parse_excel_date",
    "cash_voucher_repository",
    "get_db_cursor",
    "get_db_transaction",
    "parse_tabular_upload",
    "parse_xlsx_rows",
    "voucher_repository",
]
