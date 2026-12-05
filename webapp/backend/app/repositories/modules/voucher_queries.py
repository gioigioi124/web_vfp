"""Mixin truy vấn đọc chứng từ cho các phân hệ VP_2014."""

from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional

from app.repositories.modules.specs import (
    _DOC_SPECS,
    build_header_select_fragments,
    month_bounds,
    reraise_if_sql_unavailable,
)
from app.repositories.voucher.helpers import increment_voucher_number
from app.schemas.module_voucher import (
    ModuleVoucherDetailResponse,
    ModuleVoucherDetailSchema,
    ModuleVoucherHeaderSchema,
    ModuleVoucherPageResponse,
)
from app.utils.sql_helpers import escape_sql_like

logger = logging.getLogger("app.repositories.module_voucher")


class ModuleVoucherQueryMixin:
    def _validate_module(self, module_key: str) -> Dict[str, Any]:
        spec = _DOC_SPECS.get(module_key)
        if not spec:
            raise ValueError(f"Phân hệ không hợp lệ: {module_key}")
        return spec

    def _exec_check_number(
        self,
        cur: Any,
        ma_dvcs: str,
        moi_sua: str,
        stt: str,
        ma_ct: str,
        ngay_ct: str,
        so_ct: str,
    ) -> bool:
        try:
            cur.execute(
                f"""
                SET NOCOUNT ON;
                DECLARE @p_Check bit = 0;
                EXEC {self.vp_db}.dbo.ST_Check_Number
                    @p_Ma_DvCs=?, @p_Moi_Sua=?, @p_Stt=?,
                    @p_Ma_Ct=?, @p_Ngay_Ct=?, @p_So_Ct=?,
                    @p_Check=@p_Check OUTPUT;
                SELECT @p_Check;
                """,
                [ma_dvcs or "S1", moi_sua or "M", stt or "", ma_ct, ngay_ct[:10], so_ct],
            )
            res = cur.fetchone()
            return bool(res[0]) if res else False
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            logger.warning(f"ST_Check_Number fallback check ({ma_ct}/{so_ct}): {exc}")
            return False

    def get_next_voucher_number(
        self,
        module_key: str,
        ma_ct: Optional[str] = None,
        ngay_ct: Optional[str] = None,
        ma_dvcs: str = "S1",
        cur: Optional[Any] = None,
    ) -> str:
        spec = self._validate_module(module_key)
        hdr = spec["header_table"]
        clean_ma_ct = (ma_ct or spec["default_ma_ct"]).strip().upper()
        d1, d2 = month_bounds(ngay_ct)
        lock_hint = "" if cur is not None else "WITH (NOLOCK)"

        def _query(sql: str, params: List[Any]) -> List[str]:
            if cur is not None:
                cur.execute(sql, params)
                rows = cur.fetchall()
            else:
                try:
                    with self._facade().get_db_cursor(self.vp_db) as c:
                        c.execute(sql, params)
                        rows = c.fetchall()
                except Exception as exc:
                    reraise_if_sql_unavailable(exc)
                    raise
            return [(r[0] or "").strip() for r in rows if r and r[0]]

        # 1. Try max So_Ct in the target month
        in_month = _query(
            f"""
            SELECT LTRIM(RTRIM(So_Ct))
            FROM {self.vp_db}.dbo.{hdr} {lock_hint}
            WHERE Ma_Ct = ? AND Ngay_Ct >= ? AND Ngay_Ct <= ? AND ISNULL(So_Ct, '') <> ''
            ORDER BY Ngay_Ct DESC, Stt DESC
            """,
            [clean_ma_ct, d1, d2],
        )
        best_val = -1
        best_str = ""
        for s in in_month:
            m = re.search(r"(\d+)$", s)
            if m:
                val = int(m.group(1))
                if val > best_val:
                    best_val = val
                    best_str = s

        if best_str:
            candidate = increment_voucher_number(best_str)
        else:
            # 2. Check VTSYS.dbo.DocumentNumber for prefix/last number
            last_rows = _query(
                f"""
                SELECT TOP 1 LTRIM(RTRIM(ISNULL(So_Ct_Last, '')))
                FROM {self.sys_db}.dbo.DocumentNumber {lock_hint}
                WHERE Ma_DvCs = ? AND Ma_Ct = ?
                """,
                [ma_dvcs or "S1", clean_ma_ct],
            )
            if last_rows and last_rows[0]:
                candidate = increment_voucher_number(last_rows[0])
            else:
                candidate = f"{clean_ma_ct}00001"

        if cur is not None:
            for _ in range(50):
                if not self._exec_check_number(cur, ma_dvcs, "M", "", clean_ma_ct, ngay_ct or d2, candidate):
                    break
                candidate = increment_voucher_number(candidate)
        return candidate

    def list_vouchers(
        self,
        module_key: str,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        ma_ct: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> ModuleVoucherPageResponse:
        spec = self._validate_module(module_key)
        safe_page = max(1, int(page))
        safe_size = max(1, min(500, int(page_size)))
        clean_q = (q or "").strip()
        clean_ma_ct = (ma_ct or "").strip().upper()

        hdr = spec["header_table"]
        dtl = spec["detail_table"]
        offset = (safe_page - 1) * safe_size

        where_parts: List[str] = []
        params: List[Any] = []
        if clean_ma_ct and clean_ma_ct != "ALL":
            where_parts.append("h.Ma_Ct = ?")
            params.append(clean_ma_ct)
        if from_date and from_date.strip():
            where_parts.append("h.Ngay_Ct >= ?")
            params.append(from_date.strip()[:10])
        if to_date and to_date.strip():
            where_parts.append("h.Ngay_Ct <= ?")
            params.append(to_date.strip()[:10])
        if clean_q:
            esc = f"%{escape_sql_like(clean_q.upper())}%"
            esc_uni = f"%{escape_sql_like(clean_q)}%"
            where_parts.append(
                f"(UPPER(RTRIM(ISNULL(h.So_Ct,''))) LIKE ? ESCAPE '\\' "
                f"OR UPPER(RTRIM(ISNULL(h.Ma_Dt,''))) LIKE ? ESCAPE '\\' "
                f"OR {self.fn_uni}(ISNULL(h.Dien_Giai0,'')) LIKE ? ESCAPE '\\')"
            )
            params.extend([esc, esc, esc_uni])

        where_sql = f"WHERE {' AND '.join(where_parts)}" if where_parts else ""
        posted_col, tk_col, ma_nx_col, extra_hdr_cols, tax_cols = build_header_select_fragments(
            module_key, spec, self.fn_uni
        )

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"SELECT COUNT(1), ISNULL(SUM(ISNULL(h.TTien_Nt, 0)), 0) "
                    f"FROM {self.vp_db}.dbo.{hdr} h WITH (NOLOCK) {where_sql}",
                    params,
                )
                agg = cur.fetchone()
                total_records = int(agg[0] or 0) if agg else 0
                total_amount = float(agg[1] or 0.0) if agg else 0.0

                items: List[ModuleVoucherHeaderSchema] = []
                if total_records > 0 and offset < total_records:
                    sql = f"""
                        ;WITH PageCTE AS (
                            SELECT h.Stt
                            FROM {self.vp_db}.dbo.{hdr} h WITH (NOLOCK)
                            {where_sql}
                            ORDER BY h.Ngay_Ct DESC, h.So_Ct DESC, h.Stt DESC
                            OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
                        )
                        SELECT
                            RTRIM(h.Stt),
                            RTRIM(ISNULL(h.Ma_DvCs, 'S1')),
                            RTRIM(ISNULL(h.Ma_Ct, '')),
                            RTRIM(ISNULL(h.Nh_Ct, '1')),
                            h.Ngay_Ct,
                            LTRIM(RTRIM(ISNULL(h.So_Ct, ''))),
                            LTRIM(RTRIM(ISNULL(h.Ma_Dt, ''))),
                            {self.fn_uni}(ISNULL(d.Ten_Dt, '')),
                            {self.fn_uni}(ISNULL(h.Ong_Ba, '')),
                            {self.fn_uni}(ISNULL(h.Dia_Chi, '')),
                            {self.fn_uni}(ISNULL(h.Dien_Giai0, '')),
                            {ma_nx_col},
                            {tk_col},
                            {extra_hdr_cols},
                            RTRIM(ISNULL(h.Ma_Tte, 'VND')),
                            ISNULL(h.Ty_Gia, 1),
                            {tax_cols},
                            ISNULL(h.TTien_Nt, 0),
                            {posted_col},
                            ISNULL(h.Confirmed, 1),
                            LTRIM(RTRIM(ISNULL(h.UserName, '')))
                        FROM PageCTE p
                        JOIN {self.vp_db}.dbo.{hdr} h WITH (NOLOCK) ON h.Stt = p.Stt
                        LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = h.Ma_Dt
                        ORDER BY h.Ngay_Ct DESC, h.So_Ct DESC, h.Stt DESC
                    """
                    cur.execute(sql, [*params, offset, safe_size])
                    rows = cur.fetchall()

                    stts = [(r[0] or "").strip() for r in rows if r[0]]
                    counts: Dict[str, int] = {}
                    if stts:
                        ph = ",".join(["?"] * len(stts))
                        cur.execute(
                            f"SELECT RTRIM(Stt), COUNT(1) FROM {self.vp_db}.dbo.{dtl} WITH (NOLOCK) "
                            f"WHERE Stt IN ({ph}) GROUP BY Stt",
                            stts,
                        )
                        for cr in cur.fetchall():
                            counts[(cr[0] or "").strip()] = int(cr[1] or 0)

                    for r in rows:
                        stt_val = (r[0] or "").strip()
                        items.append(
                            ModuleVoucherHeaderSchema(
                                stt=stt_val,
                                ma_dvcs=(r[1] or "S1").strip(),
                                ma_ct=(r[2] or "").strip(),
                                nh_ct=(r[3] or "1").strip(),
                                ngay_ct=r[4].strftime("%Y-%m-%d") if r[4] else "",
                                so_ct=(r[5] or "").strip(),
                                ma_dt=(r[6] or "").strip(),
                                ten_dt=(r[7] or "").strip(),
                                ong_ba=(r[8] or "").strip(),
                                dia_chi=(r[9] or "").strip(),
                                dien_giai0=(r[10] or "").strip(),
                                ma_nx=(r[11] or "").strip(),
                                tk=(r[12] or "").strip(),
                                ma_hd=(r[13] or "").strip(),
                                ma_bp=(r[14] or "").strip(),
                                ma_km=(r[15] or "").strip(),
                                ma_xe=(r[16] or "").strip(),
                                ma_tte=(r[17] or "VND").strip(),
                                ty_gia=float(r[18] or 1.0),
                                ttien_nt0=float(r[19] or 0.0),
                                ttien_nt3=float(r[20] or 0.0),
                                so_ct0=(r[21] or "").strip(),
                                ngay_ct0=r[22].strftime("%Y-%m-%d") if r[22] else None,
                                so_seri0=(r[23] or "").strip(),
                                ma_thue=(r[24] or "").strip(),
                                thue_gtgt=float(r[25] or 0.0),
                                tk3=(r[26] or "").strip(),
                                tk_du3=(r[27] or "").strip(),
                                ma_dtgtgt=(r[28] or "").strip(),
                                ten_dtgtgt=(r[29] or "").strip(),
                                ct_di_kem=(r[30] or "").strip(),
                                ttien_nt=float(r[31] or 0.0),
                                posted=bool(r[32]),
                                confirmed=bool(r[33]),
                                user_name=(r[34] or "").strip(),
                                item_count=counts.get(stt_val, 0),
                            )
                        )

                total_pages = max(1, (total_records + safe_size - 1) // safe_size)
                return ModuleVoucherPageResponse(
                    items=items,
                    total_records=total_records,
                    page=safe_page,
                    page_size=safe_size,
                    total_pages=total_pages,
                    total_amount=total_amount,
                )
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise

    def get_voucher(self, module_key: str, stt: str) -> Optional[ModuleVoucherDetailResponse]:
        spec = self._validate_module(module_key)
        clean_stt = (stt or "").strip()
        if not clean_stt:
            return None

        hdr = spec["header_table"]
        dtl = spec["detail_table"]
        kind = spec["detail_kind"]
        posted_col, tk_col, ma_nx_col, extra_hdr_cols, tax_cols = build_header_select_fragments(
            module_key, spec, self.fn_uni
        )

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"""
                    SELECT
                        RTRIM(h.Stt),
                        RTRIM(ISNULL(h.Ma_DvCs, 'S1')),
                        RTRIM(ISNULL(h.Ma_Ct, '')),
                        RTRIM(ISNULL(h.Nh_Ct, '1')),
                        h.Ngay_Ct,
                        LTRIM(RTRIM(ISNULL(h.So_Ct, ''))),
                        LTRIM(RTRIM(ISNULL(h.Ma_Dt, ''))),
                        {self.fn_uni}(ISNULL(d.Ten_Dt, '')),
                        {self.fn_uni}(ISNULL(h.Ong_Ba, '')),
                        {self.fn_uni}(ISNULL(h.Dia_Chi, '')),
                        {self.fn_uni}(ISNULL(h.Dien_Giai0, '')),
                        {ma_nx_col},
                        {tk_col},
                        {extra_hdr_cols},
                        RTRIM(ISNULL(h.Ma_Tte, 'VND')),
                        ISNULL(h.Ty_Gia, 1),
                        {tax_cols},
                        ISNULL(h.TTien_Nt, 0),
                        {posted_col},
                        ISNULL(h.Confirmed, 1),
                        LTRIM(RTRIM(ISNULL(h.UserName, '')))
                    FROM {self.vp_db}.dbo.{hdr} h WITH (NOLOCK)
                    LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = h.Ma_Dt
                    WHERE h.Stt = ?
                    """,
                    [clean_stt],
                )
                hr = cur.fetchone()
                if not hr:
                    return None

                if kind == "gl":
                    cur.execute(
                        f"""
                        SELECT
                            RTRIM(b.Stt0), RTRIM(b.Stt), ISNULL(b.Stt_NV, 1),
                            RTRIM(ISNULL(b.No_Co, 'N')), RTRIM(ISNULL(b.Tk, '')),
                            ISNULL(b.Tien_Nt, 0), ISNULL(b.Tien, 0),
                            {self.fn_uni}(ISNULL(b.Dien_Giai, '')),
                            RTRIM(ISNULL(b.Ma_Dt, '')), RTRIM(ISNULL(b.Ma_Bp, '')),
                            RTRIM(ISNULL(b.Ma_Km, '')), RTRIM(ISNULL(b.Ma_Sp, '')),
                            RTRIM(ISNULL(b.Ma_Hd, ''))
                        FROM {self.vp_db}.dbo.{dtl} b WITH (NOLOCK)
                        WHERE b.Stt = ? ORDER BY ISNULL(b.Stt_NV, 0), b.Stt0
                        """,
                        [clean_stt],
                    )
                    items = [
                        ModuleVoucherDetailSchema(
                            stt0=(r[0] or "").strip(),
                            stt=(r[1] or "").strip(),
                            stt_nv=int(r[2] or 1),
                            no_co=(r[3] or "N").strip(),
                            tk=(r[4] or "").strip(),
                            tien_nt=float(r[5] or 0.0),
                            tien=float(r[6] or 0.0),
                            dien_giai=(r[7] or "").strip(),
                            ma_dt=(r[8] or "").strip(),
                            ma_bp=(r[9] or "").strip(),
                            ma_km=(r[10] or "").strip(),
                            ma_sp=(r[11] or "").strip(),
                            ma_hd=(r[12] or "").strip(),
                        )
                        for r in cur.fetchall()
                    ]
                else:
                    kho_n_col = "RTRIM(ISNULL(b.Ma_KhoN, ''))" if kind == "transfer" else "''"
                    tien3_cols = (
                        "ISNULL(b.Tien_Nt3, 0), ISNULL(b.Tien3, 0)"
                        if spec["has_tax"]
                        else "0, 0"
                    )
                    cur.execute(
                        f"""
                        SELECT
                            RTRIM(b.Stt0), RTRIM(b.Stt),
                            RTRIM(ISNULL(b.Ma_Kho, '')), {kho_n_col},
                            RTRIM(ISNULL(b.Ma_Vt, '')), {self.fn_uni}(ISNULL(v.Ten_Vt, '')),
                            {self.fn_uni}(ISNULL(b.Dvt, '')),
                            ISNULL(b.He_So9, 1), ISNULL(b.So_Luong9, ISNULL(b.So_Luong, 0)),
                            ISNULL(b.Gia_Nt9, ISNULL(b.Gia_Nt, 0)), ISNULL(b.Gia9, ISNULL(b.Gia, 0)),
                            ISNULL(b.Tien_Nt9, ISNULL(b.Tien_Nt, 0)), ISNULL(b.Tien9, ISNULL(b.Tien, 0)),
                            ISNULL(b.So_Luong, 0), ISNULL(b.Gia_Nt, 0), ISNULL(b.Gia, 0),
                            ISNULL(b.Tien_Nt, 0), ISNULL(b.Tien, 0),
                            {tien3_cols},
                            ISNULL(b.Gia_Tb_TT, ' '),
                            RTRIM(ISNULL(b.Tk, '')), RTRIM(ISNULL(b.Tk_Du, '')),
                            RTRIM(ISNULL(b.Ma_Sp, ''))
                        FROM {self.vp_db}.dbo.{dtl} b WITH (NOLOCK)
                        LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = b.Ma_Vt
                        WHERE b.Stt = ? ORDER BY b.Stt0
                        """,
                        [clean_stt],
                    )
                    items = [
                        ModuleVoucherDetailSchema(
                            stt0=(r[0] or "").strip(),
                            stt=(r[1] or "").strip(),
                            ma_kho=(r[2] or "").strip(),
                            ma_kho_n=(r[3] or "").strip(),
                            ma_vt=(r[4] or "").strip(),
                            ten_vt=(r[5] or "").strip(),
                            dvt=(r[6] or "").strip(),
                            he_so9=float(r[7] or 1.0),
                            so_luong9=float(r[8] or 0.0),
                            gia_nt9=float(r[9] or 0.0),
                            gia9=float(r[10] or 0.0),
                            tien_nt9=float(r[11] or 0.0),
                            tien9=float(r[12] or 0.0),
                            so_luong=float(r[13] or 0.0),
                            gia_nt=float(r[14] or 0.0),
                            gia=float(r[15] or 0.0),
                            tien_nt=float(r[16] or 0.0),
                            tien=float(r[17] or 0.0),
                            tien_nt3=float(r[18] or 0.0),
                            tien3=float(r[19] or 0.0),
                            gia_tb_tt=(r[20] or " ").strip()[:1] or " ",
                            tk=(r[21] or "").strip(),
                            tk_du=(r[22] or "").strip(),
                            ma_sp=(r[23] or "").strip(),
                        )
                        for r in cur.fetchall()
                    ]

                return ModuleVoucherDetailResponse(
                    stt=(hr[0] or "").strip(),
                    ma_dvcs=(hr[1] or "S1").strip(),
                    ma_ct=(hr[2] or "").strip(),
                    nh_ct=(hr[3] or "1").strip(),
                    ngay_ct=hr[4].strftime("%Y-%m-%d") if hr[4] else "",
                    so_ct=(hr[5] or "").strip(),
                    ma_dt=(hr[6] or "").strip(),
                    ten_dt=(hr[7] or "").strip(),
                    ong_ba=(hr[8] or "").strip(),
                    dia_chi=(hr[9] or "").strip(),
                    dien_giai0=(hr[10] or "").strip(),
                    ma_nx=(hr[11] or "").strip(),
                    tk=(hr[12] or "").strip(),
                    ma_hd=(hr[13] or "").strip(),
                    ma_bp=(hr[14] or "").strip(),
                    ma_km=(hr[15] or "").strip(),
                    ma_xe=(hr[16] or "").strip(),
                    ma_tte=(hr[17] or "VND").strip(),
                    ty_gia=float(hr[18] or 1.0),
                    ttien_nt0=float(hr[19] or 0.0),
                    ttien_nt3=float(hr[20] or 0.0),
                    so_ct0=(hr[21] or "").strip(),
                    ngay_ct0=hr[22].strftime("%Y-%m-%d") if hr[22] else None,
                    so_seri0=(hr[23] or "").strip(),
                    ma_thue=(hr[24] or "").strip(),
                    thue_gtgt=float(hr[25] or 0.0),
                    tk3=(hr[26] or "").strip(),
                    tk_du3=(hr[27] or "").strip(),
                    ma_dtgtgt=(hr[28] or "").strip(),
                    ten_dtgtgt=(hr[29] or "").strip(),
                    ct_di_kem=(hr[30] or "").strip(),
                    ttien_nt=float(hr[31] or 0.0),
                    posted=bool(hr[32]),
                    confirmed=bool(hr[33]),
                    user_name=(hr[34] or "").strip(),
                    item_count=len(items),
                    items=items,
                )
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise
