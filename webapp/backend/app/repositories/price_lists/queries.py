"""Mixin truy vấn đọc danh sách & chi tiết bảng giá (VP_2014.dbo.BG & BG0)."""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

from app.schemas.price_list import (
    PriceListDetailResponse,
    PriceListDetailSchema,
    PriceListHeaderSchema,
    PriceListItemsPageResponse,
    PriceListPageResponse,
)
from app.utils.sql_helpers import escape_sql_like

logger = logging.getLogger("app.repositories.price_list")


class PriceListQueryMixin:
    def _get_ma_dvcs(self, cur: Any) -> str:
        cur.execute(f"SELECT TOP 1 Ma_DvCs FROM {self.sys_db}.dbo.DmDvCs WITH (NOLOCK)")
        row = cur.fetchone()
        return (row[0] or "").strip() if row and row[0] else "S1"

    def _lookup_vt_meta(self, codes: List[str]) -> Dict[str, Tuple[str, str]]:
        """Tra (Ten_Vt, Dvt) từ VTSYS.dbo.DmVt cho danh sách mã vật tư."""
        out: Dict[str, Tuple[str, str]] = {}
        clean_codes = sorted({c.strip().upper() for c in codes if c and c.strip()})
        if not clean_codes:
            return out
        try:
            with self._facade().get_db_cursor(self.sys_db) as cur:
                for i in range(0, len(clean_codes), 400):
                    chunk = clean_codes[i:i + 400]
                    ph = ",".join(["?"] * len(chunk))
                    cur.execute(
                        f"SELECT RTRIM(Ma_Vt), {self.fn_uni}(Ten_Vt), {self.fn_uni}(Dvt) "
                        f"FROM {self.sys_db}.dbo.DmVt WITH (NOLOCK) WHERE Ma_Vt IN ({ph})",
                        chunk,
                    )
                    for r in cur.fetchall():
                        out[(r[0] or "").strip().upper()] = (
                            (r[1] or "").strip(),
                            (r[2] or "").strip(),
                        )
        except Exception as e:
            logger.warning(f"DmVt lookup warning in PriceListRepository: {e}")
        return out

    def _lookup_dt_names(self, codes: List[str]) -> Dict[str, str]:
        out: Dict[str, str] = {}
        clean_codes = sorted({c.strip().upper() for c in codes if c and c.strip()})
        if not clean_codes:
            return out
        try:
            with self._facade().get_db_cursor(self.sys_db) as cur:
                for i in range(0, len(clean_codes), 400):
                    chunk = clean_codes[i:i + 400]
                    ph = ",".join(["?"] * len(chunk))
                    cur.execute(
                        f"SELECT RTRIM(Ma_Dt), {self.fn_uni}(Ten_Dt) "
                        f"FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE Ma_Dt IN ({ph})",
                        chunk,
                    )
                    for r in cur.fetchall():
                        out[(r[0] or "").strip().upper()] = (r[1] or "").strip()
        except Exception as e:
            logger.warning(f"DmDt lookup warning in PriceListRepository: {e}")
        return out

    def _build_header_where(
        self,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        so_ct: Optional[str] = None,
        ma_vm: Optional[str] = None,
        ma_dt: Optional[str] = None,
    ) -> Tuple[str, List[Any]]:
        where_clauses: List[str] = []
        params: List[Any] = []

        if from_date and from_date.strip():
            where_clauses.append("b.Ngay_Ct >= ?")
            params.append(from_date.strip()[:10])
        if to_date and to_date.strip():
            where_clauses.append("b.Ngay_Ct <= ?")
            params.append(to_date.strip()[:10])

        for col_name, raw_val in (("So_Ct", so_ct), ("Ma_Vm", ma_vm), ("Ma_Dt", ma_dt)):
            val = (raw_val or "").strip().upper()
            if val:
                where_clauses.append(
                    f"UPPER(LTRIM(RTRIM(ISNULL(b.{col_name}, '')))) LIKE ? ESCAPE '\\'"
                )
                params.append(f"%{escape_sql_like(val)}%")

        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        return where_sql, params

    def _fetch_bg0_counts(self, cur: Any, stts: List[str]) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        clean = [s for s in stts if s]
        if not clean:
            return counts
        for i in range(0, len(clean), 400):
            chunk = clean[i:i + 400]
            ph = ",".join(["?"] * len(chunk))
            cur.execute(
                f"SELECT RTRIM(Stt), COUNT(1) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) "
                f"WHERE Stt IN ({ph}) GROUP BY Stt",
                chunk,
            )
            for row in cur.fetchall():
                counts[(row[0] or "").strip()] = int(row[1] or 0)
        return counts

    def _bg_header_select_cols(self) -> str:
        return f"""
            SELECT
                RTRIM(b.Stt) AS Stt,
                RTRIM(b.Ma_DvCs) AS Ma_DvCs,
                b.Ngay_Ct,
                LTRIM(RTRIM(ISNULL(b.So_Ct, ''))) AS So_Ct,
                LTRIM(RTRIM(ISNULL(b.Ma_Dt, ''))) AS Ma_Dt,
                {self.fn_uni}(ISNULL(d.Ten_Dt, '')) AS Ten_Dt,
                LTRIM(RTRIM(ISNULL(b.Ma_Vm, ''))) AS Ma_Vm,
                {self.fn_uni}(ISNULL(vm.Ten_Vm, '')) AS Ten_Vm,
                RTRIM(b.Ma_Tte) AS Ma_Tte,
                ISNULL(b.Ty_Gia, 1) AS Ty_Gia,
                b.Ngay_Ct1,
                b.Ngay_Ct2,
                LTRIM(RTRIM(ISNULL(b.UserName, ''))) AS UserName,
                ISNULL(b.Confirmed, 1) AS Confirmed,
                ISNULL(b.Closed, '0') AS Closed
        """

    @staticmethod
    def _row_to_bg_header(r: Any, item_count: int = 0) -> PriceListHeaderSchema:
        return PriceListHeaderSchema(
            stt=(r[0] or "").strip(),
            ma_dvcs=(r[1] or "S1").strip(),
            ngay_ct=r[2].strftime("%Y-%m-%d") if r[2] else "",
            so_ct=(r[3] or "").strip(),
            ma_dt=(r[4] or "").strip(),
            ten_dt=(r[5] or "").strip(),
            ma_vm=(r[6] or "").strip(),
            ten_vm=(r[7] or "").strip(),
            ma_tte=(r[8] or "VND").strip(),
            ty_gia=float(r[9] or 1.0),
            ngay_ct1=r[10].strftime("%Y-%m-%d") if r[10] else None,
            ngay_ct2=r[11].strftime("%Y-%m-%d") if r[11] else None,
            user_name=(r[12] or "").strip(),
            confirmed=bool(r[13]),
            closed=(r[14] or "0").strip(),
            item_count=item_count,
        )

    def list_price_lists(
        self,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        so_ct: Optional[str] = None,
        ma_vm: Optional[str] = None,
        ma_dt: Optional[str] = None,
    ) -> List[PriceListHeaderSchema]:
        where_sql, params = self._build_header_where(
            from_date=from_date,
            to_date=to_date,
            so_ct=so_ct,
            ma_vm=ma_vm,
            ma_dt=ma_dt,
        )
        sql = f"""
            {self._bg_header_select_cols()}
            FROM {self.vp_db}.dbo.BG b WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = b.Ma_Dt
            LEFT JOIN {self.sys_db}.dbo.DmVm vm WITH (NOLOCK) ON vm.Ma_Vm = b.Ma_Vm
            {where_sql}
            ORDER BY LTRIM(RTRIM(ISNULL(b.So_Ct, ''))) ASC,
                     LTRIM(RTRIM(ISNULL(b.Ma_Vm, ''))) ASC,
                     b.Ngay_Ct DESC,
                     LTRIM(RTRIM(ISNULL(b.Ma_Dt, ''))) ASC,
                     b.Stt ASC
        """
        results: List[PriceListHeaderSchema] = []
        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(sql, params)
                rows = cur.fetchall()
                counts = self._fetch_bg0_counts(
                    cur, [(r[0] or "").strip() for r in rows]
                )
                for r in rows:
                    stt_val = (r[0] or "").strip()
                    results.append(self._row_to_bg_header(r, counts.get(stt_val, 0)))
        except Exception as e:
            logger.error(f"Error listing price lists (BG): {e}")
        return results

    def list_price_lists_paged(
        self,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        so_ct: Optional[str] = None,
        ma_vm: Optional[str] = None,
        ma_dt: Optional[str] = None,
        page: int = 1,
        page_size: int = 100,
    ) -> PriceListPageResponse:
        safe_page = max(1, int(page))
        safe_size = max(1, min(1000, int(page_size)))
        where_sql, params = self._build_header_where(
            from_date=from_date,
            to_date=to_date,
            so_ct=so_ct,
            ma_vm=ma_vm,
            ma_dt=ma_dt,
        )
        count_sql = f"SELECT COUNT(1) FROM {self.vp_db}.dbo.BG b WITH (NOLOCK) {where_sql}"
        offset = (safe_page - 1) * safe_size
        page_sql = f"""
            ;WITH PageBG AS (
                SELECT
                    b.Stt, b.Ma_DvCs, b.Ngay_Ct, b.So_Ct, b.Ma_Dt, b.Ma_Vm,
                    b.Ma_Tte, b.Ty_Gia, b.Ngay_Ct1, b.Ngay_Ct2, b.UserName,
                    b.Confirmed, b.Closed
                FROM {self.vp_db}.dbo.BG b WITH (NOLOCK)
                {where_sql}
                ORDER BY LTRIM(RTRIM(ISNULL(b.So_Ct, ''))) ASC,
                         LTRIM(RTRIM(ISNULL(b.Ma_Vm, ''))) ASC,
                         b.Ngay_Ct DESC,
                         LTRIM(RTRIM(ISNULL(b.Ma_Dt, ''))) ASC,
                         b.Stt ASC
                OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
            )
            {self._bg_header_select_cols()}
            FROM PageBG b
            LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = b.Ma_Dt
            LEFT JOIN {self.sys_db}.dbo.DmVm vm WITH (NOLOCK) ON vm.Ma_Vm = b.Ma_Vm
            ORDER BY LTRIM(RTRIM(ISNULL(b.So_Ct, ''))) ASC,
                     LTRIM(RTRIM(ISNULL(b.Ma_Vm, ''))) ASC,
                     b.Ngay_Ct DESC,
                     LTRIM(RTRIM(ISNULL(b.Ma_Dt, ''))) ASC,
                     b.Stt ASC
        """
        items: List[PriceListHeaderSchema] = []
        total_records = 0
        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(count_sql, params)
                cnt_row = cur.fetchone()
                total_records = int(cnt_row[0] or 0) if cnt_row else 0
                if total_records > 0 and offset < total_records:
                    cur.execute(page_sql, [*params, offset, safe_size])
                    rows = cur.fetchall()
                    counts = self._fetch_bg0_counts(
                        cur, [(r[0] or "").strip() for r in rows]
                    )
                    for r in rows:
                        stt_val = (r[0] or "").strip()
                        items.append(self._row_to_bg_header(r, counts.get(stt_val, 0)))
        except Exception as e:
            logger.error(f"Error listing paged price lists (BG): {e}")

        total_pages = max(1, (total_records + safe_size - 1) // safe_size)
        return PriceListPageResponse(
            items=items,
            total_records=total_records,
            page=safe_page,
            page_size=safe_size,
            total_pages=total_pages,
        )

    def get_price_list_items_page(
        self,
        stt: str,
        q: Optional[str] = None,
        offset: int = 0,
        limit: int = 500,
    ) -> PriceListItemsPageResponse:
        clean_stt = (stt or "").strip()
        safe_offset = max(0, int(offset))
        safe_limit = max(1, min(2000, int(limit)))
        clean_q = (q or "").strip()

        if not clean_stt:
            return PriceListItemsPageResponse(
                stt="",
                total_count=0,
                filtered_count=0,
                offset=safe_offset,
                limit=safe_limit,
                has_more=False,
                items=[],
            )

        total_count = 0
        filtered_count = 0
        items: List[PriceListDetailSchema] = []

        filter_join = ""
        filter_sql = ""
        filter_params: List[Any] = [clean_stt]
        if clean_q:
            esc = f"%{escape_sql_like(clean_q.upper())}%"
            esc_text = f"%{escape_sql_like(clean_q)}%"
            filter_join = f"LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = b0.Ma_Vt"
            filter_sql = (
                f" AND (UPPER(RTRIM(ISNULL(b0.Ma_Vt, ''))) LIKE ? ESCAPE '\\' "
                f"OR {self.fn_uni}(ISNULL(v.Ten_Vt, '')) LIKE ? ESCAPE '\\')"
            )
            filter_params.extend([esc, esc_text])

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"SELECT COUNT(1) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) WHERE Stt = ?",
                    [clean_stt],
                )
                row_total = cur.fetchone()
                total_count = int(row_total[0] or 0) if row_total else 0

                if clean_q:
                    cur.execute(
                        f"SELECT COUNT(1) FROM {self.vp_db}.dbo.BG0 b0 WITH (NOLOCK) "
                        f"{filter_join} WHERE b0.Stt = ?{filter_sql}",
                        filter_params,
                    )
                    row_filtered = cur.fetchone()
                    filtered_count = int(row_filtered[0] or 0) if row_filtered else 0
                else:
                    filtered_count = total_count

                if filtered_count > 0 and safe_offset < filtered_count:
                    items_sql = f"""
                        ;WITH PageItems AS (
                            SELECT b0.Stt0, b0.Stt, b0.Ma_Vt, b0.Dvt, b0.Gia, b0.CK
                            FROM {self.vp_db}.dbo.BG0 b0 WITH (NOLOCK)
                            {filter_join}
                            WHERE b0.Stt = ?{filter_sql}
                            ORDER BY RTRIM(b0.Ma_Vt) ASC, b0.Stt0 ASC
                            OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
                        )
                        SELECT
                            RTRIM(p.Stt0) AS Stt0,
                            RTRIM(p.Stt) AS Stt,
                            RTRIM(ISNULL(p.Ma_Vt, '')) AS Ma_Vt,
                            {self.fn_uni}(ISNULL(v.Ten_Vt, '')) AS Ten_Vt,
                            {self.fn_uni}(ISNULL(p.Dvt, '')) AS Dvt,
                            ISNULL(p.Gia, 0) AS Gia,
                            ISNULL(p.CK, 0) AS CK
                        FROM PageItems p
                        LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = p.Ma_Vt
                        ORDER BY RTRIM(p.Ma_Vt) ASC, p.Stt0 ASC
                    """
                    cur.execute(items_sql, [*filter_params, safe_offset, safe_limit])
                    items = [
                        PriceListDetailSchema(
                            stt0=(dr[0] or "").strip(),
                            stt=(dr[1] or "").strip(),
                            ma_vt=(dr[2] or "").strip(),
                            ten_vt=(dr[3] or "").strip(),
                            dvt=(dr[4] or "").strip(),
                            gia=float(dr[5] or 0.0),
                            ck=float(dr[6] or 0.0),
                        )
                        for dr in cur.fetchall()
                    ]
        except Exception as e:
            logger.error(f"Error getting paged BG0 items ({clean_stt}): {e}")

        return PriceListItemsPageResponse(
            stt=clean_stt,
            total_count=total_count,
            filtered_count=filtered_count,
            offset=safe_offset,
            limit=safe_limit,
            has_more=(safe_offset + len(items)) < filtered_count,
            items=items,
        )

    def get_price_list_detail(self, stt: str) -> Optional[PriceListDetailResponse]:
        clean_stt = (stt or "").strip()
        if not clean_stt:
            return None

        header_sql = f"""
            {self._bg_header_select_cols()}
            FROM {self.vp_db}.dbo.BG b WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = b.Ma_Dt
            LEFT JOIN {self.sys_db}.dbo.DmVm vm WITH (NOLOCK) ON vm.Ma_Vm = b.Ma_Vm
            WHERE b.Stt = ?
        """
        detail_sql = f"""
            SELECT
                RTRIM(b0.Stt0) AS Stt0,
                RTRIM(b0.Stt) AS Stt,
                RTRIM(ISNULL(b0.Ma_Vt, '')) AS Ma_Vt,
                {self.fn_uni}(ISNULL(v.Ten_Vt, '')) AS Ten_Vt,
                {self.fn_uni}(ISNULL(b0.Dvt, '')) AS Dvt,
                ISNULL(b0.Gia, 0) AS Gia,
                ISNULL(b0.CK, 0) AS CK
            FROM {self.vp_db}.dbo.BG0 b0 WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = b0.Ma_Vt
            WHERE b0.Stt = ?
            ORDER BY RTRIM(b0.Ma_Vt) ASC, b0.Stt0 ASC
        """
        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(header_sql, [clean_stt])
                hr = cur.fetchone()
                if not hr:
                    return None
                cur.execute(detail_sql, [clean_stt])
                items = [
                    PriceListDetailSchema(
                        stt0=(dr[0] or "").strip(),
                        stt=(dr[1] or "").strip(),
                        ma_vt=(dr[2] or "").strip(),
                        ten_vt=(dr[3] or "").strip(),
                        dvt=(dr[4] or "").strip(),
                        gia=float(dr[5] or 0.0),
                        ck=float(dr[6] or 0.0),
                    )
                    for dr in cur.fetchall()
                ]
                return PriceListDetailResponse(
                    stt=(hr[0] or "").strip(),
                    ma_dvcs=(hr[1] or "S1").strip(),
                    ngay_ct=hr[2].strftime("%Y-%m-%d") if hr[2] else "",
                    so_ct=(hr[3] or "").strip(),
                    ma_dt=(hr[4] or "").strip(),
                    ten_dt=(hr[5] or "").strip(),
                    ma_vm=(hr[6] or "").strip(),
                    ten_vm=(hr[7] or "").strip(),
                    ma_tte=(hr[8] or "VND").strip(),
                    ty_gia=float(hr[9] or 1.0),
                    ngay_ct1=hr[10].strftime("%Y-%m-%d") if hr[10] else None,
                    ngay_ct2=hr[11].strftime("%Y-%m-%d") if hr[11] else None,
                    user_name=(hr[12] or "").strip(),
                    confirmed=bool(hr[13]),
                    closed=(hr[14] or "0").strip(),
                    item_count=len(items),
                    items=items,
                )
        except Exception as e:
            logger.error(f"Error getting price list detail ({clean_stt}): {e}")
            return None
