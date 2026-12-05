import { useCallback, useState } from "react";
import { VoucherFullDetail, VoucherHeader } from "../types/voucher";
import { PickupItem, PickupSlip } from "../types/pickup";
import { invalidate, peek, removeKey } from "../lib/apiCache";
import { getCustomer, initCustomerIndex } from "../lib/customerIndex";
import type { ToastType } from "./useToastNotification";

export interface WarehouseOverlayState {
  source?: "pickup" | "voucherForm";
  mode: "M" | "S";
  stt?: string;
  maCt?: "X1" | "N5";
  voucher?: VoucherFullDetail | null;
  initialInherited?: Partial<VoucherFullDetail>;
}

interface UseWarehouseOverlayFlowParams {
  activeMaCt: "X1" | "N5";
  activeVoucher: VoucherFullDetail | null;
  currentSelectedVoucher: VoucherHeader | null;
  pickupParams: { maDt?: string; ngayCt?: string };
  showToast: (message: string, type?: ToastType) => void;
}

/**
 * Quản lý luồng mở/tạo/sửa/đồng bộ phiếu kho overlay từ PickupDialog hoặc VoucherForm (F3).
 */
export function useWarehouseOverlayFlow({
  activeMaCt,
  activeVoucher,
  currentSelectedVoucher,
  pickupParams,
  showToast,
}: UseWarehouseOverlayFlowParams) {
  const [warehouseOverlay, setWarehouseOverlay] =
    useState<WarehouseOverlayState | null>(null);
  const [warehouseSyncPayload, setWarehouseSyncPayload] = useState<{
    sttPx: string;
    voucher: VoucherFullDetail;
    version: number;
  } | null>(null);
  const [pickupRefreshTrigger, setPickupRefreshTrigger] = useState<number>(0);
  const [pickupFocusStt, setPickupFocusStt] = useState<string | null>(null);
  const [pickupHiddenStts, setPickupHiddenStts] = useState<Set<string>>(
    () => new Set(),
  );
  const [pickupOptimisticSlip, setPickupOptimisticSlip] = useState<{
    slip: PickupSlip;
    items: PickupItem[];
    version: number;
  } | null>(null);

  const handleOpenWarehouseSlipFromVoucherForm = useCallback(
    async (sttPx: string) => {
      const cleanStt = (sttPx || "").trim();
      if (!cleanStt) return;

      const cached = peek<any>(`voucher:warehouse:${cleanStt}`);
      const cachedVoucher =
        cached?.success && cached.data?.stt === cleanStt
          ? (cached.data as VoucherFullDetail)
          : null;

      if (cachedVoucher) {
        const cachedMaCt: "X1" | "N5" =
          (cachedVoucher.ma_ct || activeMaCt).trim().toUpperCase() === "N5"
            ? "N5"
            : "X1";
        setWarehouseOverlay({
          source: "voucherForm",
          mode: "S",
          stt: cleanStt,
          maCt: cachedMaCt,
          voucher: cachedVoucher,
        });
      }

      try {
        const res = await fetch(
          `/api/vouchers/${encodeURIComponent(cleanStt)}?db_mode=warehouse`,
        );
        const data = await res.json();
        if (res.ok && data?.success && data?.data) {
          const fetched = data.data as VoucherFullDetail;
          const fetchedMaCt: "X1" | "N5" =
            (fetched.ma_ct || activeMaCt).trim().toUpperCase() === "N5"
              ? "N5"
              : "X1";
          setWarehouseOverlay((prev) => {
            if (cachedVoucher && (!prev || prev.stt !== cleanStt)) return prev;
            return {
              source: "voucherForm",
              mode: "S",
              stt: cleanStt,
              maCt: fetchedMaCt,
              voucher: fetched,
            };
          });
        } else {
          if (cachedVoucher) {
            setWarehouseOverlay((prev) =>
              prev?.stt === cleanStt ? null : prev,
            );
          }
          showToast(
            `Không tìm thấy phiếu kho ${cleanStt}: ${data?.detail?.message || data?.message || "Phiếu kho không tồn tại."}`,
            "error",
          );
        }
      } catch (err: any) {
        if (!cachedVoucher) {
          showToast(`Lỗi tải phiếu kho ${cleanStt}: ${err.message}`, "error");
        }
      }
    },
    [activeMaCt, showToast],
  );

  const handleCreateWarehouseSlipFromPickup = useCallback(async () => {
    const dtCode = (
      pickupParams.maDt ||
      activeVoucher?.ma_dt ||
      currentSelectedVoucher?.ma_dt ||
      ""
    ).trim();
    const ngayCtVal =
      pickupParams.ngayCt ||
      activeVoucher?.ngay_ct ||
      currentSelectedVoucher?.ngay_ct ||
      undefined;

    let custInfo: Partial<VoucherFullDetail> = {};
    if (dtCode) {
      await initCustomerIndex();
      const hit = getCustomer(dtCode);
      if (hit) {
        custInfo = {
          ma_dt: hit.ma_dt,
          ten_dt: hit.ten_dt,
          dia_chi: hit.dia_chi,
          ong_ba: hit.ong_ba,
          ma_bp: hit.ma_bp,
          ten_bp: hit.ten_bp,
        };
      } else {
        custInfo = { ma_dt: dtCode };
      }
    }

    const targetMaCt: "X1" | "N5" = activeMaCt;
    const isReturnSlip = targetMaCt === "N5";
    setWarehouseOverlay({
      mode: "M",
      maCt: targetMaCt,
      voucher: null,
      initialInherited: {
        ...custInfo,
        ngay_ct: ngayCtVal,
        dien_giai0: isReturnSlip ? "nhập lại" : "xuất bán",
        ma_ct: targetMaCt,
        nh_ct: isReturnSlip ? "1" : "2",
      },
    });
  }, [activeMaCt, activeVoucher, currentSelectedVoucher, pickupParams]);

  const handleEditWarehouseSlipFromPickup = useCallback(
    async (
      stt: string,
      preview?: { slip?: PickupSlip; items?: PickupItem[] },
    ) => {
      const slipMaCt: "X1" | "N5" =
        (preview?.slip?.ma_ct || activeMaCt).trim().toUpperCase() === "N5"
          ? "N5"
          : "X1";
      const isReturnSlip = slipMaCt === "N5";
      const cached = peek<any>(`voucher:warehouse:${stt}`);
      let previewVoucher: VoucherFullDetail | null = null;
      if (cached?.success && cached.data?.stt === stt) {
        previewVoucher = cached.data as VoucherFullDetail;
      } else if (preview?.slip) {
        const s = preview.slip;
        previewVoucher = {
          stt: s.stt,
          ma_dvcs: "S1",
          ma_ct: slipMaCt,
          nh_ct: isReturnSlip ? "1" : "2",
          ma_tte: "VND",
          ty_gia: 1,
          ngay_ct: s.ngay_ct,
          ngay_ps: s.ngay_ct,
          so_ct: s.so_ct || "",
          ma_dt: s.ma_dt,
          ten_dt: s.ten_dt || "",
          ong_ba: s.ten_dt || "",
          dia_chi: s.dia_chi || "",
          dien_giai0: isReturnSlip ? "nhập lại" : "xuất bán",
          ma_xe: s.ma_xe || "",
          ten_xe: "",
          ttien_nt: 0,
          ttien_nt0: 0,
          ttien_nt2: 0,
          ttien_nt3: 0,
          ttien_nt4: 0,
          ttien: 0,
          ttien0: 0,
          ttien2: 0,
          ttien3: 0,
          ttien4: 0,
          confirmed: true,
          posted: false,
          printed: false,
          items: (preview.items || []).map((it) => ({
            stt: s.stt,
            stt0: it.stt0,
            ma_kho: it.ma_kho || "K0101",
            ma_vt: it.ma_vt,
            ten_vt: it.ten_vt || "",
            dvt: it.dvt || "",
            dvt_ban: it.dvt_ban || "",
            loai_vt: it.loai_vt || "1",
            so_tam: it.so_tam ?? 0,
            he_so8: it.he_so8 ?? 1,
            so_luong8: it.so_luong8 ?? it.so_luong9 ?? 0,
            he_so9: 1,
            so_luong9: it.so_luong9 ?? 0,
            so_luong: it.so_luong9 ?? it.so_luong8 ?? 0,
            gia_tb_tt: isReturnSlip ? "K" : "C",
          })),
        };
      }

      if (previewVoucher) {
        setWarehouseOverlay({
          mode: "S",
          stt,
          maCt:
            (previewVoucher.ma_ct || slipMaCt).trim().toUpperCase() === "N5"
              ? "N5"
              : "X1",
          voucher: previewVoucher,
        });
      }

      try {
        const res = await fetch(
          `/api/vouchers/${encodeURIComponent(stt)}?db_mode=warehouse`,
        );
        const data = await res.json();
        if (res.ok && data?.success && data?.data) {
          const fetched = data.data as VoucherFullDetail;
          const fetchedMaCt: "X1" | "N5" =
            (fetched.ma_ct || slipMaCt).trim().toUpperCase() === "N5"
              ? "N5"
              : "X1";
          setWarehouseOverlay((prev) => {
            if (previewVoucher && (!prev || prev.stt !== stt)) return prev;
            return {
              mode: "S",
              stt,
              maCt: fetchedMaCt,
              voucher: fetched,
            };
          });
        } else if (!previewVoucher) {
          showToast(
            `Không thể tải phiếu kho ${stt}: ${data?.message || "Lỗi không xác định"}`,
            "error",
          );
        }
      } catch (err: any) {
        if (!previewVoucher) {
          showToast(`Lỗi tải phiếu kho: ${err.message}`, "error");
        }
      }
    },
    [activeMaCt, showToast],
  );

  const handleWarehouseOverlaySaveSuccess = useCallback(
    (
      savedStt: string,
      savedVoucher: VoucherFullDetail | undefined,
      overlaySnapshot: WarehouseOverlayState,
      overlayMaCt: "X1" | "N5",
    ) => {
      const wasCreate = overlaySnapshot.mode === "M";
      const overlaySource = overlaySnapshot.source ?? "pickup";
      setWarehouseOverlay(null);
      removeKey(`voucher:warehouse:${savedStt}`);
      removeKey(`pickup:detail:${savedStt}`);
      invalidate("pickup:list:");
      invalidate("list:");

      const slipLabel =
        overlayMaCt === "N5" ? "phiếu nhập lại kho" : "phiếu xuất kho";

      if (overlaySource === "voucherForm") {
        if (savedVoucher) {
          setWarehouseSyncPayload({
            sttPx: savedStt,
            voucher: savedVoucher,
            version: Date.now(),
          });
        }
        showToast(
          `Đã lưu ${slipLabel} ${savedVoucher?.so_ct || ""} và cập nhật lại hóa đơn.`,
          "success",
        );
        return;
      }

      setPickupFocusStt(savedStt);
      if (savedVoucher) {
        const optSlip: PickupSlip = {
          stt: savedStt,
          ma_ct: savedVoucher.ma_ct || overlayMaCt,
          so_ct: savedVoucher.so_ct,
          ngay_ct: savedVoucher.ngay_ct,
          ma_dt: savedVoucher.ma_dt,
          ten_dt: savedVoucher.ten_dt || "",
          dia_chi: savedVoucher.dia_chi || "",
          ma_xe: savedVoucher.ma_xe || "",
          total_items: savedVoucher.items.length,
          total_so_tam: savedVoucher.items.reduce(
            (s, it) => s + (Number(it.so_tam) || 0),
            0,
          ),
          total_so_luong9: savedVoucher.items.reduce(
            (s, it) => s + (Number(it.so_luong9) || 0),
            0,
          ),
        };
        const optItems: PickupItem[] = savedVoucher.items.map((it, i) => ({
          stt: savedStt,
          stt0: it.stt0 || String(i),
          ma_kho: it.ma_kho || "K0101",
          ma_vt: (it.ma_vt || "").trim(),
          ten_vt: it.ten_vt || "",
          dvt: it.dvt || "",
          dvt_ban: it.dvt_ban || "",
          loai_vt: it.loai_vt || "1",
          so_tam: Number(it.so_tam) || 0,
          he_so8: Number(it.he_so8) || 1,
          so_luong8: Number(it.so_luong8) || 0,
          so_luong9: Number(it.so_luong9) || 0,
        }));
        setPickupOptimisticSlip({
          slip: optSlip,
          items: optItems,
          version: Date.now(),
        });
      }
      setPickupRefreshTrigger((prev) => prev + 1);
      showToast(
        wasCreate
          ? `Đã tạo mới ${slipLabel} ${savedVoucher?.so_ct || ""} thành công.`
          : `Đã cập nhật ${slipLabel} ${savedVoucher?.so_ct || ""} thành công.`,
        "success",
      );
    },
    [showToast],
  );

  return {
    warehouseOverlay,
    setWarehouseOverlay,
    warehouseSyncPayload,
    setWarehouseSyncPayload,
    pickupRefreshTrigger,
    setPickupRefreshTrigger,
    pickupFocusStt,
    setPickupFocusStt,
    pickupHiddenStts,
    setPickupHiddenStts,
    pickupOptimisticSlip,
    handleOpenWarehouseSlipFromVoucherForm,
    handleCreateWarehouseSlipFromPickup,
    handleEditWarehouseSlipFromPickup,
    handleWarehouseOverlaySaveSuccess,
  };
}
