"""Mixin lưu, xóa và kiểm tra trùng số chứng từ CtT / CtT0."""

from __future__ import annotations

import logging
from typing import Any, List, Optional, Tuple

from app.repositories.cash_vouchers.queries import _NH_CT_BY_MA_CT
from app.repositories.ledger_posting import ensure_cash_voucher_socai
from app.repositories.voucher.helpers import increment_voucher_number
from app.schemas.cash_voucher import (
    CashVoucherCreateRequest,
    CashVoucherDeleteResponse,
    CashVoucherSaveResponse,
)
from app.utils.money import round_amount, round_vnd

logger = logging.getLogger("app.repositories.cash_voucher")

_CTT0_BATCH_SIZE = 50


class CashVoucherMutationMixin:
    def _check_duplicate_number(
        self,
        ma_dvcs: str,
        moi_sua: str,
        stt: str,
        ma_ct: str,
        ngay_ct: str,
        so_ct: str,
        cur: Any,
        prefer_month_max: bool,
    ) -> Tuple[bool, str]:
        clean_ma_ct = (ma_ct or "C1").strip().upper()
        curr_so_ct = (so_ct or "").strip()
        facade = self._facade()
        _, _, lock_period = facade.voucher_repository._month_date_bounds(ngay_ct)
        try:
            cur.execute(
                """
                SET NOCOUNT ON;
                DECLARE @rc int;
                EXEC @rc = sp_getapplock @Resource=?, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000;
                IF @rc < 0
                    THROW 50001, 'Could not acquire voucher number lock (sp_getapplock timeout)', 1;
                """,
                [f"web_vfp_soct:{self.vp_db}:CtT:{clean_ma_ct}:{lock_period}"],
            )
        except Exception as e:
            if "50001" in str(e) or "sp_getapplock timeout" in str(e):
                raise ValueError(
                    "Hệ thống đang bận cấp số chứng từ cho máy khác, vui lòng thử lưu lại sau giây lát."
                ) from e
            logger.warning(f"sp_getapplock warning (CtT): {e}")

        if prefer_month_max or not curr_so_ct:
            next_so_ct = self.get_next_voucher_number(
                ma_dvcs=ma_dvcs,
                ma_ct=clean_ma_ct,
                ngay_ct=ngay_ct,
                cur=cur,
            )
            return bool(curr_so_ct and next_so_ct != curr_so_ct), next_so_ct

        is_dup_initially = False
        check_so_ct = curr_so_ct
        for attempt in range(500):
            is_dup = facade.voucher_repository._exec_check_number(
                cur, self.vp_db, ma_dvcs or "S1", moi_sua or "S", stt or "", clean_ma_ct, ngay_ct, check_so_ct
            )
            if attempt == 0:
                is_dup_initially = is_dup
            if not is_dup:
                return is_dup_initially, check_so_ct
            check_so_ct = increment_voucher_number(check_so_ct)
        return is_dup_initially, check_so_ct

    def _normalize_and_total(
        self,
        data: CashVoucherCreateRequest,
    ) -> Tuple[float, float, float, float, float, float]:
        safe_ty_gia = float(data.ty_gia) if data.ty_gia and data.ty_gia > 0 else 1.0
        safe_ma_tte = (data.ma_tte or "VND").strip().upper()
        is_vnd = safe_ma_tte == "VND"

        sum_nt = 0.0
        sum_vnd = 0.0
        sum_nt3 = 0.0
        sum_vnd3 = 0.0

        for idx, it in enumerate(data.items):
            tk_no = (it.tk_no or "").strip()
            tk_co = (it.tk_co or "").strip()
            if not tk_no or not tk_co:
                raise ValueError(f"Dòng {idx + 1}: Tài khoản Nợ và Tài khoản Có là bắt buộc!")

            it.tk_no = tk_no
            it.tk_co = tk_co
            it.stt_nv = idx + 1

            tien_nt = float(it.tien_nt or 0.0)
            if tien_nt <= 0:
                raise ValueError(f"Dòng {idx + 1}: Số tiền phải lớn hơn 0!")

            it.tien_nt = float(round_vnd(tien_nt)) if is_vnd else round_amount(tien_nt, 2)
            it.tien = float(round_vnd(it.tien_nt * safe_ty_gia))

            thue_rate = float(it.thue_gtgt or 0.0)
            if it.tien_nt3 and float(it.tien_nt3) > 0:
                tien_nt3 = float(it.tien_nt3)
            elif thue_rate > 0:
                tien_nt3 = (
                    float(round_vnd(it.tien_nt * thue_rate / 100.0))
                    if is_vnd
                    else round_amount(it.tien_nt * thue_rate / 100.0, 2)
                )
            else:
                tien_nt3 = 0.0

            it.tien_nt3 = tien_nt3 if tien_nt3 > 0 else 0.0
            it.tien3 = float(round_vnd(it.tien_nt3 * safe_ty_gia)) if it.tien_nt3 > 0 else 0.0
            it.loai_vat = (it.loai_vat or "1").strip() or "1"
            it.dieu_chinh = (it.dieu_chinh or "K").strip() or "K"

            sum_nt += it.tien_nt
            sum_vnd += it.tien
            sum_nt3 += it.tien_nt3
            sum_vnd3 += it.tien3

        ttien_nt = float(round_vnd(sum_nt)) if is_vnd else round_amount(sum_nt, 2)
        ttien = float(round_vnd(sum_vnd))
        ttien_nt3 = float(round_vnd(sum_nt3)) if is_vnd else round_amount(sum_nt3, 2)
        ttien3 = float(round_vnd(sum_vnd3))
        ttien_nt0 = round_amount(ttien_nt + ttien_nt3, 2)
        ttien0 = float(round_vnd(ttien + ttien3))
        return ttien_nt, ttien, ttien_nt3, ttien3, ttien_nt0, ttien0

    def _insert_voucher_in_tx(
        self,
        cur: Any,
        mode: str,
        stt: str,
        final_so_ct: str,
        data: CashVoucherCreateRequest,
        totals: Tuple[float, float, float, float, float, float],
        user_name: str,
    ) -> None:
        clean_ma_ct = (data.ma_ct or "C1").strip().upper()
        nh_ct = (data.nh_ct or _NH_CT_BY_MA_CT.get(clean_ma_ct, "1")).strip()
        kieu_ct = data.kieu_ct if data.kieu_ct else " "
        safe_ty_gia = float(data.ty_gia) if data.ty_gia and data.ty_gia > 0 else 1.0
        safe_ma_tte = (data.ma_tte or "VND").strip().upper()
        ttien_nt, ttien, ttien_nt3, ttien3, ttien_nt0, ttien0 = totals

        if mode == "M":
            cur.execute(
                f"""
                INSERT INTO {self.vp_db}.dbo.CtT (
                    Stt, Ma_DvCs, Ma_Ct, Kieu_Ct, Nh_Ct,
                    Ngay_Ct, So_Ct, So_Seri, Ma_Tte, Ty_Gia,
                    Ma_Dt0, Ong_Ba, Dia_Chi, Dien_Giai0, Desc_EN0,
                    TTien_Nt, TTien, TTien_Nt3, TTien3, TTien_Nt0, TTien0,
                    Han_Tt, Ct_Di_Kem, So_Ct0, Ngay_Ct0,
                    UserName, Posted, Confirmed, Printed
                ) VALUES (
                    ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, {self.fn_tcvn}(?), {self.fn_tcvn}(?), {self.fn_tcvn}(?), {self.fn_tcvn}(?),
                    ?, ?, ?, ?, ?, ?,
                    ?, {self.fn_tcvn}(?), ?, ?,
                    ?, ?, ?, ?
                )
                """,
                [
                    stt, data.ma_dvcs or "S1", clean_ma_ct, kieu_ct, nh_ct,
                    data.ngay_ct, final_so_ct, data.so_seri or None, safe_ma_tte, safe_ty_gia,
                    (data.ma_dt0 or "").strip().upper() or None,
                    data.ong_ba or "", data.dia_chi or "", data.dien_giai0 or "", data.desc_en0 or None,
                    ttien_nt, ttien, ttien_nt3 or None, ttien3 or None, ttien_nt0, ttien0,
                    data.han_tt or 0, data.ct_di_kem or None, data.so_ct0 or None, data.ngay_ct0 or None,
                    user_name or "KTCN3", 1 if data.posted is not False else 0, 1 if data.confirmed is not False else 0,
                    1 if data.printed else None,
                ],
            )
        else:
            cur.execute(
                f"DELETE FROM {self.vp_db}.dbo.SoCai WHERE Stt = ?",
                [stt],
            )
            cur.execute(
                f"DELETE FROM {self.vp_db}.dbo.CtT0 WHERE Stt = ?",
                [stt],
            )
            cur.execute(
                f"""
                UPDATE {self.vp_db}.dbo.CtT SET
                    Ma_DvCs = ?, Ma_Ct = ?, Kieu_Ct = ?, Nh_Ct = ?,
                    Ngay_Ct = ?, So_Ct = ?, So_Seri = ?, Ma_Tte = ?, Ty_Gia = ?,
                    Ma_Dt0 = ?, Ong_Ba = {self.fn_tcvn}(?), Dia_Chi = {self.fn_tcvn}(?),
                    Dien_Giai0 = {self.fn_tcvn}(?), Desc_EN0 = {self.fn_tcvn}(?),
                    TTien_Nt = ?, TTien = ?, TTien_Nt3 = ?, TTien3 = ?, TTien_Nt0 = ?, TTien0 = ?,
                    Han_Tt = ?, Ct_Di_Kem = {self.fn_tcvn}(?), So_Ct0 = ?, Ngay_Ct0 = ?,
                    Posted = ?, Confirmed = ?, Printed = ?
                WHERE Stt = ?
                """,
                [
                    data.ma_dvcs or "S1", clean_ma_ct, kieu_ct, nh_ct,
                    data.ngay_ct, final_so_ct, data.so_seri or None, safe_ma_tte, safe_ty_gia,
                    (data.ma_dt0 or "").strip().upper() or None,
                    data.ong_ba or "", data.dia_chi or "", data.dien_giai0 or "", data.desc_en0 or None,
                    ttien_nt, ttien, ttien_nt3 or None, ttien3 or None, ttien_nt0, ttien0,
                    data.han_tt or 0, data.ct_di_kem or None, data.so_ct0 or None, data.ngay_ct0 or None,
                    1 if data.posted is not False else 0, 1 if data.confirmed is not False else 0,
                    1 if data.printed else None,
                    stt,
                ],
            )

        stt0_list = self._facade().voucher_repository.generate_stts_batch(data.ma_dvcs or "S1", len(data.items), cur)
        row_ph = (
            f"(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, "
            f"{self.fn_tcvn}(?), {self.fn_tcvn}(?), ?, ?, ?, {self.fn_tcvn}(?), ?, ?, ?, ?, ?)"
        )
        insert_prefix = f"""
            INSERT INTO {self.vp_db}.dbo.CtT0 (
                Stt, Stt0, Tien_Nt, Tien, Tien_Nt3, Tien3,
                Ma_Dt, Ma_Hd, Ma_Bp, Ma_Km, Ma_Sp,
                Tk_No, Tk_Co, Tk_No3, Tk_Co3,
                Dien_Giai, Desc_EN,
                Ma_Thue, Thue_GtGt, Ma_DtGtGt, Ten_DtGtGt,
                Ngay_Ct0, So_Ct0, So_Seri0, Loai_VAT, Dieu_Chinh, Stt_Nv
            ) VALUES """

        fallback_dt = (data.ma_dt0 or "").strip().upper()
        for start in range(0, len(data.items), _CTT0_BATCH_SIZE):
            batch_items = data.items[start:start + _CTT0_BATCH_SIZE]
            batch_stt0s = stt0_list[start:start + _CTT0_BATCH_SIZE]
            params: List[Any] = []
            for it, stt0 in zip(batch_items, batch_stt0s):
                row_dt = (it.ma_dt or "").strip().upper() or fallback_dt or None
                params.extend([
                    stt,
                    stt0,
                    it.tien_nt or 0.0,
                    it.tien or 0.0,
                    it.tien_nt3 if it.tien_nt3 else None,
                    it.tien3 if it.tien3 else None,
                    row_dt,
                    (it.ma_hd or "").strip() or None,
                    (it.ma_bp or "").strip() or None,
                    (it.ma_km or "").strip() or None,
                    (it.ma_sp or "").strip() or None,
                    it.tk_no,
                    it.tk_co,
                    (it.tk_no3 or "").strip() or None,
                    (it.tk_co3 or "").strip() or None,
                    it.dien_giai or data.dien_giai0 or "",
                    it.desc_en or None,
                    (it.ma_thue or "").strip() or None,
                    it.thue_gtgt if it.thue_gtgt else None,
                    (it.ma_dtgtgt or "").strip() or None,
                    it.ten_dtgtgt or None,
                    it.ngay_ct0 or None,
                    (it.so_ct0 or "").strip() or None,
                    (it.so_seri0 or "").strip() or None,
                    it.loai_vat or "1",
                    it.dieu_chinh or "K",
                    it.stt_nv or 1,
                ])
            cur.execute(insert_prefix + ",\n".join([row_ph] * len(batch_items)), params)

        # Post vào Sổ Cái qua Stored Procedure chuẩn VP_2014.dbo.CtT_Post
        try:
            cur.execute(
                f"""
                SET NOCOUNT ON;
                DECLARE @res smallint;
                EXEC {self.vp_db}.dbo.CtT_Post @p_Stt=?, @p_Result=@res OUTPUT;
                """,
                [stt],
            )
        except Exception as e:
            logger.warning(f"CtT_Post warning ({stt}): {e}")
            if mode == "S":
                raise

        ensure_cash_voucher_socai(
            cur,
            self.vp_db,
            self.fn_tcvn,
            ma_dvcs=data.ma_dvcs or "S1",
            stt=stt,
            ma_ct=clean_ma_ct,
            nh_ct=nh_ct,
            ngay_ct=data.ngay_ct,
            so_ct=final_so_ct,
            ma_dt0=data.ma_dt0 or "",
            ong_ba=data.ong_ba or "",
            dien_giai0=data.dien_giai0 or "",
            ma_tte=safe_ma_tte,
            ty_gia=safe_ty_gia,
            posted=(data.posted is not False),
            items=data.items,
        )

        try:
            cur.execute(
                f"SET NOCOUNT ON; EXEC {self.sys_db}.dbo.ST_Save_Number @p_Ma_DvCs=?, @p_Ma_Ct=?, @p_So_Ct=?",
                [data.ma_dvcs or "S1", clean_ma_ct, final_so_ct],
            )
        except Exception as e:
            logger.warning(f"ST_Save_Number warning (CtT): {e}")

    def save_cash_voucher(
        self,
        data: CashVoucherCreateRequest,
        mode: str = "M",
        stt_override: Optional[str] = None,
        user_name: str = "KTCN3",
    ) -> CashVoucherSaveResponse:
        clean_ma_ct = (data.ma_ct or "C1").strip().upper()
        if clean_ma_ct not in _NH_CT_BY_MA_CT:
            raise ValueError(f"Mã chứng từ '{clean_ma_ct}' không thuộc nhóm Tiền mặt / Ngân hàng (C1..C4)!")
        if not data.ngay_ct or not data.ngay_ct.strip():
            raise ValueError("Ngày chứng từ là bắt buộc!")
        if not data.items:
            raise ValueError("Chứng từ phải có ít nhất 1 dòng hạch toán!")

        facade = self._facade()
        ngay_kt_ht = facade.voucher_repository.get_closing_date(data.ma_dvcs or "S1")
        if ngay_kt_ht and data.ngay_ct <= ngay_kt_ht:
            raise ValueError(f"Ngày chứng từ ({data.ngay_ct}) nằm trong kỳ đã khóa sổ (đến ngày {ngay_kt_ht})!")

        totals = self._normalize_and_total(data)

        with facade.get_db_transaction(self.vp_db) as (_, cur):
            clean_ma_dt0 = (data.ma_dt0 or "").strip().upper()
            if clean_ma_dt0:
                cur.execute(
                    f"SELECT TOP 1 1 FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE Ma_Dt = ?",
                    [clean_ma_dt0],
                )
                if cur.fetchone() is None:
                    raise ValueError(
                        f"Mã đối tượng '{clean_ma_dt0}' không tồn tại trong danh mục DmDt!"
                    )
            data.ma_dt0 = clean_ma_dt0

            raw_so_ct = (data.so_ct or "").strip()
            use_month_max = (mode == "M") and not bool(data.custom_so_ct) and not bool(raw_so_ct)
            _, final_so_ct = self._check_duplicate_number(
                ma_dvcs=data.ma_dvcs or "S1",
                moi_sua=mode,
                stt=stt_override or "",
                ma_ct=clean_ma_ct,
                ngay_ct=data.ngay_ct,
                so_ct=raw_so_ct,
                cur=cur,
                prefer_month_max=use_month_max,
            )
            data.so_ct = final_so_ct

            if mode == "M":
                stt = facade.voucher_repository.generate_stt(data.ma_dvcs or "S1", cur)
            else:
                if not stt_override or not stt_override.strip():
                    raise ValueError("Chế độ sửa yêu cầu mã chứng từ (stt) hợp lệ!")
                stt = stt_override.strip()

            self._insert_voucher_in_tx(cur, mode, stt, final_so_ct, data, totals, user_name)

        return CashVoucherSaveResponse(
            stt=stt,
            so_ct=final_so_ct,
            message="Lưu chứng từ thu chi / ngân hàng thành công.",
        )

    def delete_cash_voucher(self, stt: str, user_name: str = "KTCN3") -> CashVoucherDeleteResponse:
        clean_stt = (stt or "").strip()
        if not clean_stt:
            raise ValueError("Mã chứng từ không được để trống!")

        facade = self._facade()
        with facade.get_db_transaction(self.vp_db) as (_, cur):
            cur.execute(
                f"SELECT Ngay_Ct FROM {self.vp_db}.dbo.CtT WITH (NOLOCK) WHERE Stt = ?",
                [clean_stt],
            )
            row = cur.fetchone()
            if not row:
                raise ValueError(f"Không tìm thấy chứng từ có mã {clean_stt}.")

            ngay_ct = row[0].strftime("%Y-%m-%d") if row[0] else ""
            ngay_kt_ht = facade.voucher_repository.get_closing_date()
            if ngay_kt_ht and ngay_ct and ngay_ct <= ngay_kt_ht:
                raise ValueError(f"Không thể xóa chứng từ trong kỳ đã khóa sổ (đến ngày {ngay_kt_ht})!")

            try:
                cur.execute(
                    f"SET NOCOUNT ON; EXEC {self.vp_db}.dbo.CtT_Delete @p_Stt=?, @p_UserName=?",
                    [clean_stt, user_name or "KTCN3"],
                )
            except Exception as e:
                logger.warning(f"CtT_Delete SP warning, executing cascaded SQL delete: {e}")
                cur.execute(f"DELETE FROM {self.vp_db}.dbo.SoCai WHERE Stt = ?", [clean_stt])
                cur.execute(f"DELETE FROM {self.vp_db}.dbo.CtT0 WHERE Stt = ?", [clean_stt])
                cur.execute(f"DELETE FROM {self.vp_db}.dbo.CtT WHERE Stt = ?", [clean_stt])

        return CashVoucherDeleteResponse(stt=clean_stt, message="Xóa chứng từ thành công.")
