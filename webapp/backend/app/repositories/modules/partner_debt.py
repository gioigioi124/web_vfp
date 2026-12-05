"""Mixin báo cáo công nợ Phải thu (131) & Phải trả (331) từ SoCai + CdK."""

from __future__ import annotations

from datetime import date
from typing import Any, List, Optional

from app.repositories.modules.specs import reraise_if_sql_unavailable
from app.schemas.module_voucher import (
    PartnerBalancePageResponse,
    PartnerBalanceRow,
    PartnerLedgerResponse,
    PartnerLedgerRow,
)
from app.utils.sql_helpers import escape_sql_like


class PartnerDebtReportMixin:
    def get_partner_balances(
        self,
        tk_prefix: str = "131",
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        q: Optional[str] = None,
        page: int = 1,
        page_size: int = 100,
    ) -> PartnerBalancePageResponse:
        prefix = (tk_prefix or "131").strip()
        like_tk = f"{prefix}%"
        safe_page = max(1, int(page))
        safe_size = max(1, min(500, int(page_size)))
        d1 = (from_date or f"{date.today().isoformat()[:7]}-01")[:10]
        d2 = (to_date or date.today().isoformat())[:10]
        clean_q = (q or "").strip()

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                q_filter = ""
                q_params: List[Any] = []
                if clean_q:
                    esc = f"%{escape_sql_like(clean_q.upper())}%"
                    esc_uni = f"%{escape_sql_like(clean_q)}%"
                    q_filter = (
                        f" AND (UPPER(RTRIM(d.Ma_Dt)) LIKE ? ESCAPE '\\' "
                        f"OR {self.fn_uni}(ISNULL(d.Ten_Dt, '')) LIKE ? ESCAPE '\\')"
                    )
                    q_params = [esc, esc_uni]

                sql = f"""
                    ;WITH Agg AS (
                        SELECT
                            RTRIM(Ma_Dt) AS Ma_Dt,
                            SUM(Du_No_Dau) AS Du_No_Dau,
                            SUM(Du_Co_Dau) AS Du_Co_Dau,
                            SUM(Ps_No) AS Ps_No,
                            SUM(Ps_Co) AS Ps_Co,
                            SUM(TxCount) AS TxCount
                        FROM (
                            SELECT Ma_Dt, ISNULL(Du_No, 0) AS Du_No_Dau, ISNULL(Du_Co, 0) AS Du_Co_Dau, 0 AS Ps_No, 0 AS Ps_Co, 0 AS TxCount
                            FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                            WHERE Tk LIKE ? AND ISNULL(Ma_Dt, '') <> ''
                            UNION ALL
                            SELECT Ma_Dt_No AS Ma_Dt, ISNULL(Tien, 0), 0, 0, 0, 0
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                            WHERE Tk_No LIKE ? AND ISNULL(Ma_Dt_No, '') <> '' AND Ngay_Ct < ?
                            UNION ALL
                            SELECT Ma_Dt_Co AS Ma_Dt, 0, ISNULL(Tien, 0), 0, 0, 0
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                            WHERE Tk_Co LIKE ? AND ISNULL(Ma_Dt_Co, '') <> '' AND Ngay_Ct < ?
                            UNION ALL
                            SELECT Ma_Dt_No AS Ma_Dt, 0, 0, ISNULL(Tien, 0), 0, 1
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                            WHERE Tk_No LIKE ? AND ISNULL(Ma_Dt_No, '') <> '' AND Ngay_Ct >= ? AND Ngay_Ct <= ?
                            UNION ALL
                            SELECT Ma_Dt_Co AS Ma_Dt, 0, 0, 0, ISNULL(Tien, 0), 1
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                            WHERE Tk_Co LIKE ? AND ISNULL(Ma_Dt_Co, '') <> '' AND Ngay_Ct >= ? AND Ngay_Ct <= ?
                        ) raw_agg
                        GROUP BY RTRIM(Ma_Dt)
                    )
                    SELECT
                        a.Ma_Dt,
                        {self.fn_uni}(ISNULL(d.Ten_Dt, '')),
                        {self.fn_uni}(ISNULL(d.Dia_Chi, '')),
                        a.Du_No_Dau, a.Du_Co_Dau, a.Ps_No, a.Ps_Co, a.TxCount
                    FROM Agg a
                    LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON RTRIM(d.Ma_Dt) = a.Ma_Dt
                    WHERE (ABS(a.Du_No_Dau - a.Du_Co_Dau) > 0.01 OR ABS(a.Ps_No) > 0.01 OR ABS(a.Ps_Co) > 0.01)
                    {q_filter}
                    ORDER BY a.Ma_Dt ASC
                """
                cur.execute(
                    sql,
                    [
                        like_tk,
                        like_tk, d1,
                        like_tk, d1,
                        like_tk, d1, d2,
                        like_tk, d1, d2,
                        *q_params,
                    ],
                )
                all_rows: List[PartnerBalanceRow] = []
                s_nd = s_cd = s_pn = s_pc = s_nc = s_cc = 0.0
                for r in cur.fetchall():
                    open_net = float(r[3] or 0) - float(r[4] or 0)
                    du_no_dau = open_net if open_net > 0 else 0.0
                    du_co_dau = -open_net if open_net < 0 else 0.0
                    ps_no = float(r[5] or 0)
                    ps_co = float(r[6] or 0)
                    close_net = open_net + ps_no - ps_co
                    du_no_cuoi = close_net if close_net > 0 else 0.0
                    du_co_cuoi = -close_net if close_net < 0 else 0.0

                    s_nd += du_no_dau
                    s_cd += du_co_dau
                    s_pn += ps_no
                    s_pc += ps_co
                    s_nc += du_no_cuoi
                    s_cc += du_co_cuoi

                    all_rows.append(
                        PartnerBalanceRow(
                            ma_dt=(r[0] or "").strip(),
                            ten_dt=(r[1] or "").strip(),
                            dia_chi=(r[2] or "").strip(),
                            du_no_dau=du_no_dau,
                            du_co_dau=du_co_dau,
                            ps_no=ps_no,
                            ps_co=ps_co,
                            du_no_cuoi=du_no_cuoi,
                            du_co_cuoi=du_co_cuoi,
                            tx_count=int(r[7] or 0),
                        )
                    )

                total = len(all_rows)
                off = (safe_page - 1) * safe_size
                return PartnerBalancePageResponse(
                    tk_prefix=prefix,
                    items=all_rows[off : off + safe_size],
                    total_records=total,
                    page=safe_page,
                    page_size=safe_size,
                    total_pages=max(1, (total + safe_size - 1) // safe_size),
                    sum_du_no_dau=s_nd,
                    sum_du_co_dau=s_cd,
                    sum_ps_no=s_pn,
                    sum_ps_co=s_pc,
                    sum_du_no_cuoi=s_nc,
                    sum_du_co_cuoi=s_cc,
                )
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise

    def get_partner_ledger(
        self,
        tk_prefix: str,
        ma_dt: str,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
    ) -> PartnerLedgerResponse:
        prefix = (tk_prefix or "131").strip()
        like_tk = f"{prefix}%"
        clean_dt = (ma_dt or "").strip().upper()
        d1 = (from_date or f"{date.today().isoformat()[:7]}-01")[:10]
        d2 = (to_date or date.today().isoformat())[:10]

        if not clean_dt:
            return PartnerLedgerResponse(tk_prefix=prefix, ma_dt="", entries=[])

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"SELECT {self.fn_uni}(ISNULL(Ten_Dt, '')) FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE RTRIM(Ma_Dt) = ?",
                    [clean_dt],
                )
                r_dt = cur.fetchone()
                ten_dt = (r_dt[0] or "").strip() if r_dt else ""

                cur.execute(
                    f"""
                    SELECT
                        ISNULL((SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0)) FROM {self.vp_db}.dbo.CdK WITH (NOLOCK) WHERE Tk LIKE ? AND RTRIM(Ma_Dt) = ?), 0)
                        + ISNULL((SELECT SUM(ISNULL(Tien, 0)) FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Tk_No LIKE ? AND RTRIM(Ma_Dt_No) = ? AND Ngay_Ct < ?), 0)
                        - ISNULL((SELECT SUM(ISNULL(Tien, 0)) FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Tk_Co LIKE ? AND RTRIM(Ma_Dt_Co) = ? AND Ngay_Ct < ?), 0)
                    """,
                    [like_tk, clean_dt, like_tk, clean_dt, d1, like_tk, clean_dt, d1],
                )
                du_dau = float(cur.fetchone()[0] or 0.0)

                cur.execute(
                    f"""
                    SELECT
                        RTRIM(Stt), Ngay_Ct, RTRIM(Ma_Ct), LTRIM(RTRIM(ISNULL(So_Ct, ''))),
                        {self.fn_uni}(ISNULL(Dien_Giai, '')),
                        RTRIM(Tk_No), RTRIM(Tk_Co), ISNULL(Tien, 0)
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Ngay_Ct >= ? AND Ngay_Ct <= ?
                      AND ((Tk_No LIKE ? AND RTRIM(Ma_Dt_No) = ?) OR (Tk_Co LIKE ? AND RTRIM(Ma_Dt_Co) = ?))
                    ORDER BY Ngay_Ct ASC, So_Ct ASC, SoCaiID ASC
                    """,
                    [d1, d2, like_tk, clean_dt, like_tk, clean_dt],
                )
                running = du_dau
                entries: List[PartnerLedgerRow] = []
                for r in cur.fetchall():
                    tk_no = (r[5] or "").strip()
                    tk_co = (r[6] or "").strip()
                    amt = float(r[7] or 0.0)
                    is_debit = tk_no.startswith(prefix)
                    ps_no = amt if is_debit else 0.0
                    ps_co = amt if not is_debit else 0.0
                    running += ps_no - ps_co
                    entries.append(
                        PartnerLedgerRow(
                            stt=(r[0] or "").strip(),
                            ngay_ct=r[1].strftime("%Y-%m-%d") if r[1] else "",
                            ma_ct=(r[2] or "").strip(),
                            so_ct=(r[3] or "").strip(),
                            dien_giai=(r[4] or "").strip(),
                            tk=tk_no if is_debit else tk_co,
                            tk_du=tk_co if is_debit else tk_no,
                            ps_no=ps_no,
                            ps_co=ps_co,
                            luy_ke=running,
                        )
                    )
                return PartnerLedgerResponse(
                    tk_prefix=prefix,
                    ma_dt=clean_dt,
                    ten_dt=ten_dt,
                    du_dau=du_dau,
                    du_cuoi=running,
                    entries=entries,
                )
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise
