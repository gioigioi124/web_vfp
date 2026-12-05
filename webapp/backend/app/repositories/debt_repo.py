import logging
from typing import Any, List, Optional
from app.config import settings
from app.database import get_db_cursor
from app.utils.unicode import tcvn_to_unicode
from app.schemas.debt import (
    CustomerDebtSummary,
    DebtDetailResponse,
    DebtTransaction,
    DebtLedgerEntry,
    DebtLedgerResponse,
    DebtReconciliationItem,
    DebtReconciliationEntry,
    DebtReconciliationResponse,
)

logger = logging.getLogger("app.repositories.debt")


_NON_CTBH_MA_CT_PREFIXES = ("C1", "C2", "PT", "PC", "BC", "BN", "PK", "KT")


def _can_have_ctbh_items(ma_ct: str) -> bool:
    code = (ma_ct or "").strip().upper()
    if not code:
        return True
    return not code.startswith(_NON_CTBH_MA_CT_PREFIXES)


class DebtRepository:
    def __init__(self):
        self.vp_db = settings.DB_VP
        self.sys_db = settings.DB_SYS
        # fn_TCVNToUnicode is defined in VP_2014; qualify it so calls work from any connection.
        self.fn_uni = f"{self.vp_db}.dbo.fn_TCVNToUnicode"

    def _query_customer_balance(
        self,
        ma_dt: str,
        tk: str,
        today_str: str,
        exclude_stt: str = "",
        cur: Optional[Any] = None,
    ) -> tuple[float, float, float, float, float, str]:
        """
        Query customer (du_cuoi, ps_no, ps_co, ps_no_nt, ps_co_nt, ten_dt) up to today_str,
        optionally excluding voucher `exclude_stt`.
        """
        clean_stt = (exclude_stt or "").strip()
        stt_filter = " AND Stt <> ?" if clean_stt else ""
        tk_param = f"{tk}%"

        debit_sql = f"""
            SELECT
                ISNULL(SUM(Tien), 0)    AS ps_no,
                ISNULL(SUM(Tien_Nt), 0) AS ps_no_nt
            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
            WHERE Tk_No LIKE ? AND Ma_Dt_No = ? AND Ngay_Ct <= ?{stt_filter}
        """
        credit_sql = f"""
            SELECT
                ISNULL(SUM(Tien), 0)    AS ps_co,
                ISNULL(SUM(Tien_Nt), 0) AS ps_co_nt
            FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
            WHERE Tk_Co LIKE ? AND Ma_Dt_Co = ? AND Ngay_Ct <= ?{stt_filter}
        """

        sp_sql = f"""
            SET NOCOUNT ON;
            DECLARE @p_Ten_Tk nvarchar(64), @p_Ten_Tk_E nvarchar(64), @p_Ten_Dt nvarchar(64), @p_Du_No numeric(18,2), @p_Du_Co numeric(18,2);
            EXEC {self.vp_db}.dbo.GL_Alert_ClosingAccount4Customer
                @p_Ma_Dvcs='S1',
                @p_Stt=?,
                @p_Ngay_Ct=?,
                @p_Tk=?,
                @p_Ten_Tk=@p_Ten_Tk OUTPUT,
                @p_Ten_Tk_E=@p_Ten_Tk_E OUTPUT,
                @p_Ma_Dt=?,
                @p_Ten_Dt=@p_Ten_Dt OUTPUT,
                @p_Du_No=@p_Du_No OUTPUT,
                @p_Du_Co=@p_Du_Co OUTPUT;
            SELECT @p_Du_No AS Du_No, @p_Du_Co AS Du_Co, @p_Ten_Dt AS Ten_Dt;
        """

        def _run(c: Any) -> tuple[float, float, float, float, float, str]:
            ps_no = 0.0
            ps_co = 0.0
            ps_no_nt = 0.0
            ps_co_nt = 0.0
            du_cuoi = 0.0
            sp_ten_dt = ""
            sp_success = False

            # NOTE: Mọi EXEC SP PHẢI có SET NOCOUNT ON; nếu không pyodbc sẽ ném
            # "No results. Previous SQL was not a query" và rơi vào nhánh fallback sai.
            try:
                c.execute(sp_sql, [clean_stt, today_str, tk or "131", ma_dt])
                row = c.fetchone()
                if row:
                    du_no = float(row[0] or 0.0)
                    du_co = float(row[1] or 0.0)
                    du_cuoi = du_no - du_co
                    ps_no = du_no
                    ps_co = du_co
                    if row[2]:
                        sp_ten_dt = (row[2] or "").strip()
                    sp_success = True
            except Exception as e:
                logger.warning(f"Error calling GL_Alert_ClosingAccount4Customer: {e}")

            if not sp_success:
                try:
                    socai_params = [tk_param, ma_dt, today_str]
                    if clean_stt:
                        socai_params.append(clean_stt)
                    c.execute(debit_sql, socai_params)
                    r = c.fetchone()
                    if r:
                        ps_no = float(r[0] or 0.0)
                        ps_no_nt = float(r[1] or 0.0)

                    c.execute(credit_sql, socai_params)
                    r = c.fetchone()
                    if r:
                        ps_co = float(r[0] or 0.0)
                        ps_co_nt = float(r[1] or 0.0)
                    du_cuoi = ps_no - ps_co
                except Exception as e:
                    logger.warning(f"Error querying SoCai for balance: {e}")
                    du_cuoi = 0.0

            return du_cuoi, ps_no, ps_co, ps_no_nt, ps_co_nt, sp_ten_dt

        if cur is not None:
            return _run(cur)
        with get_db_cursor(self.vp_db) as c:
            return _run(c)

    def _query_group_balance(
        self,
        ma_nh_dt: str,
        tk: str,
        today_str: str,
        exclude_stt: str = "",
        check_only: bool = False,
        cur: Optional[Any] = None,
    ) -> tuple[float, float, float, float, float, float]:
        """
        Query total net debt balance for a customer group (`Ma_Nh_Dt`) up to `today_str`.
        Fast path: resolve group member `Ma_Dt` list from `DmDt` and aggregate SARGably
        across `CdK` (opening balance) + `SoCai` (~55ms vs ~1,700ms for the encrypted group SP),
        with `GL_Alert_ClosingAccount4CustomerGroup` + `SoCai` fallback for large groups/errors.
        """
        tk_prefix = (tk or "131").strip() or "131"
        tk_param = f"{tk_prefix}%"
        clean_stt = (exclude_stt or "").strip()

        members_sql = f"""
            SELECT RTRIM(Ma_Dt)
            FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK)
            WHERE Ma_Nh_Dt = ?
        """

        sp_sql = f"""
            SET NOCOUNT ON;
            DECLARE @p_Du_No numeric(18,2), @p_Du_Co numeric(18,2);
            EXEC {self.vp_db}.dbo.GL_Alert_ClosingAccount4CustomerGroup
                @p_Ma_Dvcs='S1',
                @p_Ngay_Ct=?,
                @p_Tk=?,
                @p_Ma_Nh_Dt=?,
                @p_Du_No=@p_Du_No OUTPUT,
                @p_Du_Co=@p_Du_Co OUTPUT;
            SELECT @p_Du_No AS Du_No, @p_Du_Co AS Du_Co;
        """

        debit_sql = f"""
            SELECT
                ISNULL(SUM(s.Tien), 0)    AS ps_no,
                ISNULL(SUM(s.Tien_Nt), 0) AS ps_no_nt
            FROM {self.vp_db}.dbo.SoCai s WITH (NOLOCK)
            JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = s.Ma_Dt_No
            WHERE s.Tk_No LIKE ? AND d.Ma_Nh_Dt = ? AND s.Ngay_Ct <= ?
        """
        credit_sql = f"""
            SELECT
                ISNULL(SUM(s.Tien), 0)    AS ps_co,
                ISNULL(SUM(s.Tien_Nt), 0) AS ps_co_nt
            FROM {self.vp_db}.dbo.SoCai s WITH (NOLOCK)
            JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = s.Ma_Dt_Co
            WHERE s.Tk_Co LIKE ? AND d.Ma_Nh_Dt = ? AND s.Ngay_Ct <= ?
        """

        def _run(c: Any) -> tuple[float, float, float, float, float, float]:
            ps_no = 0.0
            ps_co = 0.0
            ps_no_nt = 0.0
            ps_co_nt = 0.0
            du_cuoi = 0.0
            du_cuoi_check = 0.0
            fast_done = False

            members: List[str] = []
            members_ok = False
            try:
                c.execute(members_sql, [ma_nh_dt])
                raw_rows = c.fetchall() or []
                members = list(dict.fromkeys(
                    str(r[0]).strip()
                    for r in raw_rows
                    if r and r[0] and str(r[0]).strip()
                ))
                members_ok = True
            except Exception as e:
                logger.warning(f"Error querying DmDt members for group ({ma_nh_dt}): {e}")
                members = []

            if members_ok and not members:
                return 0.0, 0.0, 0.0, 0.0, 0.0, 0.0

            if 0 < len(members) <= 350:
                ph = ",".join(["?"] * len(members))
                try:
                    if clean_stt and check_only:
                        fast_sql = f"""
                            SELECT
                                ISNULL((SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0))
                                        FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                                        WHERE Ma_DvCs = 'S1' AND Tk LIKE ? AND Ma_Dt IN ({ph})), 0) AS du_dau,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_No LIKE ? AND Ma_Dt_No IN ({ph}) AND Ngay_Ct <= ? AND Stt <> ?), 0) AS ps_no,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_Co LIKE ? AND Ma_Dt_Co IN ({ph}) AND Ngay_Ct <= ? AND Stt <> ?), 0) AS ps_co
                        """
                        params = [
                            tk_param, *members,
                            tk_param, *members, today_str, clean_stt,
                            tk_param, *members, today_str, clean_stt,
                        ]
                        c.execute(fast_sql, params)
                        row = c.fetchone()
                        if row:
                            du_dau = float(row[0] or 0.0)
                            raw_no = float(row[1] or 0.0)
                            raw_co = float(row[2] or 0.0)
                            du_cuoi_check = du_dau + raw_no - raw_co
                            du_cuoi = du_cuoi_check
                            ps_no = max(du_dau, 0.0) + raw_no
                            ps_co = max(-du_dau, 0.0) + raw_co
                            fast_done = True
                    elif clean_stt:
                        fast_sql = f"""
                            SELECT
                                ISNULL((SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0))
                                        FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                                        WHERE Ma_DvCs = 'S1' AND Tk LIKE ? AND Ma_Dt IN ({ph})), 0) AS du_dau,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_No LIKE ? AND Ma_Dt_No IN ({ph}) AND Ngay_Ct <= ?), 0) AS ps_no,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_Co LIKE ? AND Ma_Dt_Co IN ({ph}) AND Ngay_Ct <= ?), 0) AS ps_co,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_No LIKE ? AND Ma_Dt_No IN ({ph}) AND Ngay_Ct <= ? AND Stt = ?), 0) AS stt_no,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_Co LIKE ? AND Ma_Dt_Co IN ({ph}) AND Ngay_Ct <= ? AND Stt = ?), 0) AS stt_co
                        """
                        params = [
                            tk_param, *members,
                            tk_param, *members, today_str,
                            tk_param, *members, today_str,
                            tk_param, *members, today_str, clean_stt,
                            tk_param, *members, today_str, clean_stt,
                        ]
                        c.execute(fast_sql, params)
                        row = c.fetchone()
                        if row:
                            du_dau = float(row[0] or 0.0)
                            raw_no = float(row[1] or 0.0)
                            raw_co = float(row[2] or 0.0)
                            stt_no = float(row[3] or 0.0)
                            stt_co = float(row[4] or 0.0)
                            du_cuoi = du_dau + raw_no - raw_co
                            du_cuoi_check = du_cuoi - (stt_no - stt_co)
                            ps_no = max(du_dau, 0.0) + raw_no
                            ps_co = max(-du_dau, 0.0) + raw_co
                            fast_done = True
                    else:
                        fast_sql = f"""
                            SELECT
                                ISNULL((SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0))
                                        FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                                        WHERE Ma_DvCs = 'S1' AND Tk LIKE ? AND Ma_Dt IN ({ph})), 0) AS du_dau,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_No LIKE ? AND Ma_Dt_No IN ({ph}) AND Ngay_Ct <= ?), 0) AS ps_no,
                                ISNULL((SELECT SUM(Tien)
                                        FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                                        WHERE Ma_Dvcs = 'S1' AND Tk_Co LIKE ? AND Ma_Dt_Co IN ({ph}) AND Ngay_Ct <= ?), 0) AS ps_co
                        """
                        params = [
                            tk_param, *members,
                            tk_param, *members, today_str,
                            tk_param, *members, today_str,
                        ]
                        c.execute(fast_sql, params)
                        row = c.fetchone()
                        if row:
                            du_dau = float(row[0] or 0.0)
                            raw_no = float(row[1] or 0.0)
                            raw_co = float(row[2] or 0.0)
                            du_cuoi = du_dau + raw_no - raw_co
                            du_cuoi_check = du_cuoi
                            ps_no = max(du_dau, 0.0) + raw_no
                            ps_co = max(-du_dau, 0.0) + raw_co
                            fast_done = True
                except Exception as e:
                    logger.warning(f"Fast group balance query fallback ({ma_nh_dt}): {e}")

            if not fast_done:
                sp_success = False
                try:
                    c.execute(sp_sql, [today_str, tk_prefix, ma_nh_dt])
                    row = c.fetchone()
                    if row:
                        du_no = float(row[0] or 0.0)
                        du_co = float(row[1] or 0.0)
                        du_cuoi = du_no - du_co
                        ps_no = du_no
                        ps_co = du_co
                        sp_success = True
                except Exception as e:
                    logger.warning(f"Error calling GL_Alert_ClosingAccount4CustomerGroup ({ma_nh_dt}): {e}")

                if not sp_success:
                    try:
                        c.execute(debit_sql, [tk_param, ma_nh_dt, today_str])
                        r = c.fetchone()
                        if r:
                            ps_no = float(r[0] or 0.0)
                            ps_no_nt = float(r[1] or 0.0)

                        c.execute(credit_sql, [tk_param, ma_nh_dt, today_str])
                        r = c.fetchone()
                        if r:
                            ps_co = float(r[0] or 0.0)
                            ps_co_nt = float(r[1] or 0.0)
                        du_cuoi = ps_no - ps_co
                    except Exception as e:
                        logger.warning(f"Error querying SoCai for group balance ({ma_nh_dt}): {e}")
                        du_cuoi = 0.0

                if clean_stt:
                    impact = self._query_voucher_group_impact(
                        stt=clean_stt,
                        ma_nh_dt=ma_nh_dt,
                        tk=tk_prefix,
                        today_str=today_str,
                        cur=c,
                    )
                    du_cuoi_check = du_cuoi - impact
                    if check_only:
                        du_cuoi = du_cuoi_check
                else:
                    du_cuoi_check = du_cuoi

            return du_cuoi, du_cuoi_check, ps_no, ps_co, ps_no_nt, ps_co_nt

        if cur is not None:
            return _run(cur)
        with get_db_cursor(self.vp_db) as c:
            return _run(c)

    def _query_voucher_group_impact(
        self,
        stt: str,
        ma_nh_dt: str,
        tk: str,
        today_str: str,
        cur: Any,
    ) -> float:
        """
        Return net debt contribution of voucher `stt` to customer group `ma_nh_dt` up to `today_str`
        so edit-mode limit checks exclude the currently open voucher.
        """
        clean_stt = (stt or "").strip()
        if not clean_stt or not ma_nh_dt:
            return 0.0
        tk_param = f"{tk}%"
        impact_sql = f"""
            SELECT
                ISNULL(SUM(CASE WHEN s.Tk_No LIKE ? AND d_no.Ma_Nh_Dt = ? THEN s.Tien ELSE 0 END), 0) -
                ISNULL(SUM(CASE WHEN s.Tk_Co LIKE ? AND d_co.Ma_Nh_Dt = ? THEN s.Tien ELSE 0 END), 0)
            FROM {self.vp_db}.dbo.SoCai s WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt d_no WITH (NOLOCK) ON d_no.Ma_Dt = s.Ma_Dt_No
            LEFT JOIN {self.sys_db}.dbo.DmDt d_co WITH (NOLOCK) ON d_co.Ma_Dt = s.Ma_Dt_Co
            WHERE s.Stt = ? AND s.Ngay_Ct <= ?
        """
        try:
            cur.execute(impact_sql, [tk_param, ma_nh_dt, tk_param, ma_nh_dt, clean_stt, today_str])
            row = cur.fetchone()
            return float(row[0] or 0.0) if row else 0.0
        except Exception as e:
            logger.warning(f"Error querying voucher group impact ({clean_stt}, {ma_nh_dt}): {e}")
            return 0.0

    def get_customer_debt_summary(
        self,
        ma_dt: str,
        tk: str = "131",
        stt: str = "",
        check_only: bool = False,
    ) -> CustomerDebtSummary:
        """
        Query customer realtime debt and credit limit according to Fix #1, #2, #3.
        If the customer belongs to a group (`DmNhDt`) with `Gioi_HanN > 0`, the group
        credit limit (`Gioi_HanN` / `Toi_HanN`) and group total balance take priority.
        `du_cuoi` always reflects the current balance up to today; when `stt` is passed
        (edit mode), `du_cuoi_kiem_tra` / `is_over_limit` / `is_near_limit` exclude `stt`.
        When `check_only=True` (pre-save limit check), runs only 1 SP call excluding `stt`.
        100% READ-ONLY (SELECT only).
        """
        import datetime

        ma_dt = (ma_dt or "").strip()
        if not ma_dt:
            return CustomerDebtSummary(ma_dt="")

        clean_stt = (stt or "").strip()
        today_str = datetime.date.today().strftime("%Y-%m-%d")

        limit_sql = f"""
            SELECT
                {self.fn_uni}(d.Ten_Dt) AS Ten_Dt,
                ISNULL(d.Gioi_Han, 0) AS Gioi_Han,
                ISNULL(d.Toi_Han, 0) AS Toi_Han,
                RTRIM(ISNULL(d.Ma_Nh_Dt, '')) AS Ma_Nh_Dt,
                {self.fn_uni}(ISNULL(n.Ten_Nh_Dt, '')) AS Ten_Nh_Dt,
                ISNULL(n.Gioi_HanN, 0) AS Gioi_HanN,
                ISNULL(n.Toi_HanN, 0) AS Toi_HanN
            FROM {self.sys_db}.dbo.DmDt d WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmNhDt n WITH (NOLOCK) ON n.Ma_Nh_Dt = d.Ma_Nh_Dt
            WHERE d.Ma_Dt = ?
        """

        ten_dt = ""
        gioi_han = 0.0
        toi_han = 0.0
        ma_nh_dt = ""
        ten_nh_dt = ""
        is_group_limit = False
        du_cuoi = 0.0
        ps_no = 0.0
        ps_co = 0.0
        ps_no_nt = 0.0
        ps_co_nt = 0.0
        du_cuoi_check = 0.0

        try:
            with get_db_cursor(self.vp_db) as cur:
                try:
                    cur.execute(limit_sql, [ma_dt])
                    r = cur.fetchone()
                    if r:
                        ten_dt = (r[0] or "").strip()
                        gioi_han = float(r[1] or 0.0)
                        toi_han = float(r[2] or 0.0)
                        if len(r) >= 7:
                            ma_nh_dt = (r[3] or "").strip()
                            ten_nh_dt = (r[4] or "").strip()
                            gioi_han_n = float(r[5] or 0.0)
                            toi_han_n = float(r[6] or 0.0)
                            if ma_nh_dt and gioi_han_n > 0:
                                is_group_limit = True
                                gioi_han = gioi_han_n
                                toi_han = toi_han_n
                except Exception as e:
                    logger.warning(f"Error querying DmDt for debt limit: {e}")

                if is_group_limit:
                    du_cuoi, du_cuoi_check, ps_no, ps_co, ps_no_nt, ps_co_nt = self._query_group_balance(
                        ma_nh_dt=ma_nh_dt,
                        tk=tk,
                        today_str=today_str,
                        exclude_stt=clean_stt,
                        check_only=check_only,
                        cur=cur,
                    )
                elif check_only and clean_stt:
                    # Chỉ cần dư nợ loại trừ phiếu đang sửa để kiểm tra hạn mức khi lưu
                    du_cuoi_check, ps_no, ps_co, ps_no_nt, ps_co_nt, sp_ten_dt = (
                        self._query_customer_balance(
                            ma_dt=ma_dt,
                            tk=tk,
                            today_str=today_str,
                            exclude_stt=clean_stt,
                            cur=cur,
                        )
                    )
                    du_cuoi = du_cuoi_check
                    if sp_ten_dt and not ten_dt:
                        ten_dt = sp_ten_dt
                else:
                    # 1. Dư nợ hiển thị luôn là công nợ đến hiện tại (bao gồm mọi phiếu đã lưu)
                    du_cuoi, ps_no, ps_co, ps_no_nt, ps_co_nt, sp_ten_dt = (
                        self._query_customer_balance(
                            ma_dt=ma_dt,
                            tk=tk,
                            today_str=today_str,
                            exclude_stt="",
                            cur=cur,
                        )
                    )
                    if sp_ten_dt and not ten_dt:
                        ten_dt = sp_ten_dt

                    # 2. Dư nợ dùng để kiểm tra quá hạn: khi đang sửa phiếu -> trừ đi chính phiếu đang mở
                    if clean_stt:
                        du_cuoi_check, *_ = self._query_customer_balance(
                            ma_dt=ma_dt,
                            tk=tk,
                            today_str=today_str,
                            exclude_stt=clean_stt,
                            cur=cur,
                        )
                    else:
                        du_cuoi_check = du_cuoi
        except Exception as e:
            logger.warning(f"Error querying customer debt summary ({ma_dt}): {e}")

        is_over_limit = (gioi_han > 0 and du_cuoi_check >= gioi_han)
        # Fix #3: Only warn near limit if Toi_Han <> 0
        is_near_limit = (toi_han > 0 and du_cuoi_check >= toi_han and not is_over_limit)

        group_tag = f" nhóm {ma_nh_dt}" if is_group_limit and ma_nh_dt else ""
        if is_over_limit:
            status_msg = f"Quá giới hạn nợ{group_tag}! ({du_cuoi_check:,.0f} >= {gioi_han:,.0f})"
        elif is_near_limit:
            status_msg = f"Đến hạn mức thanh toán{group_tag}! ({du_cuoi_check:,.0f} >= {toi_han:,.0f})"
        else:
            status_msg = "Trong hạn mức an toàn"

        return CustomerDebtSummary(
            ma_dt=ma_dt,
            ten_dt=ten_dt,
            tk=tk,
            du_no=ps_no,
            du_co=ps_co,
            du_no_nt=ps_no_nt,
            du_co_nt=ps_co_nt,
            du_cuoi=du_cuoi,
            du_cuoi_kiem_tra=du_cuoi_check,
            gioi_han=gioi_han,
            toi_han=toi_han,
            is_over_limit=is_over_limit,
            is_near_limit=is_near_limit,
            status_message=status_msg,
            ma_nh_dt=ma_nh_dt,
            ten_nh_dt=ten_nh_dt,
            is_group_limit=is_group_limit,
        )

    def get_voucher_debt_detail(self, stt: str) -> DebtDetailResponse:
        """
        Get detailed debt transactions for a customer related to a voucher. 100% READ-ONLY.
        """
        voucher_sql = f"""
            SELECT h.Ma_Dt, {self.fn_uni}(c.Ten_Dt) AS Ten_Dt, h.So_Ct, h.Ngay_Ct, ISNULL(h.TTien_Nt0, 0) AS TTien_Nt0, ISNULL(h.TTien0, 0) AS TTien0
            FROM {self.vp_db}.dbo.CtBH h WITH (NOLOCK)
            LEFT JOIN {self.sys_db}.dbo.DmDt c WITH (NOLOCK) ON c.Ma_Dt = h.Ma_Dt
            WHERE h.Stt = ?
        """

        # Rewrite OR on SoCai into two SARGable UNION ALL branches (derived tables required by T-SQL for TOP+ORDER BY)
        tx_sql = f"""
            SELECT TOP 50
                Ngay_Ct, So_Ct, {self.fn_uni}(Dien_Giai) AS Dien_Giai,
                Ps_No, Ps_Co, Ps_No_Nt, Ps_Co_Nt
            FROM (
                SELECT * FROM (
                    SELECT TOP 50
                        Ngay_Ct, So_Ct, Dien_Giai,
                        ISNULL(Tien, 0) AS Ps_No, CAST(0 AS float) AS Ps_Co,
                        ISNULL(Tien_Nt, 0) AS Ps_No_Nt, CAST(0 AS float) AS Ps_Co_Nt
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Tk_No LIKE '131%' AND Ma_Dt_No = ?
                    ORDER BY Ngay_Ct DESC, So_Ct DESC
                ) d_leg
                UNION ALL
                SELECT * FROM (
                    SELECT TOP 50
                        Ngay_Ct, So_Ct, Dien_Giai,
                        CAST(0 AS float) AS Ps_No, ISNULL(Tien, 0) AS Ps_Co,
                        CAST(0 AS float) AS Ps_No_Nt, ISNULL(Tien_Nt, 0) AS Ps_Co_Nt
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Tk_Co LIKE '131%' AND Ma_Dt_Co = ?
                    ORDER BY Ngay_Ct DESC, So_Ct DESC
                ) c_leg
            ) t
            ORDER BY Ngay_Ct DESC, So_Ct DESC
        """

        ma_dt = ""
        ten_dt = ""
        so_ct = ""
        ngay_ct = ""
        tong_no = 0.0
        transactions: List[DebtTransaction] = []
        da_thanh_toan = 0.0

        try:
            with get_db_cursor(self.vp_db) as cur:
                cur.execute(voucher_sql, [stt])
                r = cur.fetchone()
                if r:
                    ma_dt = (r[0] or "").strip()
                    ten_dt = (r[1] or "").strip()
                    so_ct = (r[2] or "").strip()
                    ngay_ct = r[3].strftime("%Y-%m-%d") if r[3] else ""
                    tong_no = float(r[5] or r[4] or 0.0)

                if ma_dt:
                    cur.execute(tx_sql, [ma_dt, ma_dt])
                    for tr in cur.fetchall():
                        p_co = float(tr[4] or 0.0)
                        da_thanh_toan += p_co
                        transactions.append(DebtTransaction(
                            ngay_ct=tr[0].strftime("%Y-%m-%d") if tr[0] else "",
                            so_ct=(tr[1] or "").strip(),
                            dien_giai=(tr[2] or "").strip(),
                            ps_no=float(tr[3] or 0.0),
                            ps_co=p_co,
                            ps_no_nt=float(tr[5] or 0.0),
                            ps_co_nt=float(tr[6] or 0.0)
                        ))
        except Exception as e:
            logger.warning(f"Error querying voucher debt detail ({stt}): {e}")

        con_lai = max(0.0, tong_no - da_thanh_toan)

        return DebtDetailResponse(
            ma_dt=ma_dt,
            ten_dt=ten_dt,
            stt=stt,
            so_ct=so_ct,
            ngay_ct=ngay_ct,
            tong_no=tong_no,
            da_thanh_toan=da_thanh_toan,
            con_lai=con_lai,
            transactions=transactions
        )

    def _fetch_voucher_items_map(
        self,
        cur: Any,
        stts: List[str],
    ) -> dict[str, List[DebtReconciliationItem]]:
        """Batch fetch CtBH0 item lines (READ-ONLY) for a list of voucher Stt keys."""
        items_by_stt: dict[str, List[DebtReconciliationItem]] = {}
        unique_stts = list(dict.fromkeys(s.strip() for s in stts if s and s.strip()))
        if not unique_stts:
            return items_by_stt

        batch_size = 1000
        for i in range(0, len(unique_stts), batch_size):
            chunk = unique_stts[i : i + batch_size]
            placeholders = ",".join(["?"] * len(chunk))
            items_sql = f"""
                SELECT
                    RTRIM(d.Stt) AS Stt,
                    RTRIM(d.Stt0) AS Stt0,
                    RTRIM(d.Ma_Vt) AS Ma_Vt,
                    {self.fn_uni}(ISNULL(v.Ten_Vt, '')) AS Ten_Vt,
                    {self.fn_uni}(COALESCE(NULLIF(d.Dvt_Ban, ''), NULLIF(d.Dvt, ''), '')) AS Dvt,
                    ISNULL(d.So_Tam, 0) AS So_Tam,
                    ISNULL(NULLIF(d.He_So8, 0), 1) AS He_So8,
                    d.So_Luong9,
                    d.So_Luong8,
                    d.So_Luong,
                    d.Gia_Nt2,
                    d.Gia_Nt9,
                    d.Tien_Nt2,
                    d.Tien_Nt9,
                    ISNULL(d.Chiet_Khau, 0) AS Chiet_Khau,
                    ISNULL(d.Tien_Nt4, 0) AS Tien_Nt4
                FROM {self.vp_db}.dbo.CtBH0 d WITH (NOLOCK)
                LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = d.Ma_Vt
                WHERE d.Stt IN ({placeholders})
                ORDER BY d.Stt ASC, d.Stt0 ASC
            """
            try:
                cur.execute(items_sql, chunk)
                for r in cur.fetchall() or []:
                    stt_val = (r[0] or "").strip()
                    if not stt_val:
                        continue
                    so_luong = float(r[7] if r[7] is not None and r[7] != 0 else (r[8] if r[8] is not None and r[8] != 0 else (r[9] or 0.0)))
                    don_gia_goc = float(r[11] or 0.0)
                    don_gia = float(r[10]) if r[10] is not None else don_gia_goc
                    thanh_tien = float(r[12]) if r[12] is not None else float(r[13] or 0.0)
                    items_by_stt.setdefault(stt_val, []).append(
                        DebtReconciliationItem(
                            stt0=(r[1] or "").strip(),
                            ma_vt=(r[2] or "").strip(),
                            ten_vt=(r[3] or "").strip(),
                            dvt=(r[4] or "").strip(),
                            so_tam=float(r[5] or 0.0),
                            he_so8=float(r[6] or 1.0),
                            so_luong=so_luong,
                            don_gia=don_gia,
                            thanh_tien=thanh_tien,
                            chiet_khau=float(r[14] or 0.0),
                            don_gia_goc=don_gia_goc,
                            tien_ck=float(r[15] or 0.0),
                        )
                    )
            except Exception as e:
                logger.warning(f"Error querying CtBH0 items batch for debt reconciliation: {e}")
        return items_by_stt

    def _query_ledger_period(
        self,
        ma_dt: str = "",
        ngay_bd: Optional[str] = None,
        ngay_kt: Optional[str] = None,
        tk: str = "131",
        include_items: bool = False,
    ) -> tuple[dict[str, Any], List[DebtLedgerEntry], dict[str, List[DebtReconciliationItem]]]:
        """Shared READ-ONLY query for SoCai period balances & entries (with optional CtBH0 items)."""
        import calendar
        from datetime import date

        today = date.today()
        last_day = calendar.monthrange(today.year, today.month)[1]
        start_str = (ngay_bd or "").strip()[:10] or f"{today.year:04d}-{today.month:02d}-01"
        end_str = (ngay_kt or "").strip()[:10] or f"{today.year:04d}-{today.month:02d}-{last_day:02d}"
        clean_ma_dt = (ma_dt or "").strip().upper()
        tk_clean = (tk or "131").strip() or "131"
        tk_param = f"{tk_clean}%"

        meta: dict[str, Any] = {
            "ma_dt": clean_ma_dt,
            "ten_dt": "",
            "gioi_han": 0.0,
            "tk": tk_clean,
            "ngay_bd": start_str,
            "ngay_kt": end_str,
            "du_dau": 0.0,
            "tong_ps_tang": 0.0,
            "tong_ps_giam": 0.0,
            "du_cuoi": 0.0,
        }
        if not clean_ma_dt:
            return meta, [], {}

        entries: List[DebtLedgerEntry] = []
        items_by_stt: dict[str, List[DebtReconciliationItem]] = {}

        # SARGable opening balance: tách riêng nhánh Nợ & Có thay vì OR trên 2 cặp cột khác nhau
        opening_sql = f"""
            SELECT
                ISNULL((
                    SELECT SUM(ISNULL(Du_No, 0) - ISNULL(Du_Co, 0))
                    FROM {self.vp_db}.dbo.CdK WITH (NOLOCK)
                    WHERE Tk LIKE ? AND Ma_Dt = ?
                ), 0)
                +
                ISNULL((
                    SELECT SUM(ISNULL(Tien, 0))
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Ngay_Ct < ? AND Tk_No LIKE ? AND Ma_Dt_No = ?
                ), 0)
                -
                ISNULL((
                    SELECT SUM(ISNULL(Tien, 0))
                    FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                    WHERE Ngay_Ct < ? AND Tk_Co LIKE ? AND Ma_Dt_Co = ?
                ), 0)
        """

        # SARGable ledger: UNION ALL 2 nhánh Nợ/Có, trả đủ toàn bộ dòng phát sinh trong kỳ
        ledger_sql = f"""
            SELECT
                RTRIM(Stt) AS Stt,
                RTRIM(Ma_Ct) AS Ma_Ct,
                Ngay_Ct,
                RTRIM(So_Ct) AS So_Ct,
                {self.fn_uni}(Dien_Giai) AS Dien_Giai,
                Ps_Tang,
                Ps_Giam
            FROM (
                SELECT
                    Stt, Ma_Ct, Ngay_Ct, So_Ct, Dien_Giai, Stt_Bt,
                    ISNULL(Tien, 0) AS Ps_Tang,
                    CAST(0 AS float) AS Ps_Giam
                FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                WHERE Ngay_Ct >= ? AND Ngay_Ct <= ?
                  AND Tk_No LIKE ? AND Ma_Dt_No = ?
                UNION ALL
                SELECT
                    Stt, Ma_Ct, Ngay_Ct, So_Ct, Dien_Giai, Stt_Bt,
                    CAST(0 AS float) AS Ps_Tang,
                    ISNULL(Tien, 0) AS Ps_Giam
                FROM {self.vp_db}.dbo.SoCai WITH (NOLOCK)
                WHERE Ngay_Ct >= ? AND Ngay_Ct <= ?
                  AND Tk_Co LIKE ? AND Ma_Dt_Co = ?
            ) t
            ORDER BY Ngay_Ct ASC, So_Ct ASC, Stt ASC, Stt_Bt ASC
        """

        try:
            with get_db_cursor(self.vp_db) as cur:
                try:
                    cur.execute(
                        f"SELECT TOP 1 {self.fn_uni}(Ten_Dt), ISNULL(Gioi_Han, 0) "
                        f"FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE Ma_Dt = ?",
                        [clean_ma_dt],
                    )
                    r = cur.fetchone()
                    if r:
                        if r[0]:
                            meta["ten_dt"] = r[0].strip()
                        meta["gioi_han"] = float(r[1] or 0.0)
                except Exception as e:
                    logger.warning(f"Error querying DmDt in debt ledger: {e}")

                cur.execute(
                    opening_sql,
                    [
                        tk_param, clean_ma_dt,
                        start_str, tk_param, clean_ma_dt,
                        start_str, tk_param, clean_ma_dt,
                    ],
                )
                r_open = cur.fetchone()
                if r_open:
                    meta["du_dau"] = float(r_open[0] or 0.0)

                cur.execute(
                    ledger_sql,
                    [
                        start_str, end_str, tk_param, clean_ma_dt,
                        start_str, end_str, tk_param, clean_ma_dt,
                    ],
                )
                running_balance = meta["du_dau"]
                tong_ps_tang = 0.0
                tong_ps_giam = 0.0
                candidate_stts: List[str] = []
                seen_candidate_stts: set[str] = set()
                for row in cur.fetchall() or []:
                    ps_tang = float(row[5] or 0.0)
                    ps_giam = float(row[6] or 0.0)
                    if ps_tang == 0 and ps_giam == 0:
                        continue
                    stt_val = (row[0] or "").strip()
                    ma_ct_val = (row[1] or "").strip()
                    tong_ps_tang += ps_tang
                    tong_ps_giam += ps_giam
                    running_balance += ps_tang - ps_giam
                    entries.append(
                        DebtLedgerEntry(
                            stt=stt_val,
                            ma_ct=ma_ct_val,
                            ngay_ct=row[2].strftime("%Y-%m-%d") if row[2] else "",
                            so_ct=(row[3] or "").strip(),
                            dien_giai=(row[4] or "").strip(),
                            ps_tang=ps_tang,
                            ps_giam=ps_giam,
                            luy_ke=running_balance,
                        )
                    )
                    if (
                        include_items
                        and stt_val
                        and stt_val not in seen_candidate_stts
                        and _can_have_ctbh_items(ma_ct_val)
                    ):
                        seen_candidate_stts.add(stt_val)
                        candidate_stts.append(stt_val)

                meta["tong_ps_tang"] = tong_ps_tang
                meta["tong_ps_giam"] = tong_ps_giam
                if include_items and candidate_stts:
                    items_by_stt = self._fetch_voucher_items_map(cur, candidate_stts)
        except Exception as e:
            logger.warning(f"Error querying debt ledger ({clean_ma_dt}): {e}")

        meta["du_cuoi"] = meta["du_dau"] + meta["tong_ps_tang"] - meta["tong_ps_giam"]
        return meta, entries, items_by_stt

    def get_customer_debt_ledger(
        self,
        ma_dt: str = "",
        ngay_bd: Optional[str] = None,
        ngay_kt: Optional[str] = None,
        tk: str = "131",
    ) -> DebtLedgerResponse:
        """
        Sổ chi tiết công nợ phải thu theo khoảng ngày (Dư đầu kỳ, phát sinh trong kỳ, dư cuối kỳ).
        100% READ-ONLY (SELECT only).
        """
        meta, entries, _ = self._query_ledger_period(
            ma_dt=ma_dt, ngay_bd=ngay_bd, ngay_kt=ngay_kt, tk=tk, include_items=False
        )
        du_dau = meta["du_dau"]
        du_cuoi = meta["du_cuoi"]
        return DebtLedgerResponse(
            ma_dt=meta["ma_dt"],
            ten_dt=meta["ten_dt"],
            gioi_han=meta["gioi_han"],
            tk=meta["tk"],
            ngay_bd=meta["ngay_bd"],
            ngay_kt=meta["ngay_kt"],
            du_dau=du_dau,
            du_dau_tang=du_dau if du_dau > 0 else 0.0,
            du_dau_giam=-du_dau if du_dau < 0 else 0.0,
            tong_ps_tang=meta["tong_ps_tang"],
            tong_ps_giam=meta["tong_ps_giam"],
            du_cuoi=du_cuoi,
            du_cuoi_tang=du_cuoi if du_cuoi > 0 else 0.0,
            du_cuoi_giam=-du_cuoi if du_cuoi < 0 else 0.0,
            entries=entries,
        )

    def get_customer_debt_reconciliation(
        self,
        ma_dt: str = "",
        ngay_bd: Optional[str] = None,
        ngay_kt: Optional[str] = None,
        tk: str = "131",
    ) -> DebtReconciliationResponse:
        """
        Đối chiếu công nợ chi tiết kèm từng dòng hàng hóa (CtBH0) của các chứng từ trong kỳ.
        100% READ-ONLY (SELECT only).
        """
        meta, base_entries, items_by_stt = self._query_ledger_period(
            ma_dt=ma_dt, ngay_bd=ngay_bd, ngay_kt=ngay_kt, tk=tk, include_items=True
        )
        du_dau = meta["du_dau"]
        du_cuoi = meta["du_cuoi"]
        attached_stts: set[str] = set()
        recon_entries: List[DebtReconciliationEntry] = []
        for entry in base_entries:
            stt_val = entry.stt
            entry_items: List[DebtReconciliationItem] = []
            if stt_val and stt_val not in attached_stts:
                entry_items = items_by_stt.get(stt_val, [])
                attached_stts.add(stt_val)
            recon_entries.append(
                DebtReconciliationEntry(
                    stt=entry.stt,
                    ma_ct=entry.ma_ct,
                    ngay_ct=entry.ngay_ct,
                    so_ct=entry.so_ct,
                    dien_giai=entry.dien_giai,
                    ps_tang=entry.ps_tang,
                    ps_giam=entry.ps_giam,
                    luy_ke=entry.luy_ke,
                    items=entry_items,
                )
            )
        return DebtReconciliationResponse(
            ma_dt=meta["ma_dt"],
            ten_dt=meta["ten_dt"],
            gioi_han=meta["gioi_han"],
            tk=meta["tk"],
            ngay_bd=meta["ngay_bd"],
            ngay_kt=meta["ngay_kt"],
            du_dau=du_dau,
            du_dau_tang=du_dau if du_dau > 0 else 0.0,
            du_dau_giam=-du_dau if du_dau < 0 else 0.0,
            tong_ps_tang=meta["tong_ps_tang"],
            tong_ps_giam=meta["tong_ps_giam"],
            du_cuoi=du_cuoi,
            du_cuoi_tang=du_cuoi if du_cuoi > 0 else 0.0,
            du_cuoi_giam=-du_cuoi if du_cuoi < 0 else 0.0,
            entries=recon_entries,
        )


debt_repository = DebtRepository()
