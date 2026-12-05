"""Mixin kiểm tra danh mục & chuẩn hóa số liệu chi tiết chứng từ VP_2014."""

from __future__ import annotations

from typing import Any, Dict, List, Tuple

from app.repositories.ledger_posting import pair_gl_journal_entries
from app.schemas.module_voucher import ModuleVoucherSaveRequest
from app.utils.money import round_amount, round_vnd


class ModuleVoucherValidationMixin:
    def _validate_and_normalize_items(
        self,
        cur: Any,
        module_key: str,
        spec: Dict[str, Any],
        req: ModuleVoucherSaveRequest,
    ) -> Tuple[List[Dict[str, Any]], float, float, float, float, float, float, str]:
        """Validate catalogs (DmDt, DmNx, DmVt, DmKho, DmTk) & normalize *9 quantities/amounts."""
        kind = spec["detail_kind"]
        ma_tte = (req.ma_tte or "VND").strip().upper() or "VND"
        is_vnd = ma_tte == "VND"
        ty_gia = float(req.ty_gia or 1.0)
        if ty_gia <= 0:
            ty_gia = 1.0
        if is_vnd:
            ty_gia = 1.0

        # Validate Ma_Dt
        clean_ma_dt = (req.ma_dt or "").strip().upper()
        if module_key != "gl-voucher" and not clean_ma_dt:
            raise ValueError("Mã đối tượng (Ma_Dt) là bắt buộc.")
        if clean_ma_dt:
            cur.execute(
                f"SELECT TOP 1 1 FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE RTRIM(Ma_Dt) = ?",
                [clean_ma_dt],
            )
            if cur.fetchone() is None:
                raise ValueError(f"Mã đối tượng '{clean_ma_dt}' không tồn tại trong danh mục DmDt!")

        # Validate Ma_Nx & read Dinh_Khoan
        clean_ma_nx = (req.ma_nx or "").strip().upper()
        dinh_khoan = "C"
        if spec["has_ma_nx"]:
            if not clean_ma_nx:
                raise ValueError("Mã nhập xuất (Ma_Nx) là bắt buộc.")
            cur.execute(
                f"SELECT TOP 1 RTRIM(ISNULL(Dinh_Khoan, 'C')) FROM {self.sys_db}.dbo.DmNx WITH (NOLOCK) WHERE RTRIM(Ma_Nx) = ?",
                [clean_ma_nx],
            )
            nx_row = cur.fetchone()
            if nx_row is None:
                raise ValueError(f"Mã nhập xuất '{clean_ma_nx}' không tồn tại trong danh mục DmNx!")
            dinh_khoan = (nx_row[0] or "C").strip().upper()

        # Collect catalog codes for batch existence validation
        vt_codes = sorted({(it.ma_vt or "").strip().upper() for it in req.items if (it.ma_vt or "").strip()})
        kho_codes = sorted(
            {
                c
                for it in req.items
                for c in ((it.ma_kho or "").strip().upper(), (it.ma_kho_n or "").strip().upper())
                if c
            }
        )
        tk_codes = sorted(
            {
                t
                for t in (
                    (req.tk or "").strip(),
                    (req.tk3 or "").strip(),
                    (req.tk_du3 or "").strip(),
                    *[((it.tk or "").strip()) for it in req.items],
                    *[((it.tk_du or "").strip()) for it in req.items],
                )
                if t
            }
        )

        if kind != "gl":
            if not vt_codes:
                raise ValueError("Chứng từ vật tư phải có ít nhất 1 mã vật tư hợp lệ.")
            ph = ",".join(["?"] * len(vt_codes))
            cur.execute(
                f"SELECT UPPER(RTRIM(Ma_Vt)) FROM {self.sys_db}.dbo.DmVt WITH (NOLOCK) WHERE Ma_Vt IN ({ph})",
                vt_codes,
            )
            found_vt = {r[0] for r in cur.fetchall() if r and r[0]}
            missing_vt = [c for c in vt_codes if c not in found_vt]
            if missing_vt:
                raise ValueError(f"Mã vật tư không tồn tại trong DmVt: {', '.join(missing_vt)}")

        if kho_codes:
            ph = ",".join(["?"] * len(kho_codes))
            cur.execute(
                f"SELECT UPPER(RTRIM(Ma_Kho)) FROM {self.sys_db}.dbo.DmKho WITH (NOLOCK) WHERE Ma_Kho IN ({ph})",
                kho_codes,
            )
            found_kho = {r[0] for r in cur.fetchall() if r and r[0]}
            missing_kho = [c for c in kho_codes if c not in found_kho]
            if missing_kho:
                raise ValueError(f"Mã kho không tồn tại trong DmKho: {', '.join(missing_kho)}")

        if tk_codes:
            ph = ",".join(["?"] * len(tk_codes))
            cur.execute(
                f"SELECT RTRIM(Tk) FROM {self.sys_db}.dbo.DmTk WITH (NOLOCK) WHERE Tk IN ({ph})",
                tk_codes,
            )
            found_tk = {r[0] for r in cur.fetchall() if r and r[0]}
            missing_tk = [c for c in tk_codes if c not in found_tk]
            if missing_tk:
                raise ValueError(f"Số tài khoản không tồn tại trong DmTk: {', '.join(missing_tk)}")

        # Normalize rows
        normalized: List[Dict[str, Any]] = []
        sum_goods_nt = 0.0
        sum_goods_vnd = 0.0
        sum_tax_nt = 0.0
        sum_tax_vnd = 0.0
        tax_rate = float(req.thue_gtgt or 0.0)

        for idx, it in enumerate(req.items, start=1):
            if kind == "gl":
                tk_val = (it.tk or "").strip()
                if not tk_val:
                    raise ValueError(f"Dòng {idx}: Thiếu số tài khoản (Tk).")
                no_co = (it.no_co or "N").strip().upper()[:1]
                if no_co not in ("N", "C"):
                    raise ValueError(f"Dòng {idx}: Ps Nợ/Có phải là 'N' hoặc 'C'.")
                tien_nt = float(it.tien_nt or 0.0)
                if tien_nt <= 0:
                    raise ValueError(f"Dòng {idx}: Số tiền phải lớn hơn 0.")
                tien_nt = float(round_vnd(tien_nt)) if is_vnd else round_amount(tien_nt, 2)
                tien_vnd = float(round_vnd(tien_nt * ty_gia))
                row_dt = (it.ma_dt or "").strip().upper()
                normalized.append(
                    {
                        "stt_nv": int(it.stt_nv or 1),
                        "no_co": no_co,
                        "tk": tk_val,
                        "tien_nt": tien_nt,
                        "tien": tien_vnd,
                        "dien_giai": (it.dien_giai or req.dien_giai0 or "").strip(),
                        "ma_dt": row_dt or clean_ma_dt,
                        "ma_bp": (it.ma_bp or "").strip().upper(),
                        "ma_km": (it.ma_km or "").strip().upper(),
                        "ma_sp": (it.ma_sp or "").strip().upper(),
                        "ma_hd": (it.ma_hd or "").strip().upper(),
                    }
                )
                if no_co == "N":
                    sum_goods_nt += tien_nt
                    sum_goods_vnd += tien_vnd
            else:
                ma_vt = (it.ma_vt or "").strip().upper()
                ma_kho = (it.ma_kho or "").strip().upper()
                ma_kho_n = (it.ma_kho_n or "").strip().upper()
                if not ma_vt:
                    raise ValueError(f"Dòng {idx}: Thiếu mã vật tư.")
                if not ma_kho:
                    raise ValueError(f"Dòng {idx}: Thiếu mã kho.")
                if kind == "transfer":
                    if not ma_kho_n:
                        raise ValueError(f"Dòng {idx}: Thiếu mã kho nhận (Kho đến).")
                    if ma_kho_n == ma_kho:
                        raise ValueError(f"Dòng {idx}: Kho nhận ({ma_kho_n}) phải khác Kho xuất ({ma_kho}).")

                he_so9 = float(it.he_so9 or 1.0)
                if he_so9 <= 0:
                    he_so9 = 1.0
                so_luong9 = float(it.so_luong9 if it.so_luong9 else it.so_luong or 0.0)
                if so_luong9 <= 0:
                    raise ValueError(f"Dòng {idx}: Số lượng phải lớn hơn 0.")
                so_luong = round_amount(so_luong9 * he_so9, 4)

                gia_nt9 = float(it.gia_nt9 if it.gia_nt9 else it.gia_nt or 0.0)
                raw_tien_nt9 = float(it.tien_nt9 if it.tien_nt9 else it.tien_nt or 0.0)
                if raw_tien_nt9 == 0.0 and gia_nt9 > 0.0:
                    raw_tien_nt9 = so_luong9 * gia_nt9
                elif gia_nt9 == 0.0 and raw_tien_nt9 > 0.0 and so_luong9 > 0.0:
                    gia_nt9 = raw_tien_nt9 / so_luong9

                tien_nt9 = float(round_vnd(raw_tien_nt9)) if is_vnd else round_amount(raw_tien_nt9, 2)
                gia_nt9 = round_amount(gia_nt9, 4)
                gia9 = round_amount(gia_nt9 * ty_gia, 4)
                tien9 = float(round_vnd(tien_nt9 * ty_gia))

                tien_nt = tien_nt9
                tien_vnd = tien9
                gia_nt = round_amount(tien_nt / so_luong, 4) if so_luong > 0 else 0.0
                gia_vnd = round_amount(tien_vnd / so_luong, 4) if so_luong > 0 else 0.0

                tien_nt3 = 0.0
                tien3 = 0.0
                if spec["has_tax"]:
                    if it.tien_nt3 and float(it.tien_nt3) > 0:
                        tien_nt3 = float(round_vnd(it.tien_nt3)) if is_vnd else round_amount(float(it.tien_nt3), 2)
                    elif tax_rate > 0:
                        raw_t3 = tien_nt * tax_rate / 100.0
                        tien_nt3 = float(round_vnd(raw_t3)) if is_vnd else round_amount(raw_t3, 2)
                    tien3 = float(round_vnd(tien_nt3 * ty_gia))

                normalized.append(
                    {
                        "ma_kho": ma_kho,
                        "ma_kho_n": ma_kho_n,
                        "ma_vt": ma_vt,
                        "dvt": (it.dvt or "").strip(),
                        "he_so9": he_so9,
                        "so_luong9": so_luong9,
                        "gia_nt9": gia_nt9,
                        "gia9": gia9,
                        "tien_nt9": tien_nt9,
                        "tien9": tien9,
                        "so_luong": so_luong,
                        "gia_nt": gia_nt,
                        "gia": gia_vnd,
                        "tien_nt": tien_nt,
                        "tien": tien_vnd,
                        "tien_nt3": tien_nt3,
                        "tien3": tien3,
                        "gia_tb_tt": (it.gia_tb_tt or " ").strip()[:1] or " ",
                        "tk": (it.tk or req.tk or "").strip(),
                        "tk_du": (it.tk_du or "").strip(),
                        "ma_sp": (it.ma_sp or "").strip().upper(),
                        "ma_hd": (it.ma_hd or "").strip().upper(),
                        "ma_bp": (it.ma_bp or "").strip().upper(),
                        "ma_km": (it.ma_km or "").strip().upper(),
                        "dien_giai": (it.dien_giai or "").strip(),
                    }
                )
                sum_goods_nt += tien_nt
                sum_goods_vnd += tien_vnd
                sum_tax_nt += tien_nt3
                sum_tax_vnd += tien3

        if kind == "gl":
            # Validate balanced Nợ == Có per Stt_NV before touching DB tables
            pair_gl_journal_entries(normalized)

        sum_goods_nt = float(round_vnd(sum_goods_nt)) if is_vnd else round_amount(sum_goods_nt, 2)
        sum_goods_vnd = float(round_vnd(sum_goods_vnd))
        sum_tax_nt = float(round_vnd(sum_tax_nt)) if is_vnd else round_amount(sum_tax_nt, 2)
        sum_tax_vnd = float(round_vnd(sum_tax_vnd))
        total_all_nt = float(round_vnd(sum_goods_nt + sum_tax_nt)) if is_vnd else round_amount(sum_goods_nt + sum_tax_nt, 2)
        total_all_vnd = float(round_vnd(sum_goods_vnd + sum_tax_vnd))
        return (
            normalized,
            sum_goods_nt,
            sum_goods_vnd,
            sum_tax_nt,
            sum_tax_vnd,
            total_all_nt,
            total_all_vnd,
            dinh_khoan,
        )
