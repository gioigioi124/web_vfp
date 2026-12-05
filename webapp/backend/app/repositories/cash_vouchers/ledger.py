"""Mixin truy vấn Sổ quỹ / Sổ tiền gửi ngân hàng (CdK + SoCai)."""

from __future__ import annotations

import calendar
from datetime import date
import logging
from typing import List, Optional

from app.schemas.cash_voucher import CashLedgerEntry, CashLedgerResponse

logger = logging.getLogger("app.repositories.cash_voucher")


class CashLedgerMixin:
    def get_cash_ledger(
        self,
        tk: str = "11212",
        ngay_bd: Optional[str] = None,
        ngay_kt: Optional[str] = None,
    ) -> CashLedgerResponse:
        today = date.today()
        last_day = calendar.monthrange(today.year, today.month)[1]
        start_str = (ngay_bd or "").strip()[:10] or f"{today.year:04d}-{today.month:02d}-01"
        end_str = (ngay_kt or "").strip()[:10] or f"{today.year:04d}-{today.month:02d}-{last_day:02d}"
        tk_clean = (tk or "11212").strip() or "11212"
        tk_like = f"{tk_clean}%"

        ten_tk = ""
        du_dau = 0.0
        tong_thu = 0.0
        tong_chi = 0.0
        entries: List[CashLedgerEntry] = []

        opening_sql = f"""
            SELECT
                ISNULL((
                    SELECT SUM(ISNULL(Du_No0, 0) - ISNULL(Du_Co0, 0))
                    FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                    WHERE RTRIM(Tk) LIKE ?
                ), 0)
                +
                ISNULL((
                    SELECT SUM(ISNULL(Tien, 0))
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Ngay_Ct < ? AND RTRIM(Tk_No) LIKE ?
                ), 0)
                -
                ISNULL((
                    SELECT SUM(ISNULL(Tien, 0))
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Ngay_Ct < ? AND RTRIM(Tk_Co) LIKE ?
                ), 0)
        """

        ledger_sql = f"""
            SELECT TOP (5000)
                RTRIM(t.Stt) AS Stt,
                RTRIM(t.Ma_Ct) AS Ma_Ct,
                t.Ngay_Ct,
                RTRIM(t.So_Ct) AS So_Ct,
                RTRIM(ISNULL(t.Ma_Dt, '')) AS Ma_Dt,
                {self.fn_uni}(COALESCE(c.Ten_Dt, t.Ong_Ba, '')) AS Ten_Dt,
                {self.fn_uni}(t.Dien_Giai) AS Dien_Giai,
                RTRIM(ISNULL(t.Tk_Doi_Ung, '')) AS Tk_Doi_Ung,
                t.Ps_Thu,
                t.Ps_Chi
            FROM (
                SELECT
                    Stt, Ma_Ct, Ngay_Ct, So_Ct,
                    COALESCE(NULLIF(RTRIM(Ma_Dt_Co), ''), RTRIM(Ma_Dt0)) AS Ma_Dt,
                    Ong_Ba, Dien_Giai, Stt_Bt,
                    Tk_Co AS Tk_Doi_Ung,
                    ISNULL(Tien, 0) AS Ps_Thu,
                    CAST(0 AS float) AS Ps_Chi
                FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                WHERE Ngay_Ct >= ? AND Ngay_Ct <= ? AND RTRIM(Tk_No) LIKE ?
                UNION ALL
                SELECT
                    Stt, Ma_Ct, Ngay_Ct, So_Ct,
                    COALESCE(NULLIF(RTRIM(Ma_Dt_No), ''), RTRIM(Ma_Dt0)) AS Ma_Dt,
                    Ong_Ba, Dien_Giai, Stt_Bt,
                    Tk_No AS Tk_Doi_Ung,
                    CAST(0 AS float) AS Ps_Thu,
                    ISNULL(Tien, 0) AS Ps_Chi
                FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                WHERE Ngay_Ct >= ? AND Ngay_Ct <= ? AND RTRIM(Tk_Co) LIKE ?
            ) t
            LEFT JOIN {self.sys_db}.dbo.DmDt c WITH (NOLOCK) ON c.Ma_Dt = t.Ma_Dt
            ORDER BY t.Ngay_Ct ASC, t.So_Ct ASC, t.Stt ASC, t.Stt_Bt ASC
        """

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"SELECT TOP 1 {self.fn_uni}(Ten_Tk) FROM {self.sys_db}.dbo.DmTk WITH (NOLOCK) WHERE RTRIM(Tk) = ?",
                    [tk_clean],
                )
                tr = cur.fetchone()
                if tr and tr[0]:
                    ten_tk = tr[0].strip()

                cur.execute(opening_sql, [tk_like, start_str, tk_like, start_str, tk_like])
                r_open = cur.fetchone()
                if r_open:
                    du_dau = float(r_open[0] or 0.0)

                cur.execute(ledger_sql, [start_str, end_str, tk_like, start_str, end_str, tk_like])
                running = du_dau
                for r in cur.fetchall():
                    ps_thu = float(r[8] or 0.0)
                    ps_chi = float(r[9] or 0.0)
                    if ps_thu == 0 and ps_chi == 0:
                        continue
                    tong_thu += ps_thu
                    tong_chi += ps_chi
                    running += ps_thu - ps_chi
                    entries.append(
                        CashLedgerEntry(
                            stt=(r[0] or "").strip(),
                            ma_ct=(r[1] or "").strip(),
                            ngay_ct=r[2].strftime("%Y-%m-%d") if r[2] else "",
                            so_ct=(r[3] or "").strip(),
                            ma_dt=(r[4] or "").strip(),
                            ten_dt=(r[5] or "").strip(),
                            dien_giai=(r[6] or "").strip(),
                            tk_doi_ung=(r[7] or "").strip(),
                            ps_thu=ps_thu,
                            ps_chi=ps_chi,
                            luy_ke=running,
                        )
                    )
        except Exception as e:
            logger.warning(f"Error querying cash ledger ({tk_clean}): {e}")

        du_cuoi = du_dau + tong_thu - tong_chi
        return CashLedgerResponse(
            tk=tk_clean,
            ten_tk=ten_tk,
            ngay_bd=start_str,
            ngay_kt=end_str,
            du_dau=du_dau,
            tong_thu=tong_thu,
            tong_chi=tong_chi,
            du_cuoi=du_cuoi,
            entries=entries,
        )
