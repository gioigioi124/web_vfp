"""Mixin thêm/sửa/xóa và thao tác hàng loạt trên bảng giá (BG / BG0)."""

from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from app.schemas.price_list import PriceListSaveRequest

# Multi-row INSERT batch size for BG0 (5 params per row -> 350 * 5 = 1750 < 2100 SQL Server limit)
_BG0_INSERT_BATCH_SIZE = 350


class PriceListMutationMixin:
    def _insert_bg0_rows(
        self,
        cur: Any,
        ma_dvcs: str,
        rows: List[Tuple[str, str, float, float]],
    ) -> None:
        """Batch insert (Stt, Ma_Vt, Gia, CK) into dbo.BG0 with Dvt auto-resolved from DmVt."""
        if not rows:
            return
        stt0_list = self._facade().voucher_repository.generate_stts_batch(ma_dvcs, len(rows), cur)
        placeholder = (
            f"(?, ?, ?, ISNULL((SELECT TOP 1 Dvt FROM {self.sys_db}.dbo.DmVt WITH (NOLOCK) WHERE Ma_Vt = ?), ''), ?, ?)"
        )
        prefix = f"INSERT INTO {self.vp_db}.dbo.BG0 (Stt0, Stt, Ma_Vt, Dvt, Gia, CK) VALUES "
        for start in range(0, len(rows), _BG0_INSERT_BATCH_SIZE):
            chunk_rows = rows[start:start + _BG0_INSERT_BATCH_SIZE]
            chunk_stt0 = stt0_list[start:start + _BG0_INSERT_BATCH_SIZE]
            params: List[Any] = []
            for (stt, ma_vt, gia, ck), stt0 in zip(chunk_rows, chunk_stt0):
                params.extend([stt0, stt, ma_vt, ma_vt, gia, ck])
            cur.execute(prefix + ", ".join([placeholder] * len(chunk_rows)), params)

    def save_price_list(
        self,
        data: PriceListSaveRequest,
        mode: str = "M",
        stt_override: Optional[str] = None,
    ) -> dict:
        if not data.ngay_ct or not data.ngay_ct.strip():
            raise ValueError("Ngày áp dụng là bắt buộc!")
        if not data.so_ct or not data.so_ct.strip():
            raise ValueError("Số chứng từ bảng giá là bắt buộc!")
        clean_dt = (data.ma_dt or "").strip().upper()
        clean_vm = (data.ma_vm or "").strip().upper()
        if not clean_dt and not clean_vm:
            raise ValueError("Phải chọn Khách hàng (Ma_Dt) hoặc Khu vực (Ma_Vm)!")
        if clean_dt and clean_vm:
            # Quy tắc từ import_bang_gia_tool.py: ưu tiên Ma_Dt, xóa Ma_Vm
            clean_vm = ""

        # Deduplicate Ma_Vt keeping last
        dedup_map: Dict[str, Tuple[float, float]] = {}
        for it in data.items:
            code = (it.ma_vt or "").strip().upper()
            if code:
                dedup_map[code] = (float(it.gia or 0.0), float(it.ck or 0.0))
        if not dedup_map:
            raise ValueError("Bảng giá phải có ít nhất 1 mặt hàng!")

        ngay_ct = data.ngay_ct.strip()[:10]
        ngay_ct1 = (data.ngay_ct1 or ngay_ct).strip()[:10]
        ngay_ct2 = data.ngay_ct2.strip()[:10] if data.ngay_ct2 and data.ngay_ct2.strip() else None

        facade = self._facade()
        with facade.get_db_transaction(self.vp_db) as (_, cur):
            ma_dvcs = (data.ma_dvcs or "").strip() or self._get_ma_dvcs(cur)
            if mode == "M":
                stt = facade.voucher_repository.generate_stt(ma_dvcs, cur)
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.BG
                    (Stt, Ma_DvCs, Ngay_Ct, So_Ct, Ma_Dt, Ma_Vm, Ma_Tte, Ty_Gia, Ngay_Ct1, Ngay_Ct2, UserName, Confirmed, Closed)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                    """,
                    [
                        stt,
                        ma_dvcs,
                        ngay_ct,
                        data.so_ct.strip().upper(),
                        clean_dt,
                        clean_vm,
                        (data.ma_tte or "VND").strip().upper(),
                        float(data.ty_gia or 1.0),
                        ngay_ct1,
                        ngay_ct2,
                        (data.user_name or "ADMIN").strip(),
                        (data.closed or "0").strip() or "0",
                    ],
                )
                detail_rows = [(stt, code, gia, ck) for code, (gia, ck) in dedup_map.items()]
                self._insert_bg0_rows(cur, ma_dvcs, detail_rows)
                item_count = len(detail_rows)
            else:
                if not stt_override or not stt_override.strip():
                    raise ValueError("Thiếu mã Stt để cập nhật bảng giá!")
                stt = stt_override.strip()
                cur.execute(
                    f"""
                    UPDATE {self.vp_db}.dbo.BG SET
                        Ngay_Ct = ?, So_Ct = ?, Ma_Dt = ?, Ma_Vm = ?,
                        Ma_Tte = ?, Ty_Gia = ?, Ngay_Ct1 = ?, Ngay_Ct2 = ?, Closed = ?
                    WHERE Stt = ?
                    """,
                    [
                        ngay_ct,
                        data.so_ct.strip().upper(),
                        clean_dt,
                        clean_vm,
                        (data.ma_tte or "VND").strip().upper(),
                        float(data.ty_gia or 1.0),
                        ngay_ct1,
                        ngay_ct2,
                        (data.closed or "0").strip() or "0",
                        stt,
                    ],
                )
                cur.execute(
                    f"SELECT RTRIM(Ma_Vt), ISNULL(Gia, 0), ISNULL(CK, 0) "
                    f"FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) WHERE Stt = ?",
                    [stt],
                )
                existing_map: Dict[str, Tuple[float, float]] = {}
                for er in cur.fetchall():
                    ecode = (er[0] or "").strip().upper()
                    if ecode:
                        existing_map[ecode] = (float(er[1] or 0.0), float(er[2] or 0.0))

                removed_codes = sorted(set(existing_map.keys()) - set(dedup_map.keys()))
                for i in range(0, len(removed_codes), 500):
                    chunk = removed_codes[i:i + 500]
                    ph = ",".join(["?"] * len(chunk))
                    cur.execute(
                        f"DELETE FROM {self.vp_db}.dbo.BG0 WHERE Stt = ? AND Ma_Vt IN ({ph})",
                        [stt, *chunk],
                    )

                to_update = [
                    (gia, ck, stt, code)
                    for code, (gia, ck) in dedup_map.items()
                    if code in existing_map
                    and (
                        abs(existing_map[code][0] - gia) > 1e-6
                        or abs(existing_map[code][1] - ck) > 1e-6
                    )
                ]
                if to_update:
                    try:
                        cur.fast_executemany = True
                    except Exception:
                        pass
                    cur.executemany(
                        f"UPDATE {self.vp_db}.dbo.BG0 SET Gia = ?, CK = ? WHERE Stt = ? AND Ma_Vt = ?",
                        to_update,
                    )

                to_insert = [
                    (stt, code, gia, ck)
                    for code, (gia, ck) in dedup_map.items()
                    if code not in existing_map
                ]
                if to_insert:
                    self._insert_bg0_rows(cur, ma_dvcs, to_insert)

                item_count = len(dedup_map)

        facade.price_repository.clear_cache()
        return {"stt": stt, "so_ct": data.so_ct.strip().upper(), "item_count": item_count}

    def delete_price_list(self, stt: str) -> dict:
        clean_stt = (stt or "").strip()
        if not clean_stt:
            raise ValueError("Thiếu mã Stt bảng giá.")
        facade = self._facade()
        with facade.get_db_transaction(self.vp_db) as (_, cur):
            cur.execute(f"SELECT TOP 1 1 FROM {self.vp_db}.dbo.BG WITH (NOLOCK) WHERE Stt = ?", [clean_stt])
            if cur.fetchone() is None:
                raise ValueError(f"Không tìm thấy bảng giá {clean_stt}.")
            cur.execute(f"DELETE FROM {self.vp_db}.dbo.BG0 WHERE Stt = ?", [clean_stt])
            cur.execute(f"DELETE FROM {self.vp_db}.dbo.BG WHERE Stt = ?", [clean_stt])
        facade.price_repository.clear_cache()
        return {"stt": clean_stt}

    def change_dates(
        self,
        stt_list: List[str],
        ngay_ct: str,
        ngay_ct1: Optional[str] = None,
        ngay_ct2: Optional[str] = None,
    ) -> dict:
        clean_stts = [s.strip() for s in stt_list if s and s.strip()]
        if not clean_stts:
            raise ValueError("Vui lòng chọn ít nhất một bảng giá để đổi ngày.")
        target_date = (ngay_ct or "").strip()[:10]
        if not target_date:
            raise ValueError("Ngày mới không hợp lệ.")
        target_ngay_ct1 = (ngay_ct1 or target_date).strip()[:10]
        has_ngay_ct2 = ngay_ct2 is not None
        target_ngay_ct2 = ngay_ct2.strip()[:10] if (ngay_ct2 and ngay_ct2.strip()) else None

        facade = self._facade()
        with facade.get_db_transaction(self.vp_db) as (_, cur):
            for i in range(0, len(clean_stts), 500):
                chunk = clean_stts[i:i + 500]
                ph = ",".join(["?"] * len(chunk))
                if has_ngay_ct2:
                    cur.execute(
                        f"UPDATE {self.vp_db}.dbo.BG SET Ngay_Ct = ?, Ngay_Ct1 = ?, Ngay_Ct2 = ? WHERE Stt IN ({ph})",
                        [target_date, target_ngay_ct1, target_ngay_ct2, *chunk],
                    )
                else:
                    cur.execute(
                        f"UPDATE {self.vp_db}.dbo.BG SET Ngay_Ct = ?, Ngay_Ct1 = ? WHERE Stt IN ({ph})",
                        [target_date, target_ngay_ct1, *chunk],
                    )
        facade.price_repository.clear_cache()
        return {"updated_count": len(clean_stts), "ngay_ct": target_date}

    def copy_price_lists(
        self,
        stt_list: List[str],
        ngay_ct: str,
        user_name: str = "ADMIN",
    ) -> dict:
        clean_stts = [s.strip() for s in stt_list if s and s.strip()]
        if not clean_stts:
            raise ValueError("Vui lòng chọn ít nhất một bảng giá để nhân bản.")
        target_date = (ngay_ct or "").strip()[:10]
        if not target_date:
            raise ValueError("Ngày mới không hợp lệ.")

        new_stts: List[str] = []
        total_items = 0
        facade = self._facade()

        with facade.get_db_transaction(self.vp_db) as (_, cur):
            ma_dvcs = self._get_ma_dvcs(cur)
            for old_stt in clean_stts:
                new_stt = facade.voucher_repository.generate_stt(ma_dvcs, cur)
                cur.execute(
                    f"""
                    INSERT INTO {self.vp_db}.dbo.BG
                    (Stt, Ma_DvCs, Ngay_Ct, So_Ct, Ma_Dt, Ma_Vm, Ma_Tte, Ty_Gia, Ngay_Ct1, Ngay_Ct2, UserName, Confirmed, Closed)
                    SELECT ?, Ma_DvCs, ?, So_Ct, Ma_Dt, Ma_Vm, Ma_Tte, Ty_Gia, ?, Ngay_Ct2, ?, Confirmed, Closed
                    FROM {self.vp_db}.dbo.BG WHERE Stt = ?
                    """,
                    [new_stt, target_date, target_date, user_name or "ADMIN", old_stt],
                )
                cur.execute(
                    f"SELECT RTRIM(Ma_Vt), ISNULL(Gia, 0), ISNULL(CK, 0) FROM {self.vp_db}.dbo.BG0 WITH (NOLOCK) WHERE Stt = ?",
                    [old_stt],
                )
                old_items = cur.fetchall()
                if old_items:
                    rows = [
                        (new_stt, (r[0] or "").strip().upper(), float(r[1] or 0.0), float(r[2] or 0.0))
                        for r in old_items
                        if r[0] and str(r[0]).strip()
                    ]
                    self._insert_bg0_rows(cur, ma_dvcs, rows)
                    total_items += len(rows)
                new_stts.append(new_stt)

        facade.price_repository.clear_cache()
        return {"copied_count": len(new_stts), "copied_items": total_items, "new_stts": new_stts}
