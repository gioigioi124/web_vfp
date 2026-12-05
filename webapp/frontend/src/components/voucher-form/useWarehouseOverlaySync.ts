import { useEffect, useRef } from "react";
import { VoucherDetail, VoucherFullDetail } from "../../types/voucher";
import { calcLoai2Item } from "../../lib/calc";
import { fetchPrice } from "../../lib/lookups";
import { getProductByCode, initProductIndex } from "../../lib/productIndex";
import { emptyDetailRow } from "./types";

interface UseWarehouseOverlaySyncParams {
  warehouseSyncPayload?: {
    version: number;
    sttPx: string;
    voucher: VoucherFullDetail;
  } | null;
  fixedTt: "C" | "K";
  tyGia: number;
  maTte: string;
  isReturn: boolean;
  ngayCt: string;
  maDtRef: React.MutableRefObject<string>;
  itemsLatestRef: React.MutableRefObject<VoucherDetail[]>;
  activeRowIndexRef: React.MutableRefObject<number>;
  pushUndoSnapshot: (snapshot: VoucherDetail[]) => void;
  setItems: React.Dispatch<React.SetStateAction<VoucherDetail[]>>;
  setActiveRowIndex: React.Dispatch<React.SetStateAction<number>>;
  onClearWarehouseSyncPayload?: () => void;
}

/**
 * Đồng bộ lại các dòng có cùng Stt_PX sau khi sửa & lưu phiếu kho qua phím tắt F3.
 */
export function useWarehouseOverlaySync({
  warehouseSyncPayload,
  fixedTt,
  tyGia,
  maTte,
  isReturn,
  ngayCt,
  maDtRef,
  itemsLatestRef,
  activeRowIndexRef,
  pushUndoSnapshot,
  setItems,
  setActiveRowIndex,
  onClearWarehouseSyncPayload,
}: UseWarehouseOverlaySyncParams): void {
  const lastSyncedWhVersionRef = useRef<number>(0);

  useEffect(() => {
    if (
      !warehouseSyncPayload ||
      warehouseSyncPayload.version === lastSyncedWhVersionRef.current
    ) {
      return;
    }
    lastSyncedWhVersionRef.current = warehouseSyncPayload.version;
    const { sttPx, voucher: savedWh } = warehouseSyncPayload;
    const cleanSttPx = (sttPx || "").trim();
    if (!cleanSttPx) {
      onClearWarehouseSyncPayload?.();
      return;
    }

    let cancelled = false;
    const syncRows = async () => {
      const curr = itemsLatestRef.current;
      const existingPool = new Map<string, VoucherDetail[]>();
      for (const it of curr) {
        if ((it.stt_px || "").trim() !== cleanSttPx) continue;
        const code = (it.ma_vt || "").trim().toUpperCase();
        if (!code) continue;
        const q = existingPool.get(code) ?? [];
        q.push(it);
        existingPool.set(code, q);
      }

      const validWhItems = (savedWh.items || []).filter((it) =>
        Boolean(it.ma_vt?.trim()),
      );
      const needsLookup = validWhItems.some((it) => {
        const code = (it.ma_vt || "").trim().toUpperCase();
        const q = existingPool.get(code);
        return !q || q.length === 0;
      });
      if (needsLookup) {
        await initProductIndex();
      }

      const cleanDt = (maDtRef.current || "").trim().toUpperCase();
      const syncedRows = await Promise.all(
        validWhItems.map(async (whItem) => {
          const code = (whItem.ma_vt || "").trim().toUpperCase();
          const prevRow = existingPool.get(code)?.shift();
          if (prevRow) {
            return calcLoai2Item(
              {
                ...prevRow,
                stt_px: cleanSttPx,
                ma_vt: code,
                ten_vt: whItem.ten_vt || prevRow.ten_vt || "",
                ma_kho: (whItem.ma_kho || prevRow.ma_kho || "K0101")
                  .trim()
                  .toUpperCase(),
                dvt: whItem.dvt || prevRow.dvt || "",
                dvt_ban: whItem.dvt_ban || prevRow.dvt_ban || whItem.dvt || "",
                loai_vt: whItem.loai_vt || prevRow.loai_vt || "1",
                so_tam: Number(whItem.so_tam ?? 0),
                he_so8: Number(whItem.he_so8 ?? 1),
                so_luong8: Number(whItem.so_luong8 ?? 0),
                he_so9: Number(whItem.he_so9 ?? 1),
                so_luong9: Number(whItem.so_luong9 ?? 0),
                so_luong: Number(whItem.so_luong ?? whItem.so_luong9 ?? 0),
                gia_tb_tt: fixedTt,
              },
              tyGia,
              "",
              maTte,
              fixedTt,
            );
          }

          const [prod, price] = await Promise.all([
            getProductByCode(code),
            cleanDt ? fetchPrice(code, cleanDt, ngayCt) : Promise.resolve(null),
          ]);
          const nextLoaiVt = whItem.loai_vt || prod?.loai_vt || "1";
          const accounts = isReturn
            ? {
                tk: prod?.tk_vt || "1561",
                tk_du: prod?.tk_gv || "632",
                tk_du2: prod?.tk_hbtl || "5212",
                tk_du4: prod?.tk_ck || "521",
              }
            : {
                tk: prod?.tk_gv || "632",
                tk_du: prod?.tk_vt || "1561",
                tk_du2: prod?.tk_dt || "5111",
                tk_du4: prod?.tk_ck || "521",
              };
          return calcLoai2Item(
            {
              ...emptyDetailRow(isReturn),
              stt_px: cleanSttPx,
              ma_vt: code,
              ten_vt: whItem.ten_vt || prod?.ten || "",
              ma_kho: (whItem.ma_kho || prod?.ma_kho || "K0101")
                .trim()
                .toUpperCase(),
              dvt: whItem.dvt || prod?.dvt || "",
              dvt_ban: whItem.dvt_ban || prod?.dvt_ban || whItem.dvt || "",
              loai_vt: nextLoaiVt,
              so_tam: Number(whItem.so_tam ?? 0),
              he_so8: Number(whItem.he_so8 ?? 1),
              so_luong8: Number(whItem.so_luong8 ?? 0),
              he_so9: Number(whItem.he_so9 ?? prod?.he_so0 ?? 1),
              so_luong9: Number(whItem.so_luong9 ?? 0),
              so_luong: Number(whItem.so_luong ?? whItem.so_luong9 ?? 0),
              gia_nt9: price ? price.gia : 0,
              chiet_khau: price ? Math.round(price.chiet_khau || 0) : 0,
              ...accounts,
              gia_tb_tt: fixedTt,
            },
            tyGia,
            "",
            maTte,
            fixedTt,
          );
        }),
      );

      if (cancelled) return;

      const latest = itemsLatestRef.current;
      pushUndoSnapshot(latest);
      const nextItems: VoucherDetail[] = [];
      let inserted = false;
      for (const it of latest) {
        if ((it.stt_px || "").trim() === cleanSttPx) {
          if (!inserted) {
            nextItems.push(...syncedRows);
            inserted = true;
          }
        } else {
          nextItems.push(it);
        }
      }
      if (!inserted) {
        nextItems.push(...syncedRows);
      }
      const safeNext =
        nextItems.length > 0 ? nextItems : [emptyDetailRow(isReturn)];
      const safeIdx = Math.max(
        0,
        Math.min(activeRowIndexRef.current, safeNext.length - 1),
      );
      itemsLatestRef.current = safeNext;
      setItems(safeNext);
      setActiveRowIndex(safeIdx);
      onClearWarehouseSyncPayload?.();
    };

    void syncRows();
    return () => {
      cancelled = true;
    };
  }, [
    warehouseSyncPayload,
    fixedTt,
    tyGia,
    maTte,
    isReturn,
    ngayCt,
    maDtRef,
    itemsLatestRef,
    activeRowIndexRef,
    pushUndoSnapshot,
    setItems,
    setActiveRowIndex,
    onClearWarehouseSyncPayload,
  ]);
}
