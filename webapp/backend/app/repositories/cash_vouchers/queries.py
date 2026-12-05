"""Mixin truy vấn danh sách, chi tiết và sinh số chứng từ CtT / CtT0."""

from __future__ import annotations

from datetime import date
import logging
import math
import re
from typing import Any, Dict, List, Optional, Tuple

from app.repositories.voucher.helpers import increment_voucher_number
from app.schemas.cash_voucher import (
    CashVoucherDetailResponse,
    CashVoucherDetailSchema,
    CashVoucherHeaderSchema,
    CashVoucherListResponse,
    CashVoucherSummary,
)
from app.schemas.voucher import VoucherListPagination

logger = logging.getLogger("app.repositories.cash_voucher")

_NH_CT_BY_MA_CT: Dict[str, str] = {
    "C1": "1",  # Phiếu thu tiền mặt
    "C2": "2",  # Phiếu chi tiền mặt
    "C3": "1",  # Báo có ngân hàng
    "C4": "2",  # Báo nợ ngân hàng
}


class CashVoucherQueryMixin:
    def _build_where(
        self,
        ma_ct: Optional[str] = "C1",
        ngay_ct1: Optional[str] = None,
        ngay_ct2: Optional[str] = None,
        so_ct1: Optional[str] = None,
        so_ct2: Optional[str] = None,
        ma_dt: Optional[str] = None,
        ma_tte: Optional[str] = None,
        tk: Optional[str] = None,
        tien_nt1: Optional[float] = None,
        tien_nt2: Optional[float] = None,
        filter_by_user: Optional[str] = None,
        dien_giai: Optional[str] = None,
    ) -> Tuple[str, List[Any]]:
        where_clauses: List[str] = []
        params: List[Any] = []

        if ma_ct and ma_ct.strip().upper() not in ("ALL", ""):
            where_clauses.append("h.Ma_Ct = ?")
            params.append(ma_ct.strip().upper())
        else:
            where_clauses.append("h.Ma_Ct IN ('C1', 'C2', 'C3', 'C4')")

        if ngay_ct1:
            where_clauses.append("h.Ngay_Ct >= ?")
            params.append(ngay_ct1)
        if ngay_ct2:
            where_clauses.append("h.Ngay_Ct <= ?")
            params.append(ngay_ct2)
        if so_ct1:
            where_clauses.append("h.So_Ct >= ?")
            params.append(so_ct1)
        if so_ct2:
            where_clauses.append("h.So_Ct <= ?")
            params.append(so_ct2)
        if ma_dt:
            where_clauses.append("h.Ma_Dt0 = ?")
            params.append(ma_dt.strip().upper())
        if ma_tte:
            where_clauses.append("h.Ma_Tte = ?")
            params.append(ma_tte.strip().upper())
        if tien_nt1 is not None:
            where_clauses.append("h.TTien_Nt0 >= ?")
            params.append(tien_nt1)
        if tien_nt2 is not None:
            where_clauses.append("h.TTien_Nt0 <= ?")
            params.append(tien_nt2)
        if filter_by_user and filter_by_user.strip():
            where_clauses.append("h.UserName = ?")
            params.append(filter_by_user.strip())
        if dien_giai and dien_giai.strip():
            where_clauses.append(f"{self.fn_uni}(h.Dien_Giai0) LIKE ?")
            params.append(f"%{dien_giai.strip()}%")
        if tk and tk.strip():
            tk_like = f"{tk.strip()}%"
            where_clauses.append(
                f"EXISTS (SELECT 1 FROM {self.vp_db}.dbo.CtT0 dv WITH (NOLOCK) "
                f"WHERE dv.Stt = h.Stt AND (dv.Tk_No LIKE ? OR dv.Tk_Co LIKE ?))"
            )
            params.extend([tk_like, tk_like])

        return " AND ".join(where_clauses), params

    def _row_to_header(self, r: Any) -> CashVoucherHeaderSchema:
        ma_ct = (r[2] or "C1").strip().upper()
        nh_ct = (r[4] or _NH_CT_BY_MA_CT.get(ma_ct, "1")).strip()
        tk_no_first = (r[29] or "").strip() if len(r) > 29 else ""
        tk_co_first = (r[30] or "").strip() if len(r) > 30 else ""
        # Thu (Nh_Ct == 1): TK chính là Tk_No, đối ứng là Tk_Co; Chi (Nh_Ct == 2): ngược lại
        if nh_ct == "1":
            tk_chinh, tk_doi_ung = tk_no_first, tk_co_first
        else:
            tk_chinh, tk_doi_ung = tk_co_first, tk_no_first

        return CashVoucherHeaderSchema(
            stt=(r[0] or "").strip(),
            ma_dvcs=(r[1] or "S1").strip(),
            ma_ct=ma_ct,
            kieu_ct=(r[3] or " "),
            nh_ct=nh_ct,
            ngay_ct=r[5].strftime("%Y-%m-%d") if r[5] else "",
            so_ct=(r[6] or "").strip(),
            so_seri=(r[7] or "").strip(),
            ma_tte=(r[8] or "VND").strip(),
            ty_gia=float(r[9] or 1.0),
            ma_dt0=(r[10] or "").strip(),
            ong_ba=(r[11] or "").strip(),
            dia_chi=(r[12] or "").strip(),
            dien_giai0=(r[13] or "").strip(),
            desc_en0=(r[14] or "").strip(),
            ttien_nt=float(r[15] or 0.0),
            ttien=float(r[16] or 0.0),
            ttien_nt3=float(r[17] or 0.0),
            ttien3=float(r[18] or 0.0),
            ttien_nt0=float(r[19] or 0.0),
            ttien0=float(r[20] or 0.0),
            han_tt=int(r[21] or 0),
            ct_di_kem=(r[22] or "").strip(),
            so_ct0=(r[23] or "").strip(),
            ngay_ct0=r[24].strftime("%Y-%m-%d") if r[24] else None,
            user_name=(r[25] or "").strip(),
            posted=bool(r[26]) if r[26] is not None else False,
            confirmed=bool(r[27]) if r[27] is not None else True,
            printed=bool(r[28]) if r[28] is not None else False,
            ten_dt0=(r[31] or "").strip() if len(r) > 31 else "",
            tk_chinh=tk_chinh,
            tk_doi_ung=tk_doi_ung,
        )

    def list_cash_vouchers(
        self,
        ma_ct: Optional[str] = "C1",
        ngay_ct1: Optional[str] = None,
        ngay_ct2: Optional[str] = None,
        so_ct1: Optional[str] = None,
        so_ct2: Optional[str] = None,
        ma_dt: Optional[str] = None,
        ma_tte: Optional[str] = None,
        tk: Optional[str] = None,
        tien_nt1: Optional[float] = None,
        tien_nt2: Optional[float] = None,
        filter_by_user: Optional[str] = None,
        dien_giai: Optional[str] = None,
        page: int = 1,
        page_size: int = 50,
    ) -> CashVoucherListResponse:
        page = max(1, page)
        page_size = max(1, min(page_size, 500))
        offset = (page - 1) * page_size

        where_sql, params = self._build_where(
            ma_ct=ma_ct,
            ngay_ct1=ngay_ct1,
            ngay_ct2=ngay_ct2,
            so_ct1=so_ct1,
            so_ct2=so_ct2,
            ma_dt=ma_dt,
            ma_tte=ma_tte,
            tk=tk,
            tien_nt1=tien_nt1,
            tien_nt2=tien_nt2,
            filter_by_user=filter_by_user,
            dien_giai=dien_giai,
        )

        summary_sql = f"""
            SELECT
                COUNT(1) AS total_count,
                ISNULL(SUM(h.TTien_Nt), 0) AS total_ttien_nt,
                ISNULL(SUM(h.TTien), 0) AS total_ttien,
                ISNULL(SUM(h.TTien_Nt3), 0) AS total_ttien_nt3,
                ISNULL(SUM(h.TTien3), 0) AS total_ttien3,
                ISNULL(SUM(h.TTien_Nt0), 0) AS total_ttien_nt0,
                ISNULL(SUM(h.TTien0), 0) AS total_ttien0
            FROM {self.vp_db}.dbo.CtT h WITH (NOLOCK)
            WHERE {where_sql}
        """

        data_sql = f"""
            WITH Page AS (
                SELECT h.*
                FROM {self.vp_db}.dbo.CtT h WITH (NOLOCK)
                WHERE {where_sql}
                ORDER BY h.Ngay_Ct DESC, h.So_Ct DESC, h.Stt DESC
                OFFSET ? ROWS FETCH NEXT ? ROWS ONLY
            )
            SELECT
                h.Stt, h.Ma_DvCs, h.Ma_Ct, h.Kieu_Ct, h.Nh_Ct,
                h.Ngay_Ct, h.So_Ct, h.So_Seri, h.Ma_Tte, h.Ty_Gia,
                h.Ma_Dt0,
                {self.fn_uni}(h.Ong_Ba) AS Ong_Ba,
                {self.fn_uni}(h.Dia_Chi) AS Dia_Chi,
                {self.fn_uni}(h.Dien_Giai0) AS Dien_Giai0,
                {self.fn_uni}(h.Desc_EN0) AS Desc_EN0,
                h.TTien_Nt, h.TTien, h.TTien_Nt3, h.TTien3, h.TTien_Nt0, h.TTien0,
                h.Han_Tt,
                {self.fn_uni}(h.Ct_Di_Kem) AS Ct_Di_Kem,
                h.So_Ct0, h.Ngay_Ct0,
                h.UserName, h.Posted, h.Confirmed, h.Printed,
                d0.Tk_No, d0.Tk_Co,
                {self.fn_uni}(c.Ten_Dt) AS Ten_Dt0
            FROM Page h
            OUTER APPLY (
                SELECT TOP 1 d.Tk_No, d.Tk_Co
                FROM {self.vp_db}.dbo.CtT0 d WITH (NOLOCK)
                WHERE d.Stt = h.Stt
                ORDER BY d.Stt_Nv ASC, d.Stt0 ASC
            ) d0
            LEFT JOIN {self.sys_db}.dbo.DmDt c WITH (NOLOCK) ON c.Ma_Dt = h.Ma_Dt0
            ORDER BY h.Ngay_Ct DESC, h.So_Ct DESC, h.Stt DESC
        """

        total_records = 0
        summary = CashVoucherSummary()
        items: List[CashVoucherHeaderSchema] = []

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(summary_sql, params)
                sum_row = cur.fetchone()
                if sum_row:
                    total_records = int(sum_row[0] or 0)
                    summary = CashVoucherSummary(
                        total_ttien_nt=float(sum_row[1] or 0.0),
                        total_ttien=float(sum_row[2] or 0.0),
                        total_ttien_nt3=float(sum_row[3] or 0.0),
                        total_ttien3=float(sum_row[4] or 0.0),
                        total_ttien_nt0=float(sum_row[5] or 0.0),
                        total_ttien0=float(sum_row[6] or 0.0),
                    )
                if total_records > 0:
                    cur.execute(data_sql, [*params, offset, page_size])
                    for r in cur.fetchall():
                        items.append(self._row_to_header(r))
                    items.reverse()
        except Exception as e:
            logger.error(f"Error querying cash vouchers (CtT): {e}")

        total_pages = math.ceil(total_records / page_size) if total_records > 0 else 1
        pagination = VoucherListPagination(
            page=page,
            page_size=page_size,
            total_records=total_records,
            total_pages=total_pages,
            has_next=page < total_pages,
        )
        return CashVoucherListResponse(items=items, pagination=pagination, summary=summary)

    def get_cash_voucher_detail(self, stt: str) -> Optional[CashVoucherDetailResponse]:
        clean_stt = (stt or "").strip()
        if not clean_stt:
            return None

        header_sql = f"""
            SELECT
                h.Stt, h.Ma_DvCs, h.Ma_Ct, h.Kieu_Ct, h.Nh_Ct,
                h.Ngay_Ct, h.So_Ct, h.So_Seri, h.Ma_Tte, h.Ty_Gia,
                h.Ma_Dt0,
                {self.fn_uni}(h.Ong_Ba) AS Ong_Ba,
                {self.fn_uni}(h.Dia_Chi) AS Dia_Chi,
                {self.fn_uni}(h.Dien_Giai0) AS Dien_Giai0,
                {self.fn_uni}(h.Desc_EN0) AS Desc_EN0,
                h.TTien_Nt, h.TTien, h.TTien_Nt3, h.TTien3, h.TTien_Nt0, h.TTien0,
                h.Han_Tt,
                {self.fn_uni}(h.Ct_Di_Kem) AS Ct_Di_Kem,
                h.So_Ct0, h.Ngay_Ct0,
                h.UserName, h.Posted, h.Confirmed, h.Printed,
                '' AS Tk_No, '' AS Tk_Co,
                {self.fn_uni}(c.Ten_Dt) AS Ten_Dt0
            FROM {self.vp_db}.dbo.CtT h WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt c WITH (NOLOCK) ON c.Ma_Dt = h.Ma_Dt0
            WHERE h.Stt = ?
        """

        detail_sql = f"""
            SELECT
                d.Stt0, d.Stt, d.Stt_Nv,
                d.Tien_Nt, d.Tien, d.Tien_Nt3, d.Tien3,
                d.Ma_Dt, d.Ma_Hd, d.Ma_Bp, d.Ma_Km, d.Ma_Sp,
                d.Tk_No, d.Tk_Co, d.Tk_No3, d.Tk_Co3,
                {self.fn_uni}(d.Dien_Giai) AS Dien_Giai,
                {self.fn_uni}(d.Desc_EN) AS Desc_EN,
                d.Ma_Thue, d.Thue_GtGt, d.Ma_DtGtGt,
                {self.fn_uni}(d.Ten_DtGtGt) AS Ten_DtGtGt,
                d.Ngay_Ct0, d.So_Ct0, d.So_Seri0, d.Loai_VAT, d.Dieu_Chinh,
                {self.fn_uni}(dt.Ten_Dt) AS Ten_Dt,
                {self.fn_uni}(tno.Ten_Tk) AS Ten_Tk_No,
                {self.fn_uni}(tco.Ten_Tk) AS Ten_Tk_Co,
                {self.fn_uni}(bp.Ten_Bp) AS Ten_Bp,
                {self.fn_uni}(hd.Ten_HD) AS Ten_HD
            FROM {self.vp_db}.dbo.CtT0 d WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt dt WITH (NOLOCK) ON dt.Ma_Dt = d.Ma_Dt
            LEFT JOIN {self.sys_db}.dbo.DmTk tno WITH (NOLOCK) ON tno.Tk = d.Tk_No
            LEFT JOIN {self.sys_db}.dbo.DmTk tco WITH (NOLOCK) ON tco.Tk = d.Tk_Co
            LEFT JOIN {self.sys_db}.dbo.DmBp bp WITH (NOLOCK) ON bp.Ma_Bp = d.Ma_Bp
            LEFT JOIN {self.sys_db}.dbo.DmHd hd WITH (NOLOCK) ON hd.Ma_Hd = d.Ma_Hd
            WHERE d.Stt = ?
            ORDER BY ISNULL(d.Stt_Nv, 0) ASC, d.Stt0 ASC
        """

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(header_sql, [clean_stt])
                hr = cur.fetchone()
                if not hr:
                    return None
                header = self._row_to_header(hr)

                cur.execute(detail_sql, [clean_stt])
                items: List[CashVoucherDetailSchema] = []
                for dr in cur.fetchall():
                    items.append(
                        CashVoucherDetailSchema(
                            stt0=(dr[0] or "").strip(),
                            stt=(dr[1] or "").strip(),
                            stt_nv=int(dr[2] or (len(items) + 1)),
                            tien_nt=float(dr[3] or 0.0),
                            tien=float(dr[4] or 0.0),
                            tien_nt3=float(dr[5] or 0.0),
                            tien3=float(dr[6] or 0.0),
                            ma_dt=(dr[7] or "").strip(),
                            ma_hd=(dr[8] or "").strip(),
                            ma_bp=(dr[9] or "").strip(),
                            ma_km=(dr[10] or "").strip(),
                            ma_sp=(dr[11] or "").strip(),
                            tk_no=(dr[12] or "").strip(),
                            tk_co=(dr[13] or "").strip(),
                            tk_no3=(dr[14] or "").strip(),
                            tk_co3=(dr[15] or "").strip(),
                            dien_giai=(dr[16] or "").strip(),
                            desc_en=(dr[17] or "").strip(),
                            ma_thue=(dr[18] or "").strip(),
                            thue_gtgt=float(dr[19] or 0.0),
                            ma_dtgtgt=(dr[20] or "").strip(),
                            ten_dtgtgt=(dr[21] or "").strip(),
                            ngay_ct0=dr[22].strftime("%Y-%m-%d") if dr[22] else None,
                            so_ct0=(dr[23] or "").strip(),
                            so_seri0=(dr[24] or "").strip(),
                            loai_vat=(dr[25] or "1").strip(),
                            dieu_chinh=(dr[26] or "K").strip(),
                            ten_dt=(dr[27] or "").strip(),
                            ten_tk_no=(dr[28] or "").strip(),
                            ten_tk_co=(dr[29] or "").strip(),
                            ten_bp=(dr[30] or "").strip(),
                            ten_hd=(dr[31] or "").strip(),
                        )
                    )

                if items:
                    if header.nh_ct == "1":
                        header.tk_chinh = items[0].tk_no or ""
                        header.tk_doi_ung = items[0].tk_co or ""
                    else:
                        header.tk_chinh = items[0].tk_co or ""
                        header.tk_doi_ung = items[0].tk_no or ""

                return CashVoucherDetailResponse(**header.model_dump(), items=items)
        except Exception as e:
            logger.error(f"Error getting cash voucher detail ({clean_stt}): {e}")
            return None

    def get_next_voucher_number(
        self,
        ma_dvcs: str = "S1",
        ma_ct: str = "C1",
        ngay_ct: Optional[str] = None,
        cur: Optional[Any] = None,
    ) -> str:
        clean_ma_ct = (ma_ct or "C1").strip().upper()
        facade = self._facade()
        month_start, next_month_start, _ = facade.voucher_repository._month_date_bounds(ngay_ct)
        lock_hint = "" if cur is not None else "WITH (NOLOCK)"

        def _query_rows(sql: str, params: List[Any]) -> List[str]:
            try:
                if cur is not None:
                    cur.execute(sql, params)
                    fetched = cur.fetchall()
                else:
                    with facade.get_db_cursor(self.vp_db) as c:
                        c.execute(sql, params)
                        fetched = c.fetchall()
                return [r[0] for r in fetched if r and r[0] and isinstance(r[0], str)]
            except Exception as e:
                logger.warning(f"Error querying max CtT.So_Ct ({clean_ma_ct}): {e}")
                return []

        rows = _query_rows(
            f"""
            SELECT RTRIM(So_Ct)
            FROM {self.vp_db}.dbo.CtT {lock_hint}
            WHERE Ma_Ct = ? AND Ngay_Ct >= ? AND Ngay_Ct < ?
            """,
            [clean_ma_ct, month_start, next_month_start],
        )

        max_num = 0
        pad_len = 6
        best_prefix = ""
        for s in rows:
            m = re.match(r"^(.*?)(\d+)$", s.strip())
            if m:
                num = int(m.group(2))
                if num >= max_num:
                    max_num = num
                    best_prefix = m.group(1)
                    pad_len = max(6 if not best_prefix else 4, len(m.group(2)))

        if not rows:
            latest = _query_rows(
                f"SELECT TOP 1 RTRIM(So_Ct) FROM {self.vp_db}.dbo.CtT {lock_hint} WHERE Ma_Ct = ? ORDER BY Ngay_Ct DESC, Stt DESC",
                [clean_ma_ct],
            )
            for s in latest:
                m = re.match(r"^(.*?)(\d+)$", s.strip())
                if m:
                    best_prefix = m.group(1)
                    pad_len = max(6 if not best_prefix else 4, len(m.group(2)))
                    break

        candidate = f"{best_prefix}{str(max_num + 1).zfill(pad_len)}"
        check_ngay = ngay_ct or date.today().strftime("%Y-%m-%d")

        try:
            if cur is not None:
                for _ in range(500):
                    if not facade.voucher_repository._exec_check_number(
                        cur, self.vp_db, ma_dvcs or "S1", "M", "", clean_ma_ct, check_ngay, candidate
                    ):
                        return candidate
                    candidate = increment_voucher_number(candidate)
            else:
                with facade.get_db_cursor(self.vp_db) as c:
                    for _ in range(500):
                        if not facade.voucher_repository._exec_check_number(
                            c, self.vp_db, ma_dvcs or "S1", "M", "", clean_ma_ct, check_ngay, candidate
                        ):
                            return candidate
                        candidate = increment_voucher_number(candidate)
        except Exception:
            pass

        return candidate
