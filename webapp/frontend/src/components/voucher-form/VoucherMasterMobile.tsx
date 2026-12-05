import React, { useState } from "react";
import { ChevronDown, ChevronUp, CreditCard, FileText } from "lucide-react";
import { formatCurrency, formatDate } from "../../lib/format";
import { Autocomplete } from "../ui/Autocomplete";
import { CUSTOMER_AUTOCOMPLETE_PROPS } from "../../lib/customerIndex";
import { clampField } from "./types";
import type { VoucherMasterSectionProps } from "./VoucherMasterSection";

const READONLY_FIELD =
  "erp-input w-full font-mono text-neutral-800 bg-neutral-100 border-neutral-200 cursor-text select-text";
const DISABLED_LOOKUP_FIELD =
  "erp-input w-full text-xs py-0.5 bg-neutral-100 text-neutral-700 border-neutral-200 cursor-text select-text";

export const VoucherMasterMobile: React.FC<VoucherMasterSectionProps> = ({
  isWarehouse,
  isReturn = false,
  isEditable,
  invalidField,
  setInvalidField,
  ngayCt,
  setNgayCt,
  soCt,
  setSoCt,
  maVm,
  debtInfo,
  isOverDebtLimit,
  maDt,
  setMaDt,
  maDtError,
  setMaDtError,
  tenDt,
  setTenDt,
  diaChi,
  ongBa,
  maBp,
  tenBp,
  dienGiai0,
  setDienGiai0,
  maXe,
  setMaXe,
  tenXe,
  maNx,
  tk2,
  ngayCtInputRef,
  soCtInputRef,
  maDtInputRef,
  tenDtInputRef,
  dienGiaiInputRef,
  maXeInputRef,
  pickupBtnRef,
  autoSuggestedSoCtRef,
  userEditedSoCtRef,
  maDtValueRef,
  committedMaDtRef,
  lastWarnedMaDtRef,
  tenDtEditedRef,
  onViewDebt,
  openDebtLedger,
  onOpenPickup,
  handleSelectCustomer,
  handleSelectXe,
  fetchKhachHangOptionsLocal,
  fetchXeOptionsLocal,
}) => {
  const [showExtraFields, setShowExtraFields] = useState(false);

  return (
    <section
      className="bg-neutral-50/90 border-b border-neutral-200 px-3 py-2.5 shrink-0 space-y-2"
      data-purpose="master-form"
    >
      {/* Ngày + Số phiếu */}
      <div className="grid grid-cols-2 gap-2">
        <div className="min-w-0">
          <label className="block text-[11px] font-bold text-neutral-700 mb-0.5">
            Ngày chứng từ
          </label>
          {isEditable ? (
            <input
              ref={ngayCtInputRef}
              type="date"
              className={`erp-input w-full h-8 font-mono font-semibold ${
                invalidField === "ngayCt" ? "erp-input-danger" : ""
              }`}
              value={ngayCt}
              onChange={(e) => {
                setNgayCt(e.target.value);
                if (invalidField === "ngayCt") setInvalidField(null);
              }}
            />
          ) : (
            <input
              className={READONLY_FIELD + " h-8"}
              value={formatDate(ngayCt)}
              readOnly
            />
          )}
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-bold text-neutral-700 mb-0.5">
            Số phiếu
          </label>
          {isEditable ? (
            <input
              ref={soCtInputRef}
              className="erp-input w-full h-8 font-mono font-bold text-primary-700 bg-white border-primary-300 uppercase"
              value={soCt}
              onChange={(e) => {
                const val = e.target.value;
                setSoCt(val);
                const clean = val.trim().toUpperCase();
                userEditedSoCtRef.current =
                  Boolean(clean) && clean !== autoSuggestedSoCtRef.current;
              }}
              placeholder="Tự động"
            />
          ) : (
            <input
              className="erp-input w-full h-8 font-mono font-bold text-primary-700 bg-neutral-100 border-neutral-200 uppercase"
              value={soCt || "—"}
              readOnly
            />
          )}
        </div>
      </div>

      {/* Đối tượng */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold text-neutral-700">
            Đối tượng (Khách hàng)
          </label>
          <div className="flex items-center gap-1.5 text-[11px]">
            {maVm && (
              <span className="font-mono font-bold text-green-700 bg-green-50 px-1.5 py-0.5 rounded">
                KV: {maVm}
              </span>
            )}
            {!isWarehouse && debtInfo && (
              <button
                type="button"
                onClick={onViewDebt ? openDebtLedger : undefined}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded ${
                  debtInfo.is_over_limit
                    ? "bg-danger-50 text-danger-700 font-bold"
                    : "bg-neutral-100 text-neutral-700 font-medium"
                }`}
              >
                <CreditCard className="w-3 h-3" />
                <span className="font-mono">{formatCurrency(debtInfo.du_cuoi)}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2">
          <div className="col-span-5 min-w-0">
            {isEditable ? (
              <Autocomplete
                inputRef={maDtInputRef}
                selectOnFocus
                value={maDt}
                onChange={(val) => {
                  maDtValueRef.current = val;
                  committedMaDtRef.current = "";
                  lastWarnedMaDtRef.current = "";
                  setMaDt(val);
                  if (maDtError) setMaDtError(null);
                  if (invalidField === "maDt") setInvalidField(null);
                }}
                onSelect={(opt) => {
                  maDtValueRef.current = opt.value;
                  lastWarnedMaDtRef.current = "";
                  if (invalidField === "maDt") setInvalidField(null);
                  void handleSelectCustomer(opt.value);
                }}
                onBlur={() => {
                  const v = maDtValueRef.current.trim();
                  const upper = v.toUpperCase();
                  if (
                    v &&
                    upper !== committedMaDtRef.current &&
                    upper !== lastWarnedMaDtRef.current
                  ) {
                    void handleSelectCustomer(v);
                  }
                }}
                fetcher={fetchKhachHangOptionsLocal}
                placeholder="Mã KH..."
                {...CUSTOMER_AUTOCOMPLETE_PROPS}
                className={`h-8 font-mono font-bold uppercase ${
                  maDtError || isOverDebtLimit || invalidField === "maDt"
                    ? "erp-input-danger"
                    : "text-primary-800"
                }`}
              />
            ) : (
              <input
                className={`${DISABLED_LOOKUP_FIELD} h-8 font-mono font-bold`}
                value={maDt}
                readOnly
              />
            )}
          </div>
          <div className="col-span-7 min-w-0">
            {isEditable ? (
              <input
                ref={tenDtInputRef}
                className={`erp-input w-full h-8 font-semibold text-neutral-800 bg-white border-neutral-300 ${
                  isOverDebtLimit ? "erp-input-danger" : ""
                }`}
                value={tenDt || ""}
                onChange={(e) => {
                  tenDtEditedRef.current = true;
                  setTenDt(e.target.value);
                }}
                placeholder="Tên khách hàng"
              />
            ) : (
              <input
                className={`${DISABLED_LOOKUP_FIELD} h-8 font-semibold text-neutral-800`}
                value={tenDt || ""}
                readOnly
              />
            )}
          </div>
        </div>
      </div>

      {/* Diễn giải + Nút Chọn phiếu xuất */}
      <div className="flex items-center gap-2 min-w-0">
        <input
          ref={dienGiaiInputRef}
          maxLength={128}
          className={`erp-input flex-1 min-w-0 h-8 font-medium text-neutral-800 ${
            isEditable
              ? "bg-white border-neutral-300"
              : "bg-neutral-100 border-neutral-200"
          }`}
          value={dienGiai0 || ""}
          onChange={(e) => setDienGiai0(clampField(e.target.value, 128))}
          placeholder="Diễn giải..."
          readOnly={!isEditable}
        />
        {!isWarehouse && isEditable && onOpenPickup && (
          <button
            ref={pickupBtnRef}
            type="button"
            onClick={() => onOpenPickup(maDt, ngayCt)}
            className="inline-flex items-center gap-1 px-2.5 h-8 rounded bg-secondary-50 text-secondary-700 border border-secondary-300 font-semibold text-xs whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isReturn ? "Nhập lại" : "Phiếu xuất"}</span>
          </button>
        )}
      </div>

      {/* Collapsible Secondary Fields */}
      <div>
        <button
          type="button"
          onClick={() => setShowExtraFields((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700"
        >
          {showExtraFields ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
          <span>
            {showExtraFields
              ? "Ẩn thông tin phụ"
              : "Thông tin thêm (Địa chỉ, Xe, Bộ phận, Định khoản)"}
          </span>
        </button>

        {showExtraFields && (
          <div className="mt-2 pt-2 border-t border-neutral-200 grid grid-cols-1 gap-2 text-xs">
            <div>
              <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                Địa chỉ
              </label>
              <input className={DISABLED_LOOKUP_FIELD + " h-8"} value={diaChi || ""} readOnly />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                  Ông/Bà
                </label>
                <input className={DISABLED_LOOKUP_FIELD + " h-8"} value={ongBa || ""} readOnly />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                  Bộ phận
                </label>
                <input
                  className={DISABLED_LOOKUP_FIELD + " h-8"}
                  value={[maBp, tenBp].filter(Boolean).join(" · ")}
                  readOnly
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                  Xe
                </label>
                {isEditable ? (
                  <Autocomplete
                    inputRef={maXeInputRef}
                    selectOnFocus
                    value={maXe || ""}
                    onChange={(val) => setMaXe(val)}
                    onSelect={(opt) => void handleSelectXe(opt.value, opt.hint)}
                    onBlur={() => void handleSelectXe(maXe)}
                    fetcher={fetchXeOptionsLocal}
                    openOnTypeOnly
                    debounceMs={30}
                    maxResults={30}
                    placeholder="Mã xe..."
                    className="h-8 font-mono font-semibold uppercase"
                  />
                ) : (
                  <input className={DISABLED_LOOKUP_FIELD + " h-8 font-mono"} value={maXe || ""} readOnly />
                )}
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-neutral-500 mb-0.5">
                  Tên xe
                </label>
                <input className={DISABLED_LOOKUP_FIELD + " h-8"} value={tenXe || ""} readOnly />
              </div>
            </div>
            {!isWarehouse && (
              <div className="flex items-center gap-3 pt-1 text-[11px] text-neutral-600">
                <span>
                  Mã NX: <strong className="font-mono text-neutral-900">{maNx}</strong>
                </span>
                <span>
                  {isReturn ? "TK Có" : "TK Nợ"}:{" "}
                  <strong className="font-mono text-primary-900">{tk2}</strong>
                </span>
                {debtInfo && (
                  <span>
                    Giới hạn: <strong className="font-mono">{formatCurrency(debtInfo.gioi_han)}</strong>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
