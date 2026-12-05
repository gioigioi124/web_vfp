"""Mixin báo cáo Kế toán Tổng hợp: Cân đối phát sinh & Sổ cái tài khoản."""

from __future__ import annotations

from datetime import date
from typing import Any, List, Optional

from app.repositories.modules.specs import reraise_if_sql_unavailable
from app.schemas.module_voucher import (
    GlLedgerResponse,
    GlLedgerRow,
    TrialBalanceResponse,
    TrialBalanceRow,
)
from app.utils.sql_helpers import escape_sql_like


class GlReportMixin:
    def get_trial_balance(
        self,
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        q: Optional[str] = None,
    ) -> TrialBalanceResponse:
        d1 = (from_date or f"{date.today().isoformat()[:7]}-01")[:10]
        d2 = (to_date or date.today().isoformat())[:10]
        clean_q = (q or "").strip()

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                q_sql = ""
                q_params: List[Any] = []
                if clean_q:
                    esc = f"%{escape_sql_like(clean_q.upper())}%"
                    esc_uni = f"%{escape_sql_like(clean_q)}%"
                    q_sql = (
                        f" AND (UPPER(RTRIM(t.Tk)) LIKE ? ESCAPE '\\' "
                        f"OR {self.fn_uni}(ISNULL(t.Ten_Tk, '')) LIKE ? ESCAPE '\\')"
                    )
                    q_params = [esc, esc_uni]

                sql = f"""
                    ;WITH Agg AS (
                        SELECT
                            RTRIM(Tk) AS Tk,
                            SUM(Du_No_Dau) AS Du_No_Dau,
                            SUM(Du_Co_Dau) AS Du_Co_Dau,
                            SUM(Ps_No) AS Ps_No,
                            SUM(Ps_Co) AS Ps_Co
                        FROM (
                            SELECT Tk, ISNULL(Du_No, 0) AS Du_No_Dau, ISNULL(Du_Co, 0) AS Du_Co_Dau, 0 AS Ps_No, 0 AS Ps_Co
                            FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                            UNION ALL
                            SELECT Tk_No AS Tk, ISNULL(Tien, 0), 0, 0, 0
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Ngay_Ct < ?
                            UNION ALL
                            SELECT Tk_Co AS Tk, 0, ISNULL(Tien, 0), 0, 0
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Ngay_Ct < ?
                            UNION ALL
                            SELECT Tk_No AS Tk, 0, 0, ISNULL(Tien, 0), 0
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Ngay_Ct >= ? AND Ngay_Ct <= ?
                            UNION ALL
                            SELECT Tk_Co AS Tk, 0, 0, 0, ISNULL(Tien, 0)
                            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Ngay_Ct >= ? AND Ngay_Ct <= ?
                        ) x
                        GROUP BY RTRIM(Tk)
                    )
                    SELECT
                        a.Tk,
                        {self.fn_uni}(ISNULL(t.Ten_Tk, '')),
                        ISNULL(t.Bac_Tk, 1),
                        a.Du_No_Dau, a.Du_Co_Dau, a.Ps_No, a.Ps_Co
                    FROM Agg a
                    LEFT JOIN {self.sys_db}.dbo.DmTk t WITH (NOLOCK) ON RTRIM(t.Tk) = a.Tk
                    WHERE (ABS(a.Du_No_Dau - a.Du_Co_Dau) > 0.01 OR ABS(a.Ps_No) > 0.01 OR ABS(a.Ps_Co) > 0.01)
                    {q_sql}
                    ORDER BY a.Tk ASC
                """
                cur.execute(sql, [d1, d1, d1, d2, d1, d2, *q_params])
                items: List[TrialBalanceRow] = []
                s_nd = s_cd = s_pn = s_pc = s_nc = s_cc = 0.0
                for r in cur.fetchall():
                    open_net = float(r[3] or 0) - float(r[4] or 0)
                    nd = open_net if open_net > 0 else 0.0
                    cd = -open_net if open_net < 0 else 0.0
                    pn = float(r[5] or 0)
                    pc = float(r[6] or 0)
                    close_net = open_net + pn - pc
                    nc = close_net if close_net > 0 else 0.0
                    cc = -close_net if close_net < 0 else 0.0
                    s_nd += nd
                    s_cd += cd
                    s_pn += pn
                    s_pc += pc
                    s_nc += nc
                    s_cc += cc
                    items.append(
                        TrialBalanceRow(
                            tk=(r[0] or "").strip(),
                            ten_tk=(r[1] or "").strip(),
                            bac_tk=int(r[2] or 1),
                            du_no_dau=nd,
                            du_co_dau=cd,
                            ps_no=pn,
                            ps_co=pc,
                            du_no_cuoi=nc,
                            du_co_cuoi=cc,
                        )
                    )
                return TrialBalanceResponse(
                    items=items,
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

    def get_gl_ledger(
        self,
        tk: str = "1111",
        from_date: Optional[str] = None,
        to_date: Optional[str] = None,
        q: Optional[str] = None,
    ) -> GlLedgerResponse:
        clean_tk = (tk or "1111").strip().upper()
        like_tk = f"{clean_tk}%"
        d1 = (from_date or f"{date.today().isoformat()[:7]}-01")[:10]
        d2 = (to_date or date.today().isoformat())[:10]
        clean_q = (q or "").strip()

        try:
            with self._facade().get_db_cursor(self.vp_db) as cur:
                cur.execute(
                    f"SELECT {self.fn_uni}(ISNULL(Ten_Tk, '')) FROM {self.sys_db}.dbo.DmTk WITH (NOLOCK) WHERE RTRIM(Tk) = ?",
                    [clean_tk],
                )
                r_tk = cur.fetchone()
                ten_tk = (r_tk[0] or "").strip() if r_tk else ""

                cur.execute(
                    f"""
                    SELECT
                        ISNULL((SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0)) FROM {self.vp_db}.dbo.CdK WITH (NOLOCK) WHERE Tk LIKE ?), 0)
                        + ISNULL((SELECT SUM(ISNULL(Tien, 0)) FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Tk_No LIKE ? AND Ngay_Ct < ?), 0)
                        - ISNULL((SELECT SUM(ISNULL(Tien, 0)) FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK) WHERE Tk_Co LIKE ? AND Ngay_Ct < ?), 0)
                    """,
                    [like_tk, like_tk, d1, like_tk, d1],
                )
                du_dau = float(cur.fetchone()[0] or 0.0)

                q_sql = ""
                q_params: List[Any] = []
                if clean_q:
                    esc = f"%{escape_sql_like(clean_q.upper())}%"
                    esc_uni = f"%{escape_sql_like(clean_q)}%"
                    q_sql = (
                        f" AND (UPPER(ISNULL(s.So_Ct,'')) LIKE ? ESCAPE '\\' "
                        f"OR {self.fn_uni}(ISNULL(s.Dien_Giai,'')) LIKE ? ESCAPE '\\')"
                    )
                    q_params = [esc, esc_uni]

                cur.execute(
                    f"""
                    SELECT
                        RTRIM(s.Stt), s.Ngay_Ct, RTRIM(s.Ma_Ct), LTRIM(RTRIM(ISNULL(s.So_Ct, ''))),
                        RTRIM(COALESCE(NULLIF(s.Ma_Dt_No,''), NULLIF(s.Ma_Dt_Co,''), s.Ma_Dt0, '')),
                        {self.fn_uni}(ISNULL(d.Ten_Dt, '')),
                        {self.fn_uni}(ISNULL(s.Dien_Giai, '')),
                        RTRIM(s.Tk_No), RTRIM(s.Tk_Co), ISNULL(s.Tien, 0)
                    FROM {self.vp_db}.dbo.SoCai s WITH (NOLOCK)
                    LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK)
                      ON d.Ma_Dt = COALESCE(NULLIF(s.Ma_Dt_No,''), NULLIF(s.Ma_Dt_Co,''), s.Ma_Dt0)
                    WHERE s.Ngay_Ct >= ? AND s.Ngay_Ct <= ?
                      AND (s.Tk_No LIKE ? OR s.Tk_Co LIKE ?)
                      {q_sql}
                    ORDER BY s.Ngay_Ct ASC, s.So_Ct ASC, s.SoCaiID ASC
                    """,
                    [d1, d2, like_tk, like_tk, *q_params],
                )
                running = du_dau
                entries: List[GlLedgerRow] = []
                for r in cur.fetchall():
                    tk_no = (r[7] or "").strip()
                    tk_co = (r[8] or "").strip()
                    amt = float(r[9] or 0.0)
                    is_no = tk_no.startswith(clean_tk)
                    ps_no = amt if is_no else 0.0
                    ps_co = amt if not is_no else 0.0
                    running += ps_no - ps_co
                    entries.append(
                        GlLedgerRow(
                            stt=(r[0] or "").strip(),
                            ngay_ct=r[1].strftime("%Y-%m-%d") if r[1] else "",
                            ma_ct=(r[2] or "").strip(),
                            so_ct=(r[3] or "").strip(),
                            ma_dt=(r[4] or "").strip(),
                            ten_dt=(r[5] or "").strip(),
                            dien_giai=(r[6] or "").strip(),
                            tk_no=tk_no,
                            tk_co=tk_co,
                            ps_no=ps_no,
                            ps_co=ps_co,
                            luy_ke=running,
                        )
                    )
                return GlLedgerResponse(
                    tk=clean_tk,
                    ten_tk=ten_tk,
                    du_dau=du_dau,
                    du_cuoi=running,
                    entries=entries,
                )
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise
