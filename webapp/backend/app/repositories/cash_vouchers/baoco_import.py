"""Mixin xem trước và import hàng loạt Báo có ngân hàng từ Excel (C3)."""

from __future__ import annotations

import logging
from typing import Any, Dict, Iterable, List, Tuple

from app.repositories.cash_vouchers.queries import _NH_CT_BY_MA_CT
from app.repositories.voucher.helpers import increment_voucher_number
from app.schemas.cash_voucher import (
    BaoCoImportCommitRequest,
    BaoCoImportCommitResponse,
    BaoCoImportPreviewResponse,
    BaoCoImportRowPreview,
    CashVoucherCreateRequest,
    CashVoucherDetailSchema,
    CashVoucherSaveResponse,
)
from app.utils.excel_parser import (
    clean_cell_text as _clean_cell_text,
    parse_amount as _parse_amount,
    parse_excel_date as _parse_excel_date,
    parse_tabular_upload,
)
from app.utils.money import round_vnd

logger = logging.getLogger("app.repositories.cash_voucher")


class BaoCoImportMixin:
    def _lookup_dmdt_map(self, cur: Any, codes: Iterable[str]) -> Dict[str, Tuple[str, str]]:
        customer_map: Dict[str, Tuple[str, str]] = {}
        clean_codes = sorted({c.strip().upper() for c in codes if c and c.strip()})
        for i in range(0, len(clean_codes), 200):
            chunk = clean_codes[i:i + 200]
            placeholders = ",".join(["?"] * len(chunk))
            cur.execute(
                f"SELECT RTRIM(Ma_Dt), {self.fn_uni}(Ten_Dt), {self.fn_uni}(Dia_Chi) "
                f"FROM {self.sys_db}.dbo.DmDt WITH (NOLOCK) WHERE Ma_Dt IN ({placeholders})",
                chunk,
            )
            for r in cur.fetchall():
                customer_map[(r[0] or "").strip().upper()] = (
                    (r[1] or "").strip(),
                    (r[2] or "").strip(),
                )
        return customer_map

    def preview_baoco_upload(self, filename: str, content: bytes) -> BaoCoImportPreviewResponse:
        raw_rows = parse_tabular_upload(filename, content)
        if not raw_rows:
            raise ValueError("File không có dữ liệu.")

        start_idx = 0
        if raw_rows:
            first = raw_rows[0]
            if len(first) >= 5 and _parse_amount(first[3]) is None and not _parse_excel_date(first[4]):
                start_idx = 1

        parsed_rows: List[BaoCoImportRowPreview] = []
        ma_dt_set = set()

        for offset_i, row in enumerate(raw_rows[start_idx:], start=start_idx + 1):
            padded = list(row) + [""] * max(0, 6 - len(row))
            ten_tk = _clean_cell_text(padded[0])
            so_tk = _clean_cell_text(padded[1])
            noi_dung = _clean_cell_text(padded[2])
            so_tien = _parse_amount(padded[3])
            ngay_ct = _parse_excel_date(padded[4])
            ma_dt = _clean_cell_text(padded[5]).upper()

            if not any([ten_tk, so_tk, noi_dung, so_tien, ngay_ct, ma_dt]):
                continue

            errors: List[str] = []
            if not ngay_ct:
                errors.append("Ngày không hợp lệ")
            if so_tien is None or so_tien <= 0:
                errors.append("Số tiền phải > 0")
            if ma_dt:
                ma_dt_set.add(ma_dt)

            parsed_rows.append(
                BaoCoImportRowPreview(
                    row_index=offset_i,
                    ten_tk=ten_tk,
                    so_tk=so_tk,
                    noi_dung=noi_dung,
                    so_tien=float(so_tien or 0.0),
                    ngay_ct=ngay_ct,
                    ma_dt=ma_dt,
                    valid=len(errors) == 0,
                    error="; ".join(errors) if errors else None,
                )
            )

        if not parsed_rows:
            raise ValueError("Không tìm thấy dòng chứng từ nào trong file (cần 6 cột: Tên TK, Số TK, Nội dung, Số tiền, Ngày, Mã KH).")

        customer_map: Dict[str, Tuple[str, str]] = {}
        if ma_dt_set:
            try:
                with self._facade().get_db_cursor(self.sys_db) as cur:
                    customer_map = self._lookup_dmdt_map(cur, ma_dt_set)
            except Exception as e:
                logger.warning(f"Customer lookup warning in preview_baoco_upload: {e}")

        for item in parsed_rows:
            if item.ma_dt:
                info = customer_map.get(item.ma_dt)
                if info:
                    item.ten_dt, item.dia_chi = info
                elif customer_map:
                    item.valid = False
                    item.error = "; ".join(filter(None, [item.error, f"Không thấy mã KH '{item.ma_dt}' trong DmDt"]))

        valid_cnt = sum(1 for r in parsed_rows if r.valid)
        return BaoCoImportPreviewResponse(
            total_rows=len(parsed_rows),
            valid_rows=valid_cnt,
            invalid_rows=len(parsed_rows) - valid_cnt,
            rows=parsed_rows,
        )

    def commit_baoco_import(self, req: BaoCoImportCommitRequest) -> BaoCoImportCommitResponse:
        if not req.rows:
            raise ValueError("Danh sách dòng import đang trống!")

        clean_ma_ct = (req.ma_ct or "C3").strip().upper()
        nh_ct = _NH_CT_BY_MA_CT.get(clean_ma_ct, "1")
        default_tk_no = (req.tk_no or "11212").strip() or "11212"
        default_tk_co = (req.tk_co or "1311").strip() or "1311"
        user_name = (req.user_name or "KTTH").strip() or "KTTH"

        facade = self._facade()
        sorted_rows = sorted(req.rows, key=lambda r: r.ngay_ct)
        ngay_kt_ht = facade.voucher_repository.get_closing_date(req.ma_dvcs or "S1")
        for idx, r in enumerate(sorted_rows):
            if not r.ngay_ct:
                raise ValueError(f"Dòng {idx + 1}: Thiếu ngày chứng từ!")
            if ngay_kt_ht and r.ngay_ct <= ngay_kt_ht:
                raise ValueError(f"Dòng {idx + 1}: Ngày ({r.ngay_ct}) nằm trong kỳ đã khóa sổ ({ngay_kt_ht})!")
            if float(r.so_tien or 0.0) <= 0:
                raise ValueError(f"Dòng {idx + 1}: Số tiền phải lớn hơn 0!")

        created: List[CashVoucherSaveResponse] = []

        with facade.get_db_transaction(self.vp_db) as (_, cur):
            ma_dvcs = (req.ma_dvcs or "").strip()
            if not ma_dvcs:
                cur.execute(f"SELECT TOP 1 Ma_DvCs FROM {self.sys_db}.dbo.DmDvCs WITH (NOLOCK)")
                dv_row = cur.fetchone()
                ma_dvcs = dv_row[0].strip() if dv_row and dv_row[0] else "S1"

            customer_map = self._lookup_dmdt_map(
                cur, [(r.ma_dt or "").strip().upper() for r in sorted_rows]
            )
            month_counters: Dict[str, str] = {}

            for r in sorted_rows:
                month_key = r.ngay_ct[:7]
                if month_key not in month_counters:
                    _, final_so_ct = self._check_duplicate_number(
                        ma_dvcs=ma_dvcs,
                        moi_sua="M",
                        stt="",
                        ma_ct=clean_ma_ct,
                        ngay_ct=r.ngay_ct,
                        so_ct="",
                        cur=cur,
                        prefer_month_max=True,
                    )
                else:
                    candidate = increment_voucher_number(month_counters[month_key])
                    _, final_so_ct = self._check_duplicate_number(
                        ma_dvcs=ma_dvcs,
                        moi_sua="M",
                        stt="",
                        ma_ct=clean_ma_ct,
                        ngay_ct=r.ngay_ct,
                        so_ct=candidate,
                        cur=cur,
                        prefer_month_max=False,
                    )
                month_counters[month_key] = final_so_ct

                ma_dt = (r.ma_dt or "").strip().upper()
                ten_dt, dia_chi = customer_map.get(ma_dt, ("", ""))

                voucher_req = CashVoucherCreateRequest(
                    ma_dvcs=ma_dvcs,
                    ma_ct=clean_ma_ct,
                    kieu_ct=" ",
                    nh_ct=nh_ct,
                    ngay_ct=r.ngay_ct,
                    so_ct=final_so_ct,
                    ma_tte="VND",
                    ty_gia=1.0,
                    ma_dt0=ma_dt,
                    ong_ba=ten_dt,
                    dia_chi=dia_chi,
                    dien_giai0=r.noi_dung or "",
                    user_name=user_name,
                    confirmed=True,
                    posted=True,
                    items=[
                        CashVoucherDetailSchema(
                            tk_no=(r.tk_no or default_tk_no).strip(),
                            tk_co=(r.tk_co or default_tk_co).strip(),
                            tien_nt=float(r.so_tien),
                            tien=float(round_vnd(r.so_tien)),
                            ma_dt=ma_dt,
                            dien_giai=r.noi_dung or "",
                            loai_vat="1",
                            dieu_chinh="K",
                            stt_nv=1,
                        )
                    ],
                )
                totals = self._normalize_and_total(voucher_req)
                stt = facade.voucher_repository.generate_stt(ma_dvcs, cur)
                self._insert_voucher_in_tx(cur, "M", stt, final_so_ct, voucher_req, totals, user_name)
                created.append(
                    CashVoucherSaveResponse(
                        stt=stt,
                        so_ct=final_so_ct,
                        message="Imported",
                    )
                )

        return BaoCoImportCommitResponse(
            created_count=len(created),
            created_vouchers=created,
            message=f"Đã import thành công {len(created)} chứng từ trong cùng 1 transaction.",
        )
