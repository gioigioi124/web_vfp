import { useCallback, useEffect } from "react";
import { VoucherFullDetail } from "../../types/voucher";
import { AutocompleteOption } from "../ui/Autocomplete";
import { cachedFetch, peek } from "../../lib/apiCache";
import {
  getBoPhan,
  getXe,
  initCatalogCache,
  searchTaiKhoan,
  searchXe,
} from "../../lib/catalogCache";
import {
  getCustomer,
  initCustomerIndex,
  isCustomerIndexReady,
  searchCustomers,
} from "../../lib/customerIndex";
import { formatCurrency } from "../../lib/format";
import { clampField, DebtDialogState, DebtInfoSummary } from "./types";

interface UseVoucherCustomerParams {
  voucher?: VoucherFullDetail | null;
  voucherStt: string;
  isCreate: boolean;
  isReturn: boolean;
  isWarehouse: boolean;
  maDt: string;
  setMaDt: (v: string) => void;
  tenDt: string;
  setTenDt: React.Dispatch<React.SetStateAction<string>>;
  diaChi: string;
  setDiaChi: React.Dispatch<React.SetStateAction<string>>;
  setOngBa: React.Dispatch<React.SetStateAction<string>>;
  maBp: string;
  setMaBp: React.Dispatch<React.SetStateAction<string>>;
  tenBp: string;
  setTenBp: React.Dispatch<React.SetStateAction<string>>;
  maXe: string;
  setMaXe: React.Dispatch<React.SetStateAction<string>>;
  tenXe: string;
  setTenXe: React.Dispatch<React.SetStateAction<string>>;
  setHanTt: React.Dispatch<React.SetStateAction<number>>;
  setMaDtGtGt: React.Dispatch<React.SetStateAction<string>>;
  setMaVm: React.Dispatch<React.SetStateAction<string>>;
  maDtError: string | null;
  setMaDtError: React.Dispatch<React.SetStateAction<string | null>>;
  setDebtInfo: React.Dispatch<React.SetStateAction<DebtInfoSummary | null>>;
  setDebtDialog: React.Dispatch<React.SetStateAction<DebtDialogState | null>>;
  maDtRef: React.MutableRefObject<string>;
  maDtValueRef: React.MutableRefObject<string>;
  committedMaDtRef: React.MutableRefObject<string>;
  lastWarnedMaDtRef: React.MutableRefObject<string>;
}

/**
 * Tự động nạp và tra cứu thông tin khách hàng, bộ phận, xe và hạn mức công nợ.
 */
export function useVoucherCustomer({
  voucher,
  voucherStt,
  isCreate,
  isReturn,
  isWarehouse,
  maDt,
  setMaDt,
  tenDt,
  setTenDt,
  diaChi,
  setDiaChi,
  setOngBa,
  maBp,
  setMaBp,
  tenBp,
  setTenBp,
  maXe,
  setMaXe,
  tenXe,
  setTenXe,
  setHanTt,
  setMaDtGtGt,
  setMaVm,
  maDtError,
  setMaDtError,
  setDebtInfo,
  setDebtDialog,
  maDtRef,
  maDtValueRef,
  committedMaDtRef,
  lastWarnedMaDtRef,
}: UseVoucherCustomerParams) {
  // Tự động lookup thông tin Ông/Bà, Địa chỉ, Bộ phận, Ma_Vm từ DmDt khi có maDt ban đầu.
  useEffect(() => {
    const cleanDt = (voucher?.ma_dt || maDt || "").trim().toUpperCase();
    if (!cleanDt) {
      setMaVm("");
      return;
    }
    let cancelled = false;
    const enrichFromMaDt = async () => {
      await initCustomerIndex();
      const cust = getCustomer(cleanDt);
      if (cancelled || !cust) return;
      if ((maDtRef.current || "").trim().toUpperCase() !== cleanDt) return;
      setMaVm(cust.ma_vm || "");
      if (isCreate) {
        if (cust.ten_dt) setTenDt(cust.ten_dt);
        const resolvedOngBa = cust.ong_ba || cust.doi_tac || cust.ten_dt || "";
        if (resolvedOngBa) setOngBa(clampField(resolvedOngBa, 64));
        if (cust.dia_chi !== undefined && !diaChi)
          setDiaChi(clampField(cust.dia_chi, 64));
        if (cust.ma_bp) setMaBp(cust.ma_bp);
        if (cust.ten_bp) setTenBp(cust.ten_bp);
        if (cust.ms_thue) setMaDtGtGt(cust.ms_thue);
      } else {
        if (cust.ten_dt) setTenDt((prev) => prev || cust.ten_dt || "");
        const resolvedOngBa = cust.ong_ba || cust.doi_tac || cust.ten_dt || "";
        if (resolvedOngBa)
          setOngBa((prev) => prev || clampField(resolvedOngBa, 64));
        if (cust.dia_chi)
          setDiaChi((prev) => prev || clampField(cust.dia_chi, 64));
        if (cust.ma_bp) setMaBp((prev) => prev || cust.ma_bp || "");
        if (cust.ten_bp) setTenBp((prev) => prev || cust.ten_bp || "");
        if (cust.ms_thue) setMaDtGtGt((prev) => prev || cust.ms_thue || "");
      }
    };
    void enrichFromMaDt();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voucher?.stt]);

  // Nếu đã có maBp nhưng tenBp đang trống -> lookup DmBp
  useEffect(() => {
    if (!maBp || !maBp.trim()) {
      setTenBp("");
      return;
    }
    if (tenBp && tenBp.trim()) return;
    let cancelled = false;
    void initCatalogCache().then(() => {
      if (cancelled) return;
      const bp = getBoPhan(maBp);
      if (bp && bp.ten_bp) setTenBp(bp.ten_bp);
    });
    return () => {
      cancelled = true;
    };
  }, [maBp, tenBp, setTenBp]);

  // Nếu đã có maXe nhưng tenXe đang trống -> lookup DmXe
  useEffect(() => {
    if (!maXe || !maXe.trim()) {
      setTenXe("");
      return;
    }
    if (tenXe && tenXe.trim()) return;
    let cancelled = false;
    void initCatalogCache().then(() => {
      if (cancelled) return;
      const xe = getXe(maXe);
      if (xe && xe.ten_xe) setTenXe(xe.ten_xe);
    });
    return () => {
      cancelled = true;
    };
  }, [maXe, tenXe, setTenXe]);

  // Nạp thông tin công nợ khách hàng với SWR
  const loadDebtInfo = useCallback(
    async (dt: string, showWarningDialog: boolean = false) => {
      if (isWarehouse) {
        setDebtInfo(null);
        return;
      }
      const cleanDt = dt.trim().toUpperCase();
      if (!cleanDt) {
        setDebtInfo(null);
        return;
      }
      const excludeStt = !isCreate && voucherStt ? voucherStt.trim() : "";
      const cacheKey = excludeStt
        ? `debt:${cleanDt}:${excludeStt}`
        : `debt:${cleanDt}`;

      const parseDebt = (d: any): DebtInfoSummary => ({
        du_no: d.du_no ?? 0,
        du_co: d.du_co ?? 0,
        du_cuoi: d.du_cuoi ?? 0,
        du_cuoi_kiem_tra: d.du_cuoi_kiem_tra ?? d.du_cuoi ?? 0,
        gioi_han: d.gioi_han ?? 0,
        toi_han: d.toi_han ?? 0,
        is_over_limit: !!d.is_over_limit,
        is_near_limit: !!d.is_near_limit,
        status_message: d.status_message ?? "",
        ma_nh_dt: d.ma_nh_dt ?? "",
        ten_nh_dt: d.ten_nh_dt ?? "",
        is_group_limit: !!d.is_group_limit,
      });

      const cached = peek<any>(cacheKey) || peek<any>(`debt:${cleanDt}`);
      if (cached?.success && cached.data) {
        setDebtInfo(parseDebt(cached.data));
      }

      try {
        const sttQuery = excludeStt
          ? `&stt=${encodeURIComponent(excludeStt)}`
          : "";
        const data = await cachedFetch<any>(
          cacheKey,
          `/api/debt/customer?ma_dt=${encodeURIComponent(cleanDt)}${sttQuery}`,
          { ttl: 15_000 },
        );
        if (data?.success && data.data) {
          if (maDtValueRef.current.trim().toUpperCase() !== cleanDt) return;
          const nextDebt = parseDebt(data.data);
          setDebtInfo(nextDebt);

          if (showWarningDialog) {
            const fmt = (n: number) => formatCurrency(n, "VND");
            const groupLabel =
              nextDebt.is_group_limit && nextDebt.ma_nh_dt
                ? `${nextDebt.ma_nh_dt}${nextDebt.ten_nh_dt ? ` - ${nextDebt.ten_nh_dt}` : ""}`
                : "";
            const extraCheckLine =
              excludeStt &&
              nextDebt.du_cuoi_kiem_tra !== undefined &&
              nextDebt.du_cuoi_kiem_tra !== nextDebt.du_cuoi
                ? `Dư nợ kiểm tra (trừ đơn đang mở): ${fmt(nextDebt.du_cuoi_kiem_tra)}\n`
                : "";
            if (nextDebt.is_over_limit) {
              setDebtDialog({
                title: groupLabel
                  ? "Vượt quá hạn mức nợ nhóm"
                  : "Vượt quá hạn mức nợ",
                tone: "danger",
                message: groupLabel
                  ? `Khách hàng ${cleanDt} (thuộc nhóm ${groupLabel}) vượt quá hạn mức nợ nhóm cho phép!\n\n` +
                    `Tổng dư nợ nhóm hiện tại: ${fmt(nextDebt.du_cuoi)}\n` +
                    extraCheckLine +
                    `Giới hạn nợ nhóm: ${fmt(nextDebt.gioi_han)}\n\n` +
                    `Vui lòng kiểm tra lại trước khi lưu chứng từ.`
                  : `Khách hàng ${cleanDt} vượt quá hạn mức nợ cho phép!\n\n` +
                    `Dư nợ hiện tại: ${fmt(nextDebt.du_cuoi)}\n` +
                    extraCheckLine +
                    `Giới hạn nợ: ${fmt(nextDebt.gioi_han)}\n\n` +
                    `Vui lòng kiểm tra lại trước khi lưu chứng từ.`,
              });
            } else if (nextDebt.is_near_limit) {
              setDebtDialog({
                title: groupLabel
                  ? "Đến hạn mức thanh toán nhóm"
                  : "Đến hạn mức thanh toán",
                tone: "warning",
                message: groupLabel
                  ? `Khách hàng ${cleanDt} (thuộc nhóm ${groupLabel}) đã chạm ngưỡng cảnh báo thanh toán của nhóm.\n\n` +
                    `Tổng dư nợ nhóm hiện tại: ${fmt(nextDebt.du_cuoi)}\n` +
                    extraCheckLine +
                    `Ngưỡng cảnh báo nhóm: ${fmt(nextDebt.toi_han)}`
                  : `Khách hàng ${cleanDt} đã chạm ngưỡng cảnh báo thanh toán.\n\n` +
                    `Dư nợ hiện tại: ${fmt(nextDebt.du_cuoi)}\n` +
                    extraCheckLine +
                    `Ngưỡng cảnh báo: ${fmt(nextDebt.toi_han)}`,
              });
            }
          }
        }
      } catch {
        if (!cached?.success) setDebtInfo(null);
      }
    },
    [isWarehouse, isCreate, voucherStt, maDtValueRef, setDebtInfo, setDebtDialog],
  );

  useEffect(() => {
    const cleanDt = (voucher?.ma_dt || maDt || "").trim();
    if (cleanDt) {
      void loadDebtInfo(cleanDt, false);
    } else {
      setDebtInfo(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voucher?.stt, voucherStt, isCreate, isWarehouse]);

  const handleSelectCustomer = useCallback(
    async (selectedCode: string) => {
      const raw = selectedCode.trim().toUpperCase();
      if (!raw) {
        setMaDtError(null);
        setDebtInfo(null);
        committedMaDtRef.current = "";
        lastWarnedMaDtRef.current = "";
        return;
      }
      if (committedMaDtRef.current === raw) {
        return;
      }
      committedMaDtRef.current = raw;

      await initCustomerIndex();
      const cust = getCustomer(raw);
      if (maDtValueRef.current.trim().toUpperCase() !== raw) return;
      if (cust && cust.ma_dt) {
        const realCode = cust.ma_dt.trim().toUpperCase();
        committedMaDtRef.current = realCode;
        lastWarnedMaDtRef.current = "";
        maDtValueRef.current = realCode;
        setMaDt(realCode);
        setMaDtError(null);
        setTenDt(cust.ten_dt || "");
        setOngBa(clampField(cust.ong_ba || cust.doi_tac || cust.ten_dt, 64));
        setDiaChi(clampField(cust.dia_chi, 64));
        setMaBp(cust.ma_bp || "");
        setTenBp(cust.ten_bp || "");
        if (cust.han_tt !== undefined) setHanTt(cust.han_tt);
        if (cust.ma_xe && !maXe) {
          setMaXe(cust.ma_xe);
          setTenXe("");
        }
        setMaDtGtGt(cust.ms_thue || "");
        setMaVm(cust.ma_vm || "");
        void loadDebtInfo(realCode, !isReturn);
      } else {
        committedMaDtRef.current = "";
        setMaDt(raw);
        setDebtInfo(null);
        const errMsg = `Mã khách hàng "${raw}" không tồn tại trong danh mục. Vui lòng chọn từ danh sách.`;
        setMaDtError(errMsg);
        if (lastWarnedMaDtRef.current !== raw) {
          lastWarnedMaDtRef.current = raw;
          setDebtDialog({
            title: "Không tìm thấy mã khách hàng",
            tone: "danger",
            message: errMsg,
            focusTarget: "maDt",
          });
        }
      }
    },
    [
      committedMaDtRef,
      lastWarnedMaDtRef,
      maDtValueRef,
      maXe,
      isReturn,
      loadDebtInfo,
      setDebtDialog,
      setDebtInfo,
      setDiaChi,
      setHanTt,
      setMaBp,
      setMaDt,
      setMaDtError,
      setMaDtGtGt,
      setMaVm,
      setMaXe,
      setOngBa,
      setTenBp,
      setTenDt,
      setTenXe,
    ],
  );

  const handleSelectXe = useCallback(
    async (selectedMaXe: string, hintTenXe?: string) => {
      const cleanXe = (selectedMaXe || "").trim().toUpperCase();
      if (!cleanXe) {
        setMaXe("");
        setTenXe("");
        return;
      }
      if (hintTenXe) {
        setMaXe(cleanXe);
        setTenXe(hintTenXe);
        return;
      }
      await initCatalogCache();
      const cached = getXe(cleanXe);
      if (cached) {
        setMaXe(cached.ma_xe);
        setTenXe(cached.ten_xe || "");
        return;
      }
      const first = searchXe(cleanXe)[0];
      if (first) {
        setMaXe(first.value);
        setTenXe(first.hint || "");
        return;
      }
      setMaXe("");
      setTenXe("");
    },
    [setMaXe, setTenXe],
  );

  const fetchXeOptionsLocal = useCallback(
    async (query: string): Promise<AutocompleteOption[]> => {
      await initCatalogCache();
      return searchXe(query);
    },
    [],
  );

  const fetchTaiKhoanOptionsLocal = useCallback(
    async (query: string): Promise<AutocompleteOption[]> => {
      await initCatalogCache();
      return searchTaiKhoan(query);
    },
    [],
  );

  const fetchKhachHangOptionsLocal = useCallback(
    async (query: string): Promise<AutocompleteOption[]> => {
      await initCustomerIndex();
      return searchCustomers(query);
    },
    [],
  );

  const openValidatedDebtDialog = useCallback(
    (opener?: (maDt: string) => void) => {
      if (!opener) return;
      const candidate = (maDtValueRef.current || maDt || "")
        .trim()
        .toUpperCase();
      if (!candidate || maDtError) {
        opener("");
        return;
      }
      void (async () => {
        await initCustomerIndex();
        const valid = isCustomerIndexReady()
          ? Boolean(getCustomer(candidate))
          : Boolean(tenDt.trim());
        opener(valid ? candidate : "");
      })();
    },
    [maDt, maDtError, tenDt, maDtValueRef],
  );

  return {
    loadDebtInfo,
    handleSelectCustomer,
    handleSelectXe,
    fetchXeOptionsLocal,
    fetchTaiKhoanOptionsLocal,
    fetchKhachHangOptionsLocal,
    openValidatedDebtDialog,
  };
}
