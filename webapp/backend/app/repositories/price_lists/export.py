"""Mixin xuất dữ liệu bảng giá ra danh sách bản ghi và CSV streaming."""

from __future__ import annotations

import csv
import io
from typing import Iterator, List

from app.schemas.price_list import PriceListExportRow


class PriceListExportMixin:
    def _export_chunk_sql(self, placeholders: str) -> str:
        return f"""
            SELECT
                RTRIM(b.Stt) AS Stt_ID,
                RTRIM(ISNULL(b.So_Ct, '')) AS So_Ct,
                b.Ngay_Ct,
                b.Ngay_Ct2,
                RTRIM(ISNULL(b.Ma_Vm, '')) AS Khu_Vuc,
                RTRIM(ISNULL(b.Ma_Dt, '')) AS Doi_Tuong,
                {self.fn_uni}(ISNULL(d.Ten_Dt, '')) AS Ten_Doi_Tuong,
                RTRIM(ISNULL(b0.Ma_Vt, '')) AS Ma_Vat_Tu,
                {self.fn_uni}(ISNULL(v.Ten_Vt, '')) AS Ten_Vat_Tu,
                {self.fn_uni}(ISNULL(b0.Dvt, '')) AS DVT,
                ISNULL(b0.Gia, 0) AS Gia_Ban,
                ISNULL(b0.CK, 0) AS Chiet_Khau_Phan_Tram
            FROM {self.vp_db}.dbo.BG b WITH (NOLOCK)
            JOIN {self.vp_db}.dbo.BG0 b0 WITH (NOLOCK) ON b.Stt = b0.Stt
            LEFT JOIN {self.sys_db}.dbo.DmDt d WITH (NOLOCK) ON d.Ma_Dt = b.Ma_Dt
            LEFT JOIN {self.sys_db}.dbo.DmVt v WITH (NOLOCK) ON v.Ma_Vt = b0.Ma_Vt
            WHERE b.Stt IN ({placeholders})
            ORDER BY b.Stt, RTRIM(b0.Ma_Vt) ASC
        """

    def export_price_lists(self, stt_list: List[str]) -> List[PriceListExportRow]:
        clean_stts = [s.strip() for s in stt_list if s and s.strip()]
        if not clean_stts:
            return []

        rows_out: List[PriceListExportRow] = []
        with self._facade().get_db_cursor(self.vp_db) as cur:
            for i in range(0, len(clean_stts), 400):
                chunk = clean_stts[i:i + 400]
                ph = ",".join(["?"] * len(chunk))
                cur.execute(self._export_chunk_sql(ph), chunk)
                for r in cur.fetchall():
                    rows_out.append(
                        PriceListExportRow(
                            stt_id=(r[0] or "").strip(),
                            so_ct=(r[1] or "").strip(),
                            ngay_ct=r[2].strftime("%Y-%m-%d") if r[2] else "",
                            ngay_ct2=r[3].strftime("%Y-%m-%d") if r[3] else None,
                            khu_vuc=(r[4] or "").strip(),
                            doi_tuong=(r[5] or "").strip(),
                            ten_doi_tuong=(r[6] or "").strip(),
                            ma_vat_tu=(r[7] or "").strip(),
                            ten_vat_tu=(r[8] or "").strip(),
                            dvt=(r[9] or "").strip(),
                            gia_ban=float(r[10] or 0.0),
                            chiet_khau_phan_tram=float(r[11] or 0.0),
                        )
                    )
        return rows_out

    def stream_export_csv_chunks(self, stt_list: List[str]) -> Iterator[bytes]:
        clean_stts = [s.strip() for s in stt_list if s and s.strip()]
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow([
            "Stt_ID",
            "So_Ct",
            "Ngay_Ct",
            "Ngay_Ct2",
            "Khu_Vuc",
            "Doi_Tuong",
            "Ten_Doi_Tuong",
            "Ma_Vat_Tu",
            "Ten_Vat_Tu",
            "DVT",
            "Gia_Ban",
            "Chiet_Khau_%",
        ])
        yield ("\ufeff" + buf.getvalue()).encode("utf-8")

        if not clean_stts:
            return

        with self._facade().get_db_cursor(self.vp_db) as cur:
            for i in range(0, len(clean_stts), 400):
                chunk = clean_stts[i:i + 400]
                ph = ",".join(["?"] * len(chunk))
                cur.execute(self._export_chunk_sql(ph), chunk)
                while True:
                    rows = cur.fetchmany(1000)
                    if not rows:
                        break
                    out = io.StringIO()
                    w = csv.writer(out)
                    for r in rows:
                        w.writerow([
                            (r[0] or "").strip(),
                            (r[1] or "").strip(),
                            r[2].strftime("%Y-%m-%d") if r[2] else "",
                            r[3].strftime("%Y-%m-%d") if r[3] else "",
                            (r[4] or "").strip(),
                            (r[5] or "").strip(),
                            (r[6] or "").strip(),
                            (r[7] or "").strip(),
                            (r[8] or "").strip(),
                            (r[9] or "").strip(),
                            float(r[10] or 0.0),
                            float(r[11] or 0.0),
                        ])
                    yield out.getvalue().encode("utf-8")
