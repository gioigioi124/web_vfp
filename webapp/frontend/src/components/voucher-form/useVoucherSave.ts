import { useCallback, useState } from "react";
import { VoucherDetail, VoucherFullDetail } from "../../types/voucher";
import { DetailGridHandle } from "../DetailGrid";
import { calcVoucherTotals } from "../../lib/calc";
import {
  getCustomer,
  initCustomerIndex,
  isCustomerIndexReady,
} from "../../lib/customerIndex";
import {
  CURRENT_USER,
  DebtDialogState,
  InvalidVoucherField,
} from "./types";

interface UseVoucherSaveParams {
  voucher?: VoucherFullDetail | null;
  voucherStt: string;
  voucherCreator: string;
  isCreate: boolean;
  isReturn: boolean;
  isWarehouse: boolean;
  isDifferentCreator: boolean;
  apiDbMode: "sales" | "warehouse";
  effectiveMaCt: "X1" | "N5";
  fixedTt: "C" | "K";
  ngayCt: string;
  soCt: string;
  setSoCt: (v: string) => void;
  maDt: string;
  maDtError: string | null;
  setMaDtError: (v: string | null) => void;
  tenDt: string;
  ongBa: string;
  diaChi: string;
  dienGiai0: string;
  maBp: string;
  tenBp: string;
  maXe: string;
  tenXe: string;
  hanTt: number;
  tyGia: number;
  maTte: string;
  maNx: string;
  tk2: string;
  tk3: string;
  thueGtgt: number;
  loaiCk: string;
  maDtGtGt: string;
  itemsLatestRef: React.MutableRefObject<VoucherDetail[]>;
  userEditedSoCtRef: React.MutableRefObject<boolean>;
  autoSuggestedSoCtRef: React.MutableRefObject<string>;
  lastWarnedMaDtRef: React.MutableRefObject<string>;
  ngayCtInputRef: React.RefObject<HTMLInputElement | null>;
  maDtInputRef: React.RefObject<HTMLInputElement | null>;
  detailGridRef: React.RefObject<DetailGridHandle | null>;
  setActiveRowIndex: React.Dispatch<React.SetStateAction<number>>;
  setErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setInvalidField: React.Dispatch<React.SetStateAction<InvalidVoucherField>>;
  setDebtDialog: React.Dispatch<React.SetStateAction<DebtDialogState | null>>;
  clearDraft: () => void;
  currentSnapshot: string;
  savedSnapshotRef: React.MutableRefObject<string>;
  onSaveSuccess?: (stt: string, savedVoucher?: VoucherFullDetail) => void;
}

/**
 * Kiểm tra hợp lệ và gửi API POST/PUT lưu chứng từ bán hàng / phiếu kho.
 */
export function useVoucherSave(params: UseVoucherSaveParams) {
  const [saving, setSaving] = useState<boolean>(false);

  const handleSave = useCallback(
    async (bypassChecks: boolean = false) => {
      const {
        voucher,
        voucherStt,
        voucherCreator,
        isCreate,
        isReturn,
        isWarehouse,
        isDifferentCreator,
        apiDbMode,
        effectiveMaCt,
        fixedTt,
        ngayCt,
        soCt,
        setSoCt,
        maDt,
        maDtError,
        setMaDtError,
        tenDt,
        ongBa,
        diaChi,
        dienGiai0,
        maBp,
        tenBp,
        maXe,
        tenXe,
        hanTt,
        tyGia,
        maTte,
        maNx,
        tk2,
        tk3,
        thueGtgt,
        loaiCk,
        maDtGtGt,
        itemsLatestRef,
        userEditedSoCtRef,
        autoSuggestedSoCtRef,
        lastWarnedMaDtRef,
        ngayCtInputRef,
        maDtInputRef,
        detailGridRef,
        setActiveRowIndex,
        setErrorMessage,
        setInvalidField,
        setDebtDialog,
        clearDraft,
        currentSnapshot,
        savedSnapshotRef,
        onSaveSuccess,
      } = params;

      if (saving) return;
      if (isDifferentCreator && !bypassChecks) {
        setDebtDialog({
          title: "Không thể lưu phiếu của người khác",
          tone: "danger",
          focusTarget: "none",
          message: voucher
            ? `Phiếu này do "${voucherCreator || "(không rõ)"}" lập, không phải phiếu của ${CURRENT_USER}.\n\n` +
              `Không thể lưu bằng chế độ thường. Vui lòng nhấn Shift + Enter nếu muốn lưu (bỏ qua kiểm tra người lập và công nợ).`
            : "Đang tải thông tin người lập phiếu, vui lòng thử lại sau giây lát.",
        });
        return;
      }
      setErrorMessage(null);
      setInvalidField(null);

      if (!maDt.trim()) {
        setInvalidField("maDt");
        setErrorMessage("Vui lòng chọn Mã khách hàng / Đối tượng.");
        maDtInputRef.current?.focus();
        maDtInputRef.current?.select();
        return;
      }
      const cleanMaDt = maDt.trim().toUpperCase();
      await initCustomerIndex();
      if (maDtError || (isCustomerIndexReady() && !getCustomer(cleanMaDt))) {
        const errMsg =
          maDtError ||
          `Mã khách hàng "${cleanMaDt}" không tồn tại trong danh mục. Vui lòng chọn từ danh sách.`;
        setInvalidField("maDt");
        setMaDtError(errMsg);
        lastWarnedMaDtRef.current = cleanMaDt;
        setDebtDialog({
          title: "Không tìm thấy mã khách hàng",
          tone: "danger",
          message: errMsg,
          focusTarget: "maDt",
        });
        return;
      }
      if (!ngayCt.trim()) {
        setInvalidField("ngayCt");
        setErrorMessage("Vui lòng nhập Ngày hạch toán.");
        ngayCtInputRef.current?.focus();
        return;
      }
      if (!maNx.trim()) {
        setInvalidField("maNx");
        setErrorMessage("Vui lòng nhập Mã nhập xuất.");
        return;
      }

      const latestItems = itemsLatestRef.current;
      const validItems = latestItems.filter((it) => Boolean(it.ma_vt?.trim()));
      if (validItems.length === 0) {
        setInvalidField("items");
        setErrorMessage(
          "Chứng từ phải có ít nhất 1 dòng mặt hàng với Mã vật tư hợp lệ.",
        );
        setActiveRowIndex(0);
        detailGridRef.current?.focusMaVt(0);
        return;
      }

      for (let i = 0; i < validItems.length; i++) {
        const it = validItems[i];
        const origIdx = latestItems.indexOf(it);
        const focusIdx = origIdx >= 0 ? origIdx : i;
        if (!it.ma_kho?.trim()) {
          setInvalidField("items");
          setErrorMessage(`Dòng ${i + 1}: Chưa nhập Mã kho.`);
          setActiveRowIndex(focusIdx);
          detailGridRef.current?.focusMaVt(focusIdx);
          return;
        }
        if (Number(it.so_tam ?? 0) <= 0) {
          setInvalidField("items");
          setErrorMessage(`Dòng ${i + 1}: Số tấm phải lớn hơn 0.`);
          setActiveRowIndex(focusIdx);
          detailGridRef.current?.focusMaVt(focusIdx);
          return;
        }
        if (Number(it.so_luong9 ?? 0) <= 0) {
          setInvalidField("items");
          setErrorMessage(`Dòng ${i + 1}: Số lượng phải lớn hơn 0.`);
          setActiveRowIndex(focusIdx);
          detailGridRef.current?.focusMaVt(focusIdx);
          return;
        }
      }

      const saveTotals = calcVoucherTotals(validItems, tyGia, thueGtgt, loaiCk);

      setSaving(true);
      try {
        const currentSoCt = soCt.trim().toUpperCase();
        const origSoCt = (voucher?.so_ct || "").trim().toUpperCase();
        const isCustomSoCt =
          Boolean(currentSoCt) &&
          (isCreate
            ? userEditedSoCtRef.current ||
              (Boolean(autoSuggestedSoCtRef.current) &&
                currentSoCt !== autoSuggestedSoCtRef.current)
            : currentSoCt !== origSoCt);

        const normalizedItems: VoucherDetail[] = validItems.map((it) => ({
          ...it,
          ma_vt: (it.ma_vt || "").trim().toUpperCase(),
          ma_kho: (it.ma_kho || "K0101").trim().toUpperCase(),
          tk:
            it.tk ||
            (isReturn ? (isWarehouse ? "155" : "1561") : isWarehouse ? "6322" : "632"),
          tk_du:
            it.tk_du ||
            (isReturn ? (isWarehouse ? "6322" : "632") : isWarehouse ? "155" : "1561"),
          tk_du2: it.tk_du2 || (isReturn ? "5212" : isWarehouse ? "5112" : "5111"),
          tk_du4: it.tk_du4 || "521",
          gia_tb_tt: fixedTt,
        }));

        const payload = {
          ma_dvcs: "S1",
          ma_ct: effectiveMaCt,
          nh_ct: isReturn ? "1" : "2",
          ma_tte: maTte,
          ty_gia: tyGia,
          ngay_ct: ngayCt,
          so_ct: currentSoCt,
          ma_dt: cleanMaDt,
          ten_dt: tenDt,
          ong_ba: ongBa,
          dia_chi: diaChi,
          dien_giai0: dienGiai0,
          ma_bp: maBp,
          ma_xe: maXe.trim().toUpperCase(),
          han_tt: hanTt,
          ma_nx: maNx,
          tk2,
          tk3,
          thue_gtgt: thueGtgt,
          loai_ck: loaiCk,
          ma_dtgtgt: maDtGtGt,
          ttien_nt: saveTotals.ttien_nt,
          ttien_nt4: saveTotals.ttien_nt4,
          ttien_nt2: saveTotals.ttien_nt2,
          ttien_nt3: saveTotals.ttien_nt3,
          ttien_nt0: saveTotals.ttien_nt0,
          ttien: saveTotals.ttien,
          ttien4: saveTotals.ttien4,
          ttien2: saveTotals.ttien2,
          ttien3: saveTotals.ttien3,
          ttien0: saveTotals.ttien0,
          user_name: isCreate ? CURRENT_USER : (voucher?.user_name ?? ""),
          skip_debt_check: bypassChecks || isReturn,
          custom_so_ct: isCustomSoCt,
          items: normalizedItems,
        };

        const url = isCreate
          ? `/api/vouchers?db_mode=${encodeURIComponent(apiDbMode)}`
          : `/api/vouchers/${encodeURIComponent(voucherStt)}?db_mode=${encodeURIComponent(apiDbMode)}`;
        const method = isCreate ? "POST" : "PUT";

        const res = await fetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          const msg =
            data?.detail?.message || data?.message || "Lỗi khi lưu chứng từ.";
          if (/hạn mức nợ|gioi han no|vượt quá hạn mức/i.test(msg)) {
            setDebtDialog({
              title: /hạn mức nợ nhóm|thuộc nhóm/i.test(msg)
                ? "Vượt quá hạn mức nợ nhóm"
                : "Vượt quá hạn mức nợ",
              tone: "danger",
              message: msg,
            });
          } else {
            setErrorMessage(msg);
          }
          return;
        }

        const savedStt: string = data.data?.stt || voucherStt;
        const savedSoCt: string = data.data?.so_ct || currentSoCt;
        if (savedSoCt) {
          setSoCt(savedSoCt);
        }
        clearDraft();
        savedSnapshotRef.current = currentSnapshot;

        if (onSaveSuccess && savedStt) {
          const savedVoucher: VoucherFullDetail = {
            stt: savedStt,
            ma_dvcs: "S1",
            ma_ct: payload.ma_ct,
            nh_ct: payload.nh_ct,
            ma_tte: payload.ma_tte,
            ty_gia: payload.ty_gia,
            ngay_ct: payload.ngay_ct,
            ngay_ps: payload.ngay_ct,
            so_ct: savedSoCt,
            ma_dt: payload.ma_dt,
            ten_dt: payload.ten_dt,
            ong_ba: payload.ong_ba,
            dia_chi: payload.dia_chi,
            dien_giai0: payload.dien_giai0,
            ma_bp: payload.ma_bp,
            ten_bp: tenBp,
            ma_xe: payload.ma_xe,
            ten_xe: tenXe,
            han_tt: payload.han_tt,
            ma_nx: payload.ma_nx,
            tk2: payload.tk2,
            tk3: payload.tk3,
            thue_gtgt: payload.thue_gtgt,
            loai_ck: payload.loai_ck,
            ma_dtgtgt: payload.ma_dtgtgt,
            ttien_nt: isWarehouse ? 0 : payload.ttien_nt,
            ttien_nt4: isWarehouse ? 0 : payload.ttien_nt4,
            ttien_nt2: isWarehouse ? 0 : payload.ttien_nt2,
            ttien_nt3: isWarehouse ? 0 : payload.ttien_nt3,
            ttien_nt0: isWarehouse ? 0 : payload.ttien_nt0,
            ttien: isWarehouse ? 0 : payload.ttien,
            ttien4: isWarehouse ? 0 : payload.ttien4,
            ttien2: isWarehouse ? 0 : payload.ttien2,
            ttien3: isWarehouse ? 0 : payload.ttien3,
            ttien0: isWarehouse ? 0 : payload.ttien0,
            confirmed: true,
            posted: false,
            printed: voucher?.printed ?? false,
            user_name: payload.user_name || CURRENT_USER,
            picked_up: isCreate ? false : Boolean(voucher?.picked_up),
            items: normalizedItems.map((it) => ({ ...it, stt: savedStt })),
          };
          onSaveSuccess(savedStt, savedVoucher);
        }
      } catch (err: any) {
        setErrorMessage(err.message || "Lỗi mạng hoặc máy chủ không phản hồi.");
      } finally {
        setSaving(false);
      }
    },
    [saving, params],
  );

  return { saving, handleSave };
}
