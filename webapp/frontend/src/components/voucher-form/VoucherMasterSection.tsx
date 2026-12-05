import React from "react";
import { useIsMobile } from "../../hooks/useViewport";
import { AutocompleteOption } from "../ui/Autocomplete";
import { DebtInfoSummary, InvalidVoucherField } from "./types";
import { VoucherMasterDesktop } from "./VoucherMasterDesktop";
import { VoucherMasterMobile } from "./VoucherMasterMobile";

export interface VoucherMasterSectionProps {
  isWarehouse: boolean;
  isReturn?: boolean;
  isEditable: boolean;
  invalidField: InvalidVoucherField;
  setInvalidField: React.Dispatch<React.SetStateAction<InvalidVoucherField>>;
  ngayCt: string;
  setNgayCt: (val: string) => void;
  soCt: string;
  setSoCt: (val: string) => void;
  maVm: string;
  debtInfo: DebtInfoSummary | null;
  isOverDebtLimit: boolean;
  maDt: string;
  setMaDt: (val: string) => void;
  maDtError: string | null;
  setMaDtError: (val: string | null) => void;
  tenDt: string;
  setTenDt: (val: string) => void;
  diaChi: string;
  ongBa: string;
  maBp: string;
  tenBp: string;
  dienGiai0: string;
  setDienGiai0: (val: string) => void;
  fallbackDienGiai: string;
  maXe: string;
  setMaXe: (val: string) => void;
  tenXe: string;
  maNx: string;
  tk2: string;
  // Refs
  ngayCtInputRef: React.MutableRefObject<HTMLInputElement | null>;
  soCtInputRef: React.MutableRefObject<HTMLInputElement | null>;
  maDtInputRef: React.MutableRefObject<HTMLInputElement | null>;
  tenDtInputRef: React.MutableRefObject<HTMLInputElement | null>;
  dienGiaiInputRef: React.MutableRefObject<HTMLInputElement | null>;
  maXeInputRef: React.MutableRefObject<HTMLInputElement | null>;
  pickupBtnRef: React.MutableRefObject<HTMLButtonElement | null>;
  firstMaVtRef: React.MutableRefObject<HTMLInputElement | null>;
  autoSuggestedSoCtRef: React.MutableRefObject<string>;
  userEditedSoCtRef: React.MutableRefObject<boolean>;
  maDtValueRef: React.MutableRefObject<string>;
  committedMaDtRef: React.MutableRefObject<string>;
  lastWarnedMaDtRef: React.MutableRefObject<string>;
  tenDtEditedRef: React.MutableRefObject<boolean>;
  // Handlers & fetchers
  onViewDebt?: (maDt: string) => void;
  openDebtLedger: () => void;
  onViewDebtReconciliation?: (maDt: string) => void;
  openDebtReconciliation: () => void;
  onOpenPickup?: (maDt?: string, ngayCt?: string) => void;
  handleSelectCustomer: (code: string) => Promise<void>;
  handleSelectXe: (code: string, hint?: string) => Promise<void>;
  fetchKhachHangOptionsLocal: (query: string) => Promise<AutocompleteOption[]>;
  fetchXeOptionsLocal: (query: string) => Promise<AutocompleteOption[]>;
  focusHeaderControl: (el: HTMLElement | null | undefined) => void;
  handleHeaderArrowNav: (
    e: React.KeyboardEvent<HTMLInputElement>,
    idx: number,
  ) => void;
}

export const VoucherMasterSection: React.FC<VoucherMasterSectionProps> = (props) => {
  const isMobile = useIsMobile();
  return isMobile ? (
    <VoucherMasterMobile {...props} />
  ) : (
    <VoucherMasterDesktop {...props} />
  );
};
