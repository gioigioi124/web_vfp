"""Facade repository cho quản lý Bảng giá (VP_2014.dbo.BG & BG0).

Giữ nguyên toàn bộ public interface và các symbol module-level (`get_db_cursor`,
`get_db_transaction`, `voucher_repository`, `price_repository`) để 100% tương thích unit tests.
"""

from __future__ import annotations

from app.config import settings
from app.database import get_db_cursor, get_db_transaction
from app.repositories.price_lists import (
    PriceListExportMixin,
    PriceListImportMixin,
    PriceListMutationMixin,
    PriceListQueryMixin,
    _PreviewTokenStore,
)
from app.repositories.price_repo import price_repository
from app.repositories.voucher_repo import voucher_repository
from app.utils.sql_helpers import escape_sql_like as _escape_sql_like


class PriceListRepository(
    PriceListQueryMixin,
    PriceListMutationMixin,
    PriceListImportMixin,
    PriceListExportMixin,
):
    def __init__(self):
        self.vp_db = settings.DB_VP
        self.sys_db = settings.DB_SYS
        self.fn_uni = f"{self.vp_db}.dbo.fn_TCVNToUnicode"
        self._preview_store = _PreviewTokenStore()

    def _facade(self):
        import app.repositories.price_list_repo as facade
        return facade


price_list_repository = PriceListRepository()

__all__ = [
    "PriceListRepository",
    "_PreviewTokenStore",
    "_escape_sql_like",
    "get_db_cursor",
    "get_db_transaction",
    "price_list_repository",
    "price_repository",
    "voucher_repository",
]
