"""Mixin ghi/xóa chứng từ ACID và đồng bộ sổ cái VP_2014."""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from app.repositories.ledger_posting import (
    delete_voucher_ledgers,
    post_gl_voucher,
    post_inventory_voucher,
)
from app.repositories.modules.specs import reraise_if_sql_unavailable
from app.repositories.voucher.helpers import increment_voucher_number
from app.schemas.module_voucher import ModuleVoucherDetailResponse, ModuleVoucherSaveRequest

logger = logging.getLogger("app.repositories.module_voucher")


class ModuleVoucherMutationMixin:
    def _check_and_reserve_number(
        self,
        cur: Any,
        module_key: str,
        ma_dvcs: str,
        mode: str,
        stt: str,
        ma_ct: str,
        ngay_ct: str,
        raw_so_ct: str,
        custom_so_ct: bool,
    ) -> str:
        clean_so_ct = (raw_so_ct or "").strip()
        if mode == "M":
            resource = f"MV_{ma_dvcs}_{ma_ct}_{ngay_ct[:7]}"
            try:
                cur.execute(
                    "SET NOCOUNT ON; DECLARE @rc int; "
                    "EXEC @rc = sp_getapplock @Resource=?, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000; "
                    "SELECT @rc;",
                    [resource],
                )
            except Exception as exc:
                logger.debug(f"sp_getapplock skipped: {exc}")

        if not clean_so_ct:
            return self.get_next_voucher_number(
                module_key=module_key, ma_ct=ma_ct, ngay_ct=ngay_ct, ma_dvcs=ma_dvcs, cur=cur
            )

        is_dup = self._exec_check_number(cur, ma_dvcs, mode, stt, ma_ct, ngay_ct, clean_so_ct)
        if is_dup:
            if custom_so_ct or mode == "S":
                raise ValueError(f"Số chứng từ '{clean_so_ct}' đã tồn tại trong kỳ!")
            candidate = clean_so_ct
            for _ in range(50):
                candidate = increment_voucher_number(candidate)
                if not self._exec_check_number(cur, ma_dvcs, mode, stt, ma_ct, ngay_ct, candidate):
                    return candidate
            raise ValueError(f"Không thể cấp số chứng từ tự động cho '{clean_so_ct}'.")
        return clean_so_ct

    def _upsert_module_header(
        self,
        cur: Any,
        *,
        module_key: str,
        hdr: str,
        mode: str,
        stt: str,
        ma_dvcs: str,
        ma_ct: str,
        nh_ct: str,
        ngay_ct: str,
        final_so_ct: str,
        req: ModuleVoucherSaveRequest,
        clean_ma_dt: str,
        clean_ma_nx: str,
        clean_tk: str,
        clean_ma_hd: Optional[str],
        clean_ma_bp: Optional[str],
        clean_ma_km: Optional[str],
        clean_ma_xe: Optional[str],
        ma_tte: str,
        ty_gia: float,
        sum_goods_nt: float,
        sum_goods_vnd: float,
        sum_tax_nt: float,
        sum_tax_vnd: float,
        total_all_nt: float,
        total_all_vnd: float,
        posted: bool,
    ) -> None:
        if module_key == "gl-voucher":
            if mode == "M":
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{hdr}
                    (Stt, Ma_DvCs, Ma_Ct, Nh_Ct, So_Ct, Ngay_Ct, Ma_Dt, Ong_Ba, Dia_Chi, Dien_Giai0,
                     Ct_Di_Kem, Ma_Tte, Ty_Gia, TTien_Nt, TTien, Confirmed, UserName)
                    VALUES (?, ?, ?, ?, ?, ?, ?, {self.fn_tcvn}(?), {self.fn_tcvn}(?), {self.fn_tcvn}(?),
                            ?, ?, ?, ?, ?, 1, ?)
                    """,
                    [
                        stt, ma_dvcs, ma_ct, nh_ct, final_so_ct, ngay_ct,
                        clean_ma_dt or None, req.ong_ba or "", req.dia_chi or "", req.dien_giai0 or "",
                        (req.ct_di_kem or "").strip()[:20] or None,
                        ma_tte, ty_gia, total_all_nt, total_all_vnd, req.user_name or "ADMIN",
                    ],
                )
            else:
                cur.execute(
                    f"""
                    UPDATE {self.vp_db}.dbo.{hdr} SET
                        Ma_Ct=?, Nh_Ct=?, So_Ct=?, Ngay_Ct=?, Ma_Dt=?, Ong_Ba={self.fn_tcvn}(?),
                        Dia_Chi={self.fn_tcvn}(?), Dien_Giai0={self.fn_tcvn}(?), Ct_Di_Kem=?,
                        Ma_Tte=?, Ty_Gia=?, TTien_Nt=?, TTien=?
                    WHERE Stt=?
                    """,
                    [
                        ma_ct, nh_ct, final_so_ct, ngay_ct, clean_ma_dt or None,
                        req.ong_ba or "", req.dia_chi or "", req.dien_giai0 or "",
                        (req.ct_di_kem or "").strip()[:20] or None,
                        ma_tte, ty_gia, total_all_nt, total_all_vnd, stt,
                    ],
                )
            return

        if module_key == "purchase":
            tk3 = (req.tk3 or ("1331" if sum_tax_vnd > 0 else "")).strip() or None
            tk_du3 = (req.tk_du3 or (clean_tk or "3311" if sum_tax_vnd > 0 else "")).strip() or None
            if mode == "M":
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{hdr}
                    (Stt, Ma_DvCs, Ma_Ct, Nh_Ct, Ngay_Ct, Ngay_Ps, So_Ct, Ma_HD, Ma_Dt, Ong_Ba, Dia_Chi,
                     Dien_Giai0, Ma_Nx, Ma_Km, Ma_Bp, Ma_Xe, Tk, Tk3, Tk_Du3,
                     TTien_Nt0, TTien_Nt3, TTien_Nt, TTien0, TTien3, TTien,
                     Ma_Thue, Thue_GTGT, Ma_Tte, Ty_Gia, Posted, Confirmed, UserName,
                     Ma_DtGtGt, Ten_DtGtGt, So_Ct0, So_Seri0, Ngay_Ct0)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, {self.fn_tcvn}(?), {self.fn_tcvn}(?),
                            {self.fn_tcvn}(?), ?, ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, 1, ?,
                            ?, {self.fn_tcvn}(?), ?, ?, ?)
                    """,
                    [
                        stt, ma_dvcs, ma_ct, nh_ct, ngay_ct, ngay_ct, final_so_ct, clean_ma_hd,
                        clean_ma_dt, req.ong_ba or "", req.dia_chi or "", req.dien_giai0 or "",
                        clean_ma_nx, clean_ma_km, clean_ma_bp, clean_ma_xe, clean_tk or "3311",
                        tk3, tk_du3,
                        sum_goods_nt, sum_tax_nt, total_all_nt,
                        sum_goods_vnd, sum_tax_vnd, total_all_vnd,
                        (req.ma_thue or "").strip() or None, float(req.thue_gtgt or 0.0),
                        ma_tte, ty_gia, 1 if posted else 0, req.user_name or "ADMIN",
                        (req.ma_dtgtgt or "").strip() or None, req.ten_dtgtgt or "",
                        (req.so_ct0 or "").strip() or None, (req.so_seri0 or "").strip() or None,
                        (req.ngay_ct0 or "").strip()[:10] or None,
                    ],
                )
            else:
                cur.execute(
                    f"""
                    UPDATE {self.vp_db}.dbo.{hdr} SET
                        Ma_Ct=?, Nh_Ct=?, Ngay_Ct=?, Ngay_Ps=?, So_Ct=?, Ma_HD=?, Ma_Dt=?,
                        Ong_Ba={self.fn_tcvn}(?), Dia_Chi={self.fn_tcvn}(?), Dien_Giai0={self.fn_tcvn}(?),
                        Ma_Nx=?, Ma_Km=?, Ma_Bp=?, Ma_Xe=?, Tk=?, Tk3=?, Tk_Du3=?,
                        TTien_Nt0=?, TTien_Nt3=?, TTien_Nt=?, TTien0=?, TTien3=?, TTien=?,
                        Ma_Thue=?, Thue_GTGT=?, Ma_Tte=?, Ty_Gia=?,
                        Ma_DtGtGt=?, Ten_DtGtGt={self.fn_tcvn}(?), So_Ct0=?, So_Seri0=?, Ngay_Ct0=?, Posted=?
                    WHERE Stt=?
                    """,
                    [
                        ma_ct, nh_ct, ngay_ct, ngay_ct, final_so_ct, clean_ma_hd, clean_ma_dt,
                        req.ong_ba or "", req.dia_chi or "", req.dien_giai0 or "",
                        clean_ma_nx, clean_ma_km, clean_ma_bp, clean_ma_xe, clean_tk or "3311",
                        tk3, tk_du3,
                        sum_goods_nt, sum_tax_nt, total_all_nt,
                        sum_goods_vnd, sum_tax_vnd, total_all_vnd,
                        (req.ma_thue or "").strip() or None, float(req.thue_gtgt or 0.0),
                        ma_tte, ty_gia,
                        (req.ma_dtgtgt or "").strip() or None, req.ten_dtgtgt or "",
                        (req.so_ct0 or "").strip() or None, (req.so_seri0 or "").strip() or None,
                        (req.ngay_ct0 or "").strip()[:10] or None, 1 if posted else 0,
                        stt,
                    ],
                )
            return

        if mode == "M":
            cur.execute(
                f"""
                INSERT INTO {self.vp_db}.dbo.{hdr}
                (Stt, Ma_DvCs, Ma_Ct, Nh_Ct, Ma_Tte, Ty_Gia, TTien_Nt, TTien, Ngay_Ps, Ngay_Ct,
                 So_Ct, Ma_HD, Ma_Dt, Ong_Ba, Dia_Chi, Dien_Giai0,
                 Ma_Bp, Ma_Km, Ma_Nx, Tk, Ma_Xe, UserName, Posted, Confirmed)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, {self.fn_tcvn}(?), {self.fn_tcvn}(?), {self.fn_tcvn}(?),
                        ?, ?, ?, ?, ?, ?, ?, 1)
                """,
                [
                    stt, ma_dvcs, ma_ct, nh_ct, ma_tte, ty_gia,
                    total_all_nt, total_all_vnd, ngay_ct, ngay_ct,
                    final_so_ct, clean_ma_hd, clean_ma_dt,
                    req.ong_ba or "", req.dia_chi or "", req.dien_giai0 or "",
                    clean_ma_bp, clean_ma_km, clean_ma_nx, clean_tk or None, clean_ma_xe,
                    req.user_name or "ADMIN", 1 if posted else 0,
                ],
            )
        else:
            cur.execute(
                f"""
                UPDATE {self.vp_db}.dbo.{hdr} SET
                    Ma_Ct=?, Nh_Ct=?, Ma_Tte=?, Ty_Gia=?, Ngay_Ct=?, Ngay_Ps=?, So_Ct=?,
                    Ma_HD=?, Ma_Dt=?, Ong_Ba={self.fn_tcvn}(?), Dia_Chi={self.fn_tcvn}(?),
                    Dien_Giai0={self.fn_tcvn}(?), Ma_Bp=?, Ma_Km=?, Ma_Nx=?, Tk=?, Ma_Xe=?,
                    TTien_Nt=?, TTien=?, Posted=?
                WHERE Stt=?
                """,
                [
                    ma_ct, nh_ct, ma_tte, ty_gia, ngay_ct, ngay_ct, final_so_ct,
                    clean_ma_hd, clean_ma_dt, req.ong_ba or "", req.dia_chi or "",
                    req.dien_giai0 or "", clean_ma_bp, clean_ma_km, clean_ma_nx,
                    clean_tk or None, clean_ma_xe, total_all_nt, total_all_vnd,
                    1 if posted else 0, stt,
                ],
            )

    def _replace_detail_rows(
        self,
        cur: Any,
        dtl: str,
        kind: str,
        spec: Dict[str, Any],
        ma_dvcs: str,
        stt: str,
        norm_items: List[Dict[str, Any]],
    ) -> None:
        cur.execute(f"DELETE FROM {self.vp_db}.dbo.{dtl} WHERE Stt = ?", [stt])
        stt0_list = self._facade().voucher_repository.generate_stts_batch(ma_dvcs, len(norm_items), cur)
        for it, stt0 in zip(norm_items, stt0_list):
            it["stt0"] = stt0
            if kind == "gl":
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{dtl}
                    (Stt0, Stt, Stt_NV, Dien_Giai, No_Co, Tk, Tien_Nt, Tien, Ma_Dt, Ma_Bp, Ma_Km, Ma_Sp, Ma_Hd)
                    VALUES (?, ?, ?, {self.fn_tcvn}(?), ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        stt0, stt, it["stt_nv"], it["dien_giai"],
                        it["no_co"], it["tk"], it["tien_nt"], it["tien"],
                        it["ma_dt"] or None, it["ma_bp"] or None, it["ma_km"] or None,
                        it["ma_sp"] or None, it["ma_hd"] or None,
                    ],
                )
            elif kind == "transfer":
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{dtl}
                    (Stt0, Stt, Tk, Tk_Du, Ma_Sp, Ma_Kho, Ma_KhoN, Ma_Vt, Dvt,
                     He_So9, So_Luong9, Gia_Nt9, Gia9, Tien_Nt9, Tien9,
                     So_Luong, Gia_Nt, Gia, Tien_Nt, Tien, Gia_Tb_TT)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, {self.fn_tcvn}(?),
                            ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        stt0, stt, it["tk"] or None, it["tk_du"] or None, it["ma_sp"] or None,
                        it["ma_kho"], it["ma_kho_n"], it["ma_vt"], it["dvt"],
                        it["he_so9"], it["so_luong9"], it["gia_nt9"], it["gia9"], it["tien_nt9"], it["tien9"],
                        it["so_luong"], it["gia_nt"], it["gia"], it["tien_nt"], it["tien"],
                        it["gia_tb_tt"],
                    ],
                )
            elif spec["has_tax"]:
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{dtl}
                    (Stt0, Stt, Ma_Sp, Ma_Kho, Ma_Vt, Dvt,
                     He_So9, So_Luong9, Gia_Nt9, Gia9, Tien_Nt9, Tien9,
                     So_Luong, Gia_Nt, Gia, Tien_Nt, Tien, Tien_Nt3, Tien3,
                     Gia_Tb_TT, Tk, Tk_Du)
                    VALUES (?, ?, ?, ?, ?, {self.fn_tcvn}(?),
                            ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?, ?,
                            ?, ?, ?)
                    """,
                    [
                        stt0, stt, it["ma_sp"] or None, it["ma_kho"], it["ma_vt"], it["dvt"],
                        it["he_so9"], it["so_luong9"], it["gia_nt9"], it["gia9"], it["tien_nt9"], it["tien9"],
                        it["so_luong"], it["gia_nt"], it["gia"], it["tien_nt"], it["tien"],
                        it["tien_nt3"], it["tien3"], it["gia_tb_tt"],
                        it["tk"] or None, it["tk_du"] or None,
                    ],
                )
            else:
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.{dtl}
                    (Stt0, Stt, Tk, Tk_Du, Ma_Sp, Ma_Kho, Ma_Vt, Dvt,
                     He_So9, So_Luong9, Gia_Nt9, Gia9, Tien_Nt9, Tien9,
                     So_Luong, Gia_Nt, Gia, Tien_Nt, Tien, Gia_Tb_TT)
                    VALUES (?, ?, ?, ?, ?, ?, ?, {self.fn_tcvn}(?),
                            ?, ?, ?, ?, ?, ?,
                            ?, ?, ?, ?, ?, ?)
                    """,
                    [
                        stt0, stt, it["tk"] or None, it["tk_du"] or None,
                        it["ma_sp"] or None, it["ma_kho"], it["ma_vt"], it["dvt"],
                        it["he_so9"], it["so_luong9"], it["gia_nt9"], it["gia9"], it["tien_nt9"], it["tien9"],
                        it["so_luong"], it["gia_nt"], it["gia"], it["tien_nt"], it["tien"],
                        it["gia_tb_tt"],
                    ],
                )

    def save_voucher(
        self,
        module_key: str,
        req: ModuleVoucherSaveRequest,
        stt_override: Optional[str] = None,
    ) -> ModuleVoucherDetailResponse:
        spec = self._validate_module(module_key)
        if not req.ngay_ct or not req.ngay_ct.strip():
            raise ValueError("Ngày chứng từ là bắt buộc.")
        if not req.items:
            raise ValueError("Chứng từ phải có ít nhất 1 dòng chi tiết.")

        hdr = spec["header_table"]
        dtl = spec["detail_table"]
        kind = spec["detail_kind"]
        ma_dvcs = (req.ma_dvcs or "S1").strip() or "S1"
        ngay_ct = req.ngay_ct.strip()[:10]
        ma_ct = (req.ma_ct or spec["default_ma_ct"]).strip().upper()
        nh_ct = (req.nh_ct or spec["default_nh_ct"]).strip() or "1"
        mode = "S" if (stt_override and stt_override.strip()) else "M"

        facade = self._facade()
        # Closing date check (CHỐT 1)
        ngay_kt_ht = facade.voucher_repository.get_closing_date(ma_dvcs)
        if ngay_kt_ht and ngay_ct <= ngay_kt_ht:
            raise ValueError(
                f"Ngày chứng từ ({ngay_ct}) nằm trong kỳ đã khóa sổ (đến ngày {ngay_kt_ht})!"
            )

        ma_tte = (req.ma_tte or "VND").strip().upper() or "VND"
        ty_gia = 1.0 if ma_tte == "VND" else float(req.ty_gia or 1.0)
        if ty_gia <= 0:
            ty_gia = 1.0

        try:
            with facade.get_db_transaction(self.vp_db) as (_, cur):
                (
                    norm_items,
                    sum_goods_nt,
                    sum_goods_vnd,
                    sum_tax_nt,
                    sum_tax_vnd,
                    total_all_nt,
                    total_all_vnd,
                    dinh_khoan,
                ) = self._validate_and_normalize_items(cur, module_key, spec, req)

                stt = (
                    facade.voucher_repository.generate_stt(ma_dvcs, cur)
                    if mode == "M"
                    else stt_override.strip()
                )
                final_so_ct = self._check_and_reserve_number(
                    cur=cur,
                    module_key=module_key,
                    ma_dvcs=ma_dvcs,
                    mode=mode,
                    stt="" if mode == "M" else stt,
                    ma_ct=ma_ct,
                    ngay_ct=ngay_ct,
                    raw_so_ct=req.so_ct or "",
                    custom_so_ct=bool(req.custom_so_ct),
                )

                clean_ma_dt = (req.ma_dt or "").strip().upper()
                clean_ma_nx = (req.ma_nx or "").strip().upper()
                clean_tk = (req.tk or "").strip()
                clean_ma_hd = (req.ma_hd or "").strip().upper() or None
                clean_ma_bp = (req.ma_bp or "").strip().upper() or None
                clean_ma_km = (req.ma_km or "").strip().upper() or None
                clean_ma_xe = (req.ma_xe or "").strip().upper() or None
                posted = bool(req.posted if req.posted is not None else True)

                self._upsert_module_header(
                    cur,
                    module_key=module_key,
                    hdr=hdr,
                    mode=mode,
                    stt=stt,
                    ma_dvcs=ma_dvcs,
                    ma_ct=ma_ct,
                    nh_ct=nh_ct,
                    ngay_ct=ngay_ct,
                    final_so_ct=final_so_ct,
                    req=req,
                    clean_ma_dt=clean_ma_dt,
                    clean_ma_nx=clean_ma_nx,
                    clean_tk=clean_tk,
                    clean_ma_hd=clean_ma_hd,
                    clean_ma_bp=clean_ma_bp,
                    clean_ma_km=clean_ma_km,
                    clean_ma_xe=clean_ma_xe,
                    ma_tte=ma_tte,
                    ty_gia=ty_gia,
                    sum_goods_nt=sum_goods_nt,
                    sum_goods_vnd=sum_goods_vnd,
                    sum_tax_nt=sum_tax_nt,
                    sum_tax_vnd=sum_tax_vnd,
                    total_all_nt=total_all_nt,
                    total_all_vnd=total_all_vnd,
                    posted=posted,
                )

                self._replace_detail_rows(cur, dtl, kind, spec, ma_dvcs, stt, norm_items)

                # Delete old ledger rows on edit BEFORE reposting (anti-duplication rule)
                if mode == "S":
                    delete_voucher_ledgers(cur, self.vp_db, stt, include_inventory=(kind != "gl"))

                # Post SoCai & SoCaiVT in the same ACID transaction
                if kind == "gl":
                    posted_sum = post_gl_voucher(
                        cur,
                        self.vp_db,
                        self.fn_tcvn,
                        ma_dvcs=ma_dvcs,
                        stt=stt,
                        ma_ct=ma_ct,
                        nh_ct=nh_ct,
                        ngay_ct=ngay_ct,
                        so_ct=final_so_ct,
                        ma_dt0=clean_ma_dt,
                        ong_ba=req.ong_ba or "",
                        dien_giai0=req.dien_giai0 or "",
                        ma_tte=ma_tte,
                        ty_gia=ty_gia,
                        detail_rows=norm_items,
                    )
                    if abs(posted_sum - total_all_vnd) > 1.0:
                        raise RuntimeError(
                            f"Lỗi toàn vẹn sổ cái CtK ({stt}): SoCai={posted_sum} != Header={total_all_vnd}"
                        )
                else:
                    post_inventory_voucher(
                        cur,
                        self.vp_db,
                        self.fn_tcvn,
                        module_key=module_key,
                        ma_dvcs=ma_dvcs,
                        stt=stt,
                        ma_ct=ma_ct,
                        nh_ct=nh_ct,
                        ngay_ct=ngay_ct,
                        so_ct=final_so_ct,
                        ma_dt=clean_ma_dt,
                        ong_ba=req.ong_ba or "",
                        dien_giai0=req.dien_giai0 or "",
                        ma_nx=clean_ma_nx,
                        header_tk=clean_tk,
                        tk3=(req.tk3 or "1331").strip(),
                        tk_du3=(req.tk_du3 or clean_tk or "3311").strip(),
                        ma_tte=ma_tte,
                        ty_gia=ty_gia,
                        ma_hd=clean_ma_hd or "",
                        ma_bp=clean_ma_bp or "",
                        ma_xe=clean_ma_xe or "",
                        ma_km=clean_ma_km or "",
                        user_name=req.user_name or "ADMIN",
                        posted=posted,
                        dinh_khoan=dinh_khoan,
                        detail_rows=norm_items,
                        total_tax_nt=sum_tax_nt,
                        total_tax_vnd=sum_tax_vnd,
                    )

                # Integrity Assertion before COMMIT
                if kind == "gl":
                    cur.execute(
                        f"SELECT COUNT(1), ISNULL(SUM(CASE WHEN No_Co='N' THEN Tien_Nt ELSE 0 END), 0), "
                        f"ISNULL(SUM(CASE WHEN No_Co='C' THEN Tien_Nt ELSE 0 END), 0) "
                        f"FROM {self.vp_db}.dbo.{dtl} WHERE Stt = ?",
                        [stt],
                    )
                    chk = cur.fetchone()
                    if not chk or int(chk[0] or 0) != len(norm_items):
                        raise RuntimeError(f"Integrity mismatch ({dtl} count) for {stt}")
                    if abs(float(chk[1] or 0) - float(chk[2] or 0)) > 0.01:
                        raise RuntimeError(f"Integrity mismatch (Debit != Credit) for {stt}")
                else:
                    cur.execute(
                        f"SELECT COUNT(1), ISNULL(SUM(ISNULL(Tien_Nt, 0)), 0) FROM {self.vp_db}.dbo.{dtl} WHERE Stt = ?",
                        [stt],
                    )
                    chk = cur.fetchone()
                    if not chk or int(chk[0] or 0) != len(norm_items):
                        raise RuntimeError(f"Integrity mismatch ({dtl} count) for {stt}")
                    if abs(float(chk[1] or 0) - sum_goods_nt) > 1.0:
                        raise RuntimeError(
                            f"Integrity mismatch ({dtl} SUM={chk[1]} != {sum_goods_nt}) for {stt}"
                        )

                # Save last voucher number in VTSYS
                try:
                    cur.execute(
                        f"SET NOCOUNT ON; EXEC {self.sys_db}.dbo.ST_Save_Number @p_Ma_DvCs=?, @p_Ma_Ct=?, @p_So_Ct=?",
                        [ma_dvcs, ma_ct, final_so_ct],
                    )
                except Exception as exc:
                    logger.warning(f"ST_Save_Number warning ({ma_ct}): {exc}")

            detail = self.get_voucher(module_key, stt)
            if not detail:
                raise RuntimeError(f"Không đọc lại được chứng từ vừa lưu ({stt}).")
            return detail
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise

    def delete_voucher(self, module_key: str, stt: str, user_name: str = "ADMIN") -> dict:
        spec = self._validate_module(module_key)
        clean_stt = (stt or "").strip()
        if not clean_stt:
            raise ValueError("Thiếu Stt chứng từ cần xóa.")

        hdr = spec["header_table"]
        dtl = spec["detail_table"]
        kind = spec["detail_kind"]
        facade = self._facade()

        try:
            with facade.get_db_transaction(self.vp_db) as (_, cur):
                cur.execute(
                    f"SELECT Ngay_Ct, RTRIM(ISNULL(Ma_DvCs, 'S1')) FROM {self.vp_db}.dbo.{hdr} WITH (NOLOCK) WHERE Stt = ?",
                    [clean_stt],
                )
                row = cur.fetchone()
                if not row:
                    raise ValueError(f"Không tìm thấy chứng từ '{clean_stt}'.")

                ngay_ct = row[0].strftime("%Y-%m-%d") if row[0] else ""
                ma_dvcs = (row[1] or "S1").strip()
                ngay_kt_ht = facade.voucher_repository.get_closing_date(ma_dvcs)
                if ngay_kt_ht and ngay_ct and ngay_ct <= ngay_kt_ht:
                    raise ValueError(
                        f"Không thể xóa chứng từ trong kỳ đã khóa sổ (đến ngày {ngay_kt_ht})!"
                    )

                sp_name = f"{hdr}_Delete"
                try:
                    cur.execute(
                        f"SET NOCOUNT ON; EXEC {self.vp_db}.dbo.{sp_name} @p_Stt=?, @p_UserName=?",
                        [clean_stt, user_name or "ADMIN"],
                    )
                except Exception as sp_exc:
                    reraise_if_sql_unavailable(sp_exc)
                    logger.warning(f"{sp_name} warning, executing cascaded SQL delete: {sp_exc}")
                    delete_voucher_ledgers(cur, self.vp_db, clean_stt, include_inventory=(kind != "gl"))
                    cur.execute(f"DELETE FROM {self.vp_db}.dbo.{dtl} WHERE Stt = ?", [clean_stt])
                    cur.execute(f"DELETE FROM {self.vp_db}.dbo.{hdr} WHERE Stt = ?", [clean_stt])

                return {"stt": clean_stt}
        except Exception as exc:
            reraise_if_sql_unavailable(exc)
            raise
