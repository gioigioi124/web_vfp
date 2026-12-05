"""Mixin xem trước & ghi dữ liệu nhập/cập nhật/xóa bảng giá từ Excel."""

from __future__ import annotations

import logging
from typing import Dict, List, Optional, Tuple

from app.schemas.price_list import (
    PriceListDeleteItemsCommitRequest,
    PriceListDeleteItemsPreviewResponse,
    PriceListImportNewCommitRequest,
    PriceListImportNewGroupPreview,
    PriceListImportNewItemPreview,
    PriceListImportNewPreviewResponse,
    PriceListImportUpdateCommitRequest,
    PriceListImportUpdatePreviewResponse,
    PriceListUpdateItemPreview,
)
from app.utils.excel_parser import (
    clean_upper_code,
    parse_amount,
    parse_excel_date,
    parse_tabular_upload,
)

logger = logging.getLogger("app.repositories.price_list")

_PREVIEW_IMPORT_NEW_CAP = 500
_PREVIEW_IMPORT_UPDATE_CAP = 1000


class PriceListImportMixin:
    def preview_import_new(self, filename: str, content: bytes) -> PriceListImportNewPreviewResponse:
        raw_rows = parse_tabular_upload(filename, content)
        if not raw_rows:
            raise ValueError("File Excel không có dữ liệu.")

        start_idx = 0
        if raw_rows:
            first = raw_rows[0]
            if len(first) >= 6 and not parse_excel_date(first[0]) and parse_amount(first[5]) is None:
                start_idx = 1

        data_rows = raw_rows[start_idx:]
        total_rows = len(data_rows)
        skipped_rows = 0
        valid_records: List[Tuple[str, str, str, str, str, float, float]] = []

        for row in data_rows:
            if not any(str(c or "").strip() for c in row):
                total_rows -= 1
                continue
            if len(row) < 6:
                skipped_rows += 1
                continue
            padded = list(row) + [""] * max(0, 7 - len(row))
            ngay_ct = parse_excel_date(padded[0])
            so_ct = clean_upper_code(padded[1])
            ma_dt = clean_upper_code(padded[2])
            ma_vm = clean_upper_code(padded[3])
            ma_vt = clean_upper_code(padded[4])
            gia = parse_amount(padded[5])
            ck = parse_amount(padded[6])
            ck_val = float(ck) if ck is not None else 0.0

            if not ngay_ct or not so_ct or (not ma_dt and not ma_vm) or not ma_vt or gia is None:
                skipped_rows += 1
                continue

            if ma_dt and ma_vm:
                ma_vm = ""

            valid_records.append((ngay_ct, so_ct, ma_dt, ma_vm, ma_vt, float(gia), ck_val))

        if not valid_records:
            raise ValueError(
                "Không tìm thấy dòng hợp lệ nào (cần 7 cột: Ngày, Số CT, Khách hàng, Khu vực, Mã hàng, Giá, CK)."
            )

        deduped: Dict[Tuple[str, str, str, str, str], Tuple[float, float]] = {}
        for ngay_ct, so_ct, ma_dt, ma_vm, ma_vt, gia, ck_val in valid_records:
            deduped[(ngay_ct, so_ct, ma_dt, ma_vm, ma_vt)] = (gia, ck_val)
        duplicate_rows = len(valid_records) - len(deduped)

        vt_meta = self._lookup_vt_meta([k[4] for k in deduped.keys()])
        dt_names = self._lookup_dt_names([k[2] for k in deduped.keys() if k[2]])

        grouped: Dict[Tuple[str, str, str, str], List[PriceListImportNewItemPreview]] = {}
        for (ngay_ct, so_ct, ma_dt, ma_vm, ma_vt), (gia, ck_val) in deduped.items():
            ten_vt, dvt = vt_meta.get(ma_vt, ("", ""))
            grouped.setdefault((ngay_ct, so_ct, ma_dt, ma_vm), []).append(
                PriceListImportNewItemPreview(
                    ma_vt=ma_vt,
                    ten_vt=ten_vt,
                    dvt=dvt,
                    gia=gia,
                    ck=ck_val,
                )
            )

        groups = [
            PriceListImportNewGroupPreview(
                ngay_ct=ngay_ct,
                so_ct=so_ct,
                ma_dt=ma_dt,
                ten_dt=dt_names.get(ma_dt, "") if ma_dt else "",
                ma_vm=ma_vm,
                items=items,
            )
            for (ngay_ct, so_ct, ma_dt, ma_vm), items in grouped.items()
        ]
        preview_token = self._preview_store.put(groups)
        truncated_preview = len(groups) > _PREVIEW_IMPORT_NEW_CAP
        return PriceListImportNewPreviewResponse(
            total_rows=total_rows,
            skipped_rows=skipped_rows,
            duplicate_rows=duplicate_rows,
            groups_count=len(groups),
            details_count=len(deduped),
            preview_token=preview_token,
            truncated_preview=truncated_preview,
            groups=groups[:_PREVIEW_IMPORT_NEW_CAP],
        )

    def commit_import_new(self, req: PriceListImportNewCommitRequest) -> dict:
        groups = req.groups
        if req.preview_token:
            cached = self._preview_store.pop(req.preview_token)
            if cached is None and not groups:
                raise ValueError("Phiên xem trước Excel đã hết hạn, vui lòng chọn lại file.")
            if cached is not None:
                groups = cached

        if not groups:
            raise ValueError("Danh sách bảng giá cần import đang trống.")

        user_name = (req.user_name or "ADMIN").strip() or "ADMIN"
        headers_created = 0
        details_created = 0
        facade = self._facade()

        with facade.get_db_transaction(self.vp_db) as (_, cur):
            ma_dvcs = self._get_ma_dvcs(cur)
            detail_rows: List[Tuple[str, str, float, float]] = []

            for grp in groups:
                if not grp.items:
                    continue
                clean_dt = (grp.ma_dt or "").strip().upper()
                clean_vm = "" if clean_dt else (grp.ma_vm or "").strip().upper()
                if not grp.ngay_ct or not grp.so_ct or (not clean_dt and not clean_vm):
                    raise ValueError(f"Đợt bảng giá '{grp.so_ct}' thiếu thông tin bắt buộc.")

                stt = facade.voucher_repository.generate_stt(ma_dvcs, cur)
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.BG
                    (Stt, Ma_DvCs, Ngay_Ct, So_Ct, Ma_Dt, Ma_Vm, Ma_Tte, Ty_Gia, Ngay_Ct1, Ngay_Ct2, UserName, Confirmed, Closed)
                    VALUES (?, ?, ?, ?, ?, ?, 'VND', 1, ?, NULL, ?, 1, '0')
                    """,
                    [stt, ma_dvcs, grp.ngay_ct, grp.so_ct.strip().upper(), clean_dt, clean_vm, grp.ngay_ct, user_name],
                )
                headers_created += 1
                for it in grp.items:
                    detail_rows.append((stt, it.ma_vt.strip().upper(), float(it.gia), float(it.ck or 0.0)))
                    details_created += 1

            self._insert_bg0_rows(cur, ma_dvcs, detail_rows)

        facade.price_repository.clear_cache()
        return {
            "headers_created": headers_created,
            "details_created": details_created,
            "message": f"Import thành công {headers_created} bảng giá ({details_created} dòng chi tiết).",
        }

    def preview_import_update(
        self,
        filename: str,
        content: bytes,
        stt_list: Optional[List[str]] = None,
    ) -> PriceListImportUpdatePreviewResponse:
        raw_rows = parse_tabular_upload(filename, content)
        if not raw_rows:
            raise ValueError("File Excel không có dữ liệu.")

        max_cols = max(len(r) for r in raw_rows)
        if max_cols >= 7:
            idx_vt, idx_gia, idx_ck = 4, 5, 6
        elif max_cols >= 3:
            idx_vt, idx_gia, idx_ck = 0, 1, 2
        else:
            raise ValueError("File Excel cập nhật cần ít nhất 3 cột (Mã hàng, Giá, CK) hoặc 7 cột chuẩn.")

        start_idx = 0
        if raw_rows:
            first = raw_rows[0]
            if len(first) > idx_gia and parse_amount(first[idx_gia]) is None:
                start_idx = 1

        data_rows = raw_rows[start_idx:]
        total_rows = len(data_rows)
        skipped_rows = 0
        valid_pairs: List[Tuple[str, float, float]] = []

        for row in data_rows:
            if not any(str(c or "").strip() for c in row):
                total_rows -= 1
                continue
            if len(row) <= idx_gia:
                skipped_rows += 1
                continue
            ma_vt = clean_upper_code(row[idx_vt])
            gia = parse_amount(row[idx_gia])
            ck = parse_amount(row[idx_ck]) if len(row) > idx_ck else 0.0
            ck_val = float(ck) if ck is not None else 0.0
            if not ma_vt or gia is None:
                skipped_rows += 1
                continue
            valid_pairs.append((ma_vt, float(gia), ck_val))

        if not valid_pairs:
            raise ValueError("Không tìm thấy dòng hợp lệ (Mã hàng + Giá) trong file Excel.")

        deduped: Dict[str, Tuple[float, float]] = {}
        for ma_vt, gia, ck_val in valid_pairs:
            deduped[ma_vt] = (gia, ck_val)
        duplicate_rows = len(valid_pairs) - len(deduped)

        vt_meta = self._lookup_vt_meta(list(deduped.keys()))
        items = [
            PriceListUpdateItemPreview(
                ma_vt=ma_vt,
                ten_vt=vt_meta.get(ma_vt, ("", ""))[0],
                dvt=vt_meta.get(ma_vt, ("", ""))[1],
                gia=gia,
                ck=ck_val,
            )
            for ma_vt, (gia, ck_val) in deduped.items()
        ]

        existing_est = 0
        new_est = 0
        clean_stts = [s.strip() for s in (stt_list or []) if s and s.strip()]
        if clean_stts:
            try:
                with self._facade().get_db_cursor(self.vp_db) as cur:
                    for stt in clean_stts:
                        cur.execute(f"SELECT RTRIM(Ma_Vt) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) WHERE Stt = ?", [stt])
                        existing_set = {(r[0] or "").strip().upper() for r in cur.fetchall() if r[0]}
                        for ma_vt in deduped.keys():
                            if ma_vt in existing_set:
                                existing_est += 1
                            else:
                                new_est += 1
            except Exception as e:
                logger.warning(f"Estimate update counts warning: {e}")

        preview_token = self._preview_store.put(items)
        truncated_preview = len(items) > _PREVIEW_IMPORT_UPDATE_CAP
        return PriceListImportUpdatePreviewResponse(
            total_rows=total_rows,
            skipped_rows=skipped_rows,
            duplicate_rows=duplicate_rows,
            unique_items=len(items),
            existing_updates_estimate=existing_est,
            new_inserts_estimate=new_est,
            preview_token=preview_token,
            truncated_preview=truncated_preview,
            items=items[:_PREVIEW_IMPORT_UPDATE_CAP],
        )

    def commit_import_update(self, req: PriceListImportUpdateCommitRequest) -> dict:
        clean_stts = [s.strip() for s in req.stt_list if s and s.strip()]
        if not clean_stts:
            raise ValueError("Vui lòng chọn ít nhất 1 bảng giá để cập nhật.")

        items_src = req.items
        if req.preview_token:
            cached = self._preview_store.pop(req.preview_token)
            if cached is None and not items_src:
                raise ValueError("Phiên xem trước Excel đã hết hạn, vui lòng chọn lại file.")
            if cached is not None:
                items_src = cached

        if not items_src:
            raise ValueError("Danh sách mặt hàng cập nhật đang trống.")

        deduped: Dict[str, Tuple[float, float]] = {}
        for it in items_src:
            code = (it.ma_vt or "").strip().upper()
            if code:
                deduped[code] = (float(it.gia or 0.0), float(it.ck or 0.0))

        inserts_count = 0
        updates_count = 0
        facade = self._facade()

        with facade.get_db_transaction(self.vp_db) as (_, cur):
            ma_dvcs = self._get_ma_dvcs(cur)
            try:
                cur.fast_executemany = True
            except Exception:
                pass

            all_inserts: List[Tuple[str, str, float, float]] = []
            for stt in clean_stts:
                cur.execute(
                    f"SELECT RTRIM(Ma_Vt) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) WHERE Stt = ?",
                    [stt],
                )
                existing = {(r[0] or "").strip().upper() for r in cur.fetchall() if r[0]}
                update_params: List[Tuple[float, float, str, str]] = []
                for ma_vt, (gia, ck_val) in deduped.items():
                    if ma_vt in existing:
                        update_params.append((gia, ck_val, stt, ma_vt))
                    else:
                        all_inserts.append((stt, ma_vt, gia, ck_val))
                        inserts_count += 1
                if update_params:
                    cur.executemany(
                        f"UPDATE {self.vp_db}.dbo.BG0 SET Gia = ?, CK = ? WHERE Stt = ? AND Ma_Vt = ?",
                        update_params,
                    )
                    updates_count += len(update_params)

            if all_inserts:
                self._insert_bg0_rows(cur, ma_dvcs, all_inserts)

        facade.price_repository.clear_cache()
        return {
            "price_lists_count": len(clean_stts),
            "inserts_count": inserts_count,
            "updates_count": updates_count,
            "message": f"Cập nhật {len(clean_stts)} bảng giá thành công: thêm mới {inserts_count}, ghi đè {updates_count}.",
        }

    def preview_delete_items(
        self,
        filename: str,
        content: bytes,
        stt_list: Optional[List[str]] = None,
    ) -> PriceListDeleteItemsPreviewResponse:
        raw_rows = parse_tabular_upload(filename, content)
        if not raw_rows:
            raise ValueError("File Excel không có dữ liệu.")

        max_cols = max(len(r) for r in raw_rows)
        col_idx = 4 if max_cols >= 7 else 0

        start_idx = 0
        if raw_rows and len(raw_rows[0]) > col_idx:
            header_txt = clean_upper_code(raw_rows[0][col_idx])
            if header_txt in ("MA_VT", "MÃ HÀNG", "MA HANG", "MA_HANG", "MÃ VT", "MÃ VẬT TƯ"):
                start_idx = 1

        seen = set()
        ma_vt_list: List[str] = []
        for row in raw_rows[start_idx:]:
            if len(row) <= col_idx:
                continue
            code = clean_upper_code(row[col_idx])
            if code and code not in seen:
                seen.add(code)
                ma_vt_list.append(code)

        if not ma_vt_list:
            raise ValueError("Không tìm thấy mã hàng hóa nào trong file Excel.")

        affected = 0
        clean_stts = [s.strip() for s in (stt_list or []) if s and s.strip()]
        if clean_stts:
            try:
                with self._facade().get_db_cursor(self.vp_db) as cur:
                    stt_ph = ",".join(["?"] * len(clean_stts))
                    for i in range(0, len(ma_vt_list), 500):
                        vt_chunk = ma_vt_list[i:i + 500]
                        vt_ph = ",".join(["?"] * len(vt_chunk))
                        cur.execute(
                            f"SELECT COUNT(1) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) "
                            f"WHERE Stt IN ({stt_ph}) AND Ma_Vt IN ({vt_ph})",
                            [*clean_stts, *vt_chunk],
                        )
                        r = cur.fetchone()
                        if r:
                            affected += int(r[0] or 0)
            except Exception as e:
                logger.warning(f"Estimate delete count warning: {e}")

        return PriceListDeleteItemsPreviewResponse(
            ma_vt_count=len(ma_vt_list),
            ma_vt_list=ma_vt_list,
            affected_rows_estimate=affected,
        )

    def commit_delete_items(self, req: PriceListDeleteItemsCommitRequest) -> dict:
        clean_stts = [s.strip() for s in req.stt_list if s and s.strip()]
        clean_vts = sorted({(v or "").strip().upper() for v in req.ma_vt_list if v and v.strip()})
        if not clean_stts:
            raise ValueError("Vui lòng chọn ít nhất 1 bảng giá.")
        if not clean_vts:
            raise ValueError("Danh sách mã hàng cần xóa đang trống.")

        deleted_count = 0
        facade = self._facade()
        with facade.get_db_transaction(self.vp_db) as (_, cur):
            stt_ph = ",".join(["?"] * len(clean_stts))
            for i in range(0, len(clean_vts), 500):
                vt_chunk = clean_vts[i:i + 500]
                vt_ph = ",".join(["?"] * len(vt_chunk))
                cur.execute(
                    f"""
                    SET NOCOUNT ON;
                    DELETE FROM {self.vp_db}.dbo.BG0
                    WHERE Stt IN ({stt_ph}) AND Ma_Vt IN ({vt_ph});
                    SELECT @@ROWCOUNT;
                    """,
                    [*clean_stts, *vt_chunk],
                )
                r = cur.fetchone()
                if r:
                    deleted_count += int(r[0] or 0)

        facade.price_repository.clear_cache()
        return {
            "deleted_count": deleted_count,
            "price_lists_count": len(clean_stts),
            "message": f"Đã xóa {deleted_count} dòng mặt hàng khỏi {len(clean_stts)} bảng giá đã chọn.",
        }
