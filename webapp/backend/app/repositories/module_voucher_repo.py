"""Facade repository cho các phân hệ chứng từ & báo cáo VP_2014.

Giữ nguyên toàn bộ public interface và các symbol module-level (`get_db_cursor`,
`get_db_transaction`, `voucher_repository`) để 100% tương thích với unit tests.
"""

from __future__ import annotations

from app.config import settings
from app.database import get_db_cursor, get_db_transaction
from app.repositories.modules import (
    GlReportMixin,
    ModuleVoucherMutationMixin,
    ModuleVoucherQueryMixin,
    ModuleVoucherValidationMixin,
    PartnerDebtReportMixin,
)
from app.repositories.modules.specs import (
    _DOC_SPECS,
    month_bounds as _month_bounds,
    reraise_if_sql_unavailable as _reraise_if_sql_unavailable,
)
from app.repositories.voucher_repo import voucher_repository
from app.utils.sql_helpers import escape_sql_like as _escape_like


class ModuleVoucherRepository(
    ModuleVoucherQueryMixin,
    ModuleVoucherValidationMixin,
    ModuleVoucherMutationMixin,
    PartnerDebtReportMixin,
    GlReportMixin,
):
    def __init__(self):
        self.vp_db = settings.DB_VP
        self.sys_db = settings.DB_SYS
        self.fn_uni = f"{self.vp_db}.dbo.fn_TCVNToUnicode"
        self.fn_tcvn = f"{self.vp_db}.dbo.fn_UnicodeToTCVN"

    def _facade(self):
        import app.repositories.module_voucher_repo as facade
        return facade


module_voucher_repository = ModuleVoucherRepository()

__all__ = [
    "ModuleVoucherRepository",
    "_DOC_SPECS",
    "_escape_like",
    "_month_bounds",
    "_reraise_if_sql_unavailable",
    "get_db_cursor",
    "get_db_transaction",
    "module_voucher_repository",
    "voucher_repository",
]
