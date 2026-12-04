import React, { useState, useEffect, useRef, useCallback } from "react";
import { Autocomplete } from "./ui/Autocomplete";
import { Badge } from "./ui/Badge";
import { MobileSheet } from "./ui/MobileSheet";
import { useIsMobile } from "../hooks/useViewport";
import {
  CUSTOMER_AUTOCOMPLETE_PROPS,
  initCustomerIndex,
  searchCustomers,
  getCustomer,
} from "../lib/customerIndex";
import { VoucherFilterParams, VoucherMode } from "../types/voucher";
import { User, RefreshCw, X, SlidersHorizontal, Search } from "lucide-react";

export interface HeaderModeTab {
  key: string;
  label: string;
  mobileLabel?: string;
  activeClass: string;
  title?: string;
}

interface TopHeaderBarProps {
  voucherMode?: VoucherMode;
  onChangeVoucherMode?: (mode: VoucherMode) => void;
  modeTabs?: HeaderModeTab[];
  activeModeKey?: string;
  onChangeModeKey?: (key: string) => void;
  filters: Pick<
    VoucherFilterParams,
    "ngay_ct1" | "ngay_ct2" | "ma_dt" | "dien_giai"
  >;
  loading: boolean;
  onApplyFilter: (next: Partial<VoucherFilterParams>) => void;
  onRefresh: () => void;
  customerSearchInputRef?: React.MutableRefObject<HTMLInputElement | null>;
  moduleBadge?: string;
  moduleTitle?: string;
  moduleAccentClass?: string;
  moduleBadgeVariant?: "default" | "success" | "warning" | "danger" | "info";
  moduleBadgeLabel?: string;
  hideModeSwitcher?: boolean;
  extraRightActions?: React.ReactNode;
}

export const TopHeaderBar: React.FC<TopHeaderBarProps> = React.memo(
  ({
    voucherMode = "sales",
    onChangeVoucherMode,
    modeTabs,
    activeModeKey,
    onChangeModeKey,
    filters,
    loading,
    onApplyFilter,
    onRefresh,
    customerSearchInputRef: externalCustomerInputRef,
    moduleBadge,
    moduleTitle,
    moduleAccentClass,
    moduleBadgeVariant,
    moduleBadgeLabel,
    hideModeSwitcher = false,
    extraRightActions,
  }) => {
    const isMobile = useIsMobile();
    const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

    const [headerNgayCt1, setHeaderNgayCt1] = useState<string>(
      filters?.ngay_ct1 || "",
    );
    const [headerNgayCt2, setHeaderNgayCt2] = useState<string>(
      filters?.ngay_ct2 || "",
    );
    const [headerCustomerQuery, setHeaderCustomerQuery] = useState<string>(
      filters?.ma_dt || "",
    );
    const [headerDienGiai, setHeaderDienGiai] = useState<string>(
      filters?.dien_giai || "",
    );

    const headerCustomerRef = useRef<string>(filters?.ma_dt || "");
    const headerDienGiaiRef = useRef<string>(filters?.dien_giai || "");
    const ngayCt1InputRef = useRef<HTMLInputElement | null>(null);
    const ngayCt2InputRef = useRef<HTMLInputElement | null>(null);
    const internalCustomerRef = useRef<HTMLInputElement | null>(null);
    const customerSearchInputRef =
      externalCustomerInputRef ?? internalCustomerRef;
    const dienGiaiInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      setHeaderNgayCt1(filters?.ngay_ct1 || "");
      setHeaderNgayCt2(filters?.ngay_ct2 || "");
      const dt = filters?.ma_dt || "";
      setHeaderCustomerQuery(dt);
      headerCustomerRef.current = dt;
      const dg = filters?.dien_giai || "";
      setHeaderDienGiai(dg);
      headerDienGiaiRef.current = dg;
    }, [
      filters?.ngay_ct1,
      filters?.ngay_ct2,
      filters?.ma_dt,
      filters?.dien_giai,
    ]);

    const fetchHeaderKhachHangOptions = useCallback(async (query: string) => {
      await initCustomerIndex();
      return searchCustomers(query);
    }, []);

    const resolveHeaderCustomer = useCallback(async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return "";
      await initCustomerIndex();
      const exact = getCustomer(trimmed);
      return exact
        ? exact.ma_dt
        : (searchCustomers(trimmed, 1)[0]?.value ?? trimmed);
    }, []);

    const handleHeaderSearchSubmit = useCallback(
      async (overrideMaDt?: string, overrideDienGiai?: string) => {
        const rawDt =
          overrideMaDt !== undefined ? overrideMaDt : headerCustomerRef.current;
        const resolvedDt =
          overrideMaDt !== undefined
            ? overrideMaDt
            : await resolveHeaderCustomer(rawDt);
        headerCustomerRef.current = resolvedDt;
        setHeaderCustomerQuery(resolvedDt);

        const dg = (
          overrideDienGiai !== undefined
            ? overrideDienGiai
            : headerDienGiaiRef.current
        ).trim();

        onApplyFilter({
          ngay_ct1: headerNgayCt1,
          ngay_ct2: headerNgayCt2,
          ma_dt: resolvedDt,
          dien_giai: dg,
        });
      },
      [onApplyFilter, headerNgayCt1, headerNgayCt2, resolveHeaderCustomer],
    );

    const badgeText =
      moduleBadge ||
      (voucherMode === "warehouse"
        ? "KH"
        : voucherMode === "return"
          ? "NL"
          : "PX");
    const badgeBg =
      moduleAccentClass ||
      (voucherMode === "warehouse"
        ? "bg-emerald-700"
        : voucherMode === "return"
          ? "bg-amber-700"
          : "bg-primary-700");

    const activeFilterCount =
      (filters?.ma_dt ? 1 : 0) +
      (filters?.dien_giai ? 1 : 0) +
      (filters?.ngay_ct1 || filters?.ngay_ct2 ? 1 : 0);

    if (isMobile) {
      return (
        <>
          <header className="bg-neutral-900 text-neutral-200 border-b border-neutral-700 flex-shrink-0 z-20">
            <div className="px-2.5 py-1.5 flex items-center justify-between gap-2">
              {(hideModeSwitcher || (modeTabs && modeTabs.length > 0)) && moduleTitle ? (
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded text-white font-bold text-[11px] font-mono flex items-center justify-center shrink-0 ${badgeBg}`}
                  >
                    {badgeText}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {moduleTitle}
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center bg-neutral-800 p-0.5 rounded-lg border border-neutral-700 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => onChangeVoucherMode?.("sales")}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      voucherMode === "sales"
                        ? "bg-primary-700 text-white shadow-sm"
                        : "text-neutral-400"
                    }`}
                  >
                    Xuất bán
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeVoucherMode?.("return")}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      voucherMode === "return"
                        ? "bg-amber-700 text-white shadow-sm"
                        : "text-neutral-400"
                    }`}
                  >
                    Nhập lại
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeVoucherMode?.("warehouse")}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                      voucherMode === "warehouse"
                        ? "bg-emerald-700 text-white shadow-sm"
                        : "text-neutral-400"
                    }`}
                  >
                    Phiếu kho
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 shrink-0">
                {extraRightActions}
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className={`h-9 px-2.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    filters?.ma_dt || filters?.dien_giai
                      ? "bg-primary-700 border-primary-500 text-white"
                      : "bg-neutral-800 border-neutral-700 text-neutral-200"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Lọc</span>
                  {activeFilterCount > 0 && (
                    <span className="px-1.5 py-0 rounded-full bg-white/20 text-[10px] font-mono">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  aria-label="Làm mới"
                  className="w-9 h-9 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-300 flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </div>

            {!hideModeSwitcher && modeTabs && modeTabs.length > 0 && (
              <div className="px-2.5 pb-1.5">
                <div
                  className="grid gap-1 bg-neutral-800 p-0.5 rounded-lg border border-neutral-700"
                  style={{
                    gridTemplateColumns: `repeat(${modeTabs.length}, minmax(0, 1fr))`,
                  }}
                >
                  {modeTabs.map((tab) => {
                    const isActive = tab.key === activeModeKey;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => onChangeModeKey?.(tab.key)}
                        className={`px-1.5 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap truncate text-center ${
                          isActive
                            ? `${tab.activeClass} text-white shadow-sm`
                            : "text-neutral-400"
                        }`}
                        title={tab.title}
                      >
                        {tab.mobileLabel || tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {(filters?.ngay_ct1 ||
              filters?.ngay_ct2 ||
              filters?.ma_dt ||
              filters?.dien_giai) && (
              <div className="px-2.5 pb-1.5 flex items-center gap-1.5 overflow-x-auto text-[11px]">
                {(filters?.ngay_ct1 || filters?.ngay_ct2) && (
                  <button
                    type="button"
                    onClick={() => setMobileFilterOpen(true)}
                    className="px-2 py-0.5 rounded-full bg-neutral-800 border border-neutral-700 text-neutral-200 font-mono whitespace-nowrap cursor-pointer"
                  >
                    {filters.ngay_ct1 || "..."} → {filters.ngay_ct2 || "..."}
                  </button>
                )}
                {filters?.ma_dt && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-900/70 border border-primary-600/60 text-primary-100 whitespace-nowrap">
                    KH: <b className="font-mono">{filters.ma_dt}</b>
                    <button
                      type="button"
                      onClick={() => void handleHeaderSearchSubmit("")}
                      aria-label="Xóa lọc KH"
                      className="p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
                {filters?.dien_giai && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-800 border border-neutral-600 text-neutral-100 whitespace-nowrap max-w-[180px]">
                    <span className="truncate">"{filters.dien_giai}"</span>
                    <button
                      type="button"
                      onClick={() => void handleHeaderSearchSubmit(undefined, "")}
                      aria-label="Xóa lọc diễn giải"
                      className="p-0.5"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                )}
              </div>
            )}
          </header>

          <MobileSheet
            isOpen={mobileFilterOpen}
            onClose={() => setMobileFilterOpen(false)}
            title="Tìm kiếm & Lọc nhanh"
            variant="bottom"
            footer={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    headerCustomerRef.current = "";
                    headerDienGiaiRef.current = "";
                    setHeaderCustomerQuery("");
                    setHeaderDienGiai("");
                    onApplyFilter({
                      ngay_ct1: headerNgayCt1,
                      ngay_ct2: headerNgayCt2,
                      ma_dt: "",
                      dien_giai: "",
                    });
                    setMobileFilterOpen(false);
                  }}
                  className="h-11 px-4 rounded-lg border border-neutral-300 bg-white text-neutral-700 text-sm font-semibold cursor-pointer"
                >
                  Xóa lọc chữ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleHeaderSearchSubmit().then(() =>
                      setMobileFilterOpen(false),
                    );
                  }}
                  className="flex-1 h-11 px-4 rounded-lg bg-primary-700 hover:bg-primary-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Áp dụng lọc</span>
                </button>
              </div>
            }
          >
            <div className="p-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Từ ngày
                  </label>
                  <input
                    type="date"
                    value={headerNgayCt1}
                    onChange={(e) => setHeaderNgayCt1(e.target.value)}
                    className="erp-input w-full font-mono bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Đến ngày
                  </label>
                  <input
                    type="date"
                    value={headerNgayCt2}
                    onChange={(e) => setHeaderNgayCt2(e.target.value)}
                    className="erp-input w-full font-mono bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Mã / Tên khách hàng
                </label>
                <div className="relative">
                  <Autocomplete
                    value={headerCustomerQuery}
                    onChange={(val) => {
                      headerCustomerRef.current = val;
                      setHeaderCustomerQuery(val);
                    }}
                    fetcher={fetchHeaderKhachHangOptions}
                    {...CUSTOMER_AUTOCOMPLETE_PROPS}
                    hideIcon={!!headerCustomerQuery}
                    placeholder="Nhập mã hoặc tên KH..."
                    className="w-full !pr-9 bg-white text-neutral-900 border-neutral-300"
                    onSelect={(opt) => {
                      headerCustomerRef.current = opt.value;
                      setHeaderCustomerQuery(opt.value);
                    }}
                  />
                  {headerCustomerQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        headerCustomerRef.current = "";
                        setHeaderCustomerQuery("");
                      }}
                      className="absolute inset-y-0 right-2 flex items-center text-neutral-400 hover:text-neutral-700 z-10"
                      aria-label="Xóa khách hàng"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Diễn giải chứng từ
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={headerDienGiai}
                    onChange={(e) => {
                      headerDienGiaiRef.current = e.target.value;
                      setHeaderDienGiai(e.target.value);
                    }}
                    placeholder="Tìm theo diễn giải..."
                    className="erp-input w-full !pr-9 bg-white text-neutral-900 border-neutral-300"
                  />
                  {headerDienGiai && (
                    <button
                      type="button"
                      onClick={() => {
                        headerDienGiaiRef.current = "";
                        setHeaderDienGiai("");
                      }}
                      className="absolute inset-y-0 right-2 flex items-center text-neutral-400 hover:text-neutral-700 z-10"
                      aria-label="Xóa diễn giải"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </MobileSheet>
        </>
      );
    }

    return (
      <header className="bg-neutral-900 text-neutral-200 border-b border-neutral-700 flex-shrink-0 z-30">
        <div className="px-3.5 py-1.5 flex items-center justify-between gap-4">
          {/* Logo, Breadcrumb, Tiêu đề & Khung lọc nhanh */}
          <div className="flex items-center gap-3 flex-wrap">
            <div
              className={`flex items-center justify-center w-7 h-7 rounded text-white font-bold text-xs font-mono shadow ${badgeBg}`}
            >
              {badgeText}
            </div>
            <div className="flex items-center gap-2">
              {hideModeSwitcher && moduleTitle ? (
                <span className="text-sm font-bold text-white tracking-tight">
                  {moduleTitle}
                </span>
              ) : modeTabs && modeTabs.length > 0 ? (
                <>
                  <span className="text-neutral-600">/</span>
                  <div className="inline-flex items-center bg-neutral-800 p-0.5 rounded border border-neutral-700">
                    {modeTabs.map((tab) => {
                      const isActive = tab.key === activeModeKey;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => onChangeModeKey?.(tab.key)}
                          className={`px-2.5 py-0.5 rounded text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                            isActive
                              ? `${tab.activeClass} text-white shadow-sm`
                              : "text-neutral-400 hover:text-neutral-200"
                          }`}
                          title={tab.title}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </>
              ) : (
                <>
                  <span className="text-neutral-600">/</span>
                  {/* Bộ chuyển đổi chế độ Phiếu Bán (VP_2014) <-> Nhập lại N5 <-> Phiếu Kho (KH_2014) */}
                  <div className="inline-flex items-center bg-neutral-800 p-0.5 rounded border border-neutral-700">
                    <button
                      type="button"
                      onClick={() => onChangeVoucherMode?.("sales")}
                      className={`px-2.5 py-0.5 rounded text-xs font-semibold transition cursor-pointer ${
                        voucherMode === "sales"
                          ? "bg-primary-700 text-white shadow-sm"
                          : "text-neutral-400 hover:text-neutral-200"
                      }`}
                      title="Quản lý Hóa đơn / Phiếu Xuất Bán (CSDL VP_2014)"
                    >
                      Phiếu Xuất Bán
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeVoucherMode?.("return")}
                      className={`px-2.5 py-0.5 rounded text-xs font-semibold transition cursor-pointer ${
                        voucherMode === "return"
                          ? "bg-amber-700 text-white shadow-sm"
                          : "text-neutral-400 hover:text-neutral-200"
                      }`}
                      title="Quản lý Phiếu Nhập Lại Hàng Trả Lại N5 (CSDL VP_2014)"
                    >
                      Nhập lại (N5)
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeVoucherMode?.("warehouse")}
                      className={`px-2.5 py-0.5 rounded text-xs font-semibold transition cursor-pointer ${
                        voucherMode === "warehouse"
                          ? "bg-emerald-700 text-white shadow-sm"
                          : "text-neutral-400 hover:text-neutral-200"
                      }`}
                      title="Quản lý Phiếu Xuất Kho (CSDL KH_2014)"
                    >
                      Phiếu Xuất Kho
                    </button>
                  </div>
                </>
              )}
              <Badge
                variant={
                  moduleBadgeVariant ??
                  (voucherMode === "warehouse"
                    ? "info"
                    : voucherMode === "return"
                      ? "warning"
                      : "success")
                }
                className="ml-0.5 font-mono text-[10px]"
              >
                {moduleBadgeLabel ??
                  (hideModeSwitcher
                    ? "CSDL: VP_2014 · CtT"
                    : voucherMode === "warehouse"
                      ? "CSDL: KH_2014"
                      : voucherMode === "return"
                        ? "CSDL: VP_2014 · N5"
                        : "CSDL: VP_2014")}
              </Badge>
            </div>

            {/* Khung tìm kiếm & bộ lọc ngày (Enter để di chuyển & tìm kiếm) */}
            <div className="flex items-center gap-2 ml-2">
              <div className="flex items-center gap-1.5 bg-neutral-800 border border-neutral-700 px-2 py-0.5 rounded text-xs text-neutral-300">
                <label
                  htmlFor="header-ngay-ct1"
                  className="text-[11px] text-neutral-400 select-none"
                >
                  Từ
                </label>
                <input
                  ref={ngayCt1InputRef}
                  id="header-ngay-ct1"
                  type="date"
                  value={headerNgayCt1}
                  onChange={(e) => setHeaderNgayCt1(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      ngayCt2InputRef.current?.focus();
                    }
                  }}
                  className="bg-transparent text-white font-mono text-[11px] outline-none [color-scheme:dark] cursor-pointer"
                  title="Từ ngày chứng từ (Enter sang Đến ngày)"
                />
                <span className="text-neutral-600">-</span>
                <label
                  htmlFor="header-ngay-ct2"
                  className="text-[11px] text-neutral-400 select-none"
                >
                  Đến
                </label>
                <input
                  ref={ngayCt2InputRef}
                  id="header-ngay-ct2"
                  type="date"
                  value={headerNgayCt2}
                  onChange={(e) => setHeaderNgayCt2(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      customerSearchInputRef.current?.focus();
                      customerSearchInputRef.current?.select();
                    }
                  }}
                  className="bg-transparent text-white font-mono text-[11px] outline-none [color-scheme:dark] cursor-pointer"
                  title="Đến ngày chứng từ (Enter sang ô Khách hàng)"
                />
              </div>

              {/* Input tìm kiếm khách hàng (RAM index, dropdown 680px, Enter để tìm) */}
              <div className="relative w-48">
                <Autocomplete
                  inputRef={customerSearchInputRef}
                  selectOnFocus
                  value={headerCustomerQuery}
                  onChange={(val) => {
                    headerCustomerRef.current = val;
                    setHeaderCustomerQuery(val);
                  }}
                  fetcher={fetchHeaderKhachHangOptions}
                  {...CUSTOMER_AUTOCOMPLETE_PROPS}
                  hideIcon={!!headerCustomerQuery}
                  placeholder="Mã/Tên KH (F4 · Enter)"
                  className="w-full !pr-7 py-1 text-xs rounded bg-white text-neutral-900 border-neutral-300 font-medium placeholder-neutral-400"
                  onSelect={(opt) => {
                    void handleHeaderSearchSubmit(opt.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.defaultPrevented) {
                      e.preventDefault();
                      void handleHeaderSearchSubmit();
                    }
                  }}
                />
                {headerCustomerQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleHeaderSearchSubmit("");
                    }}
                    className="absolute inset-y-0 right-1.5 flex items-center text-neutral-400 hover:text-neutral-700 cursor-pointer z-10"
                    title="Xóa lọc khách hàng"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Input tìm kiếm theo diễn giải (Enter để tìm) */}
              <div className="relative w-48">
                <input
                  ref={dienGiaiInputRef}
                  type="text"
                  value={headerDienGiai}
                  onChange={(e) => {
                    headerDienGiaiRef.current = e.target.value;
                    setHeaderDienGiai(e.target.value);
                  }}
                  onFocus={(e) => {
                    const target = e.currentTarget;
                    target.select();
                    setTimeout(() => {
                      if (document.activeElement === target) {
                        target.select();
                      }
                    }, 0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleHeaderSearchSubmit();
                    }
                  }}
                  placeholder="Diễn giải (Enter tìm)..."
                  className="erp-input w-full !pr-7 py-1 text-xs rounded bg-white text-neutral-900 border-neutral-300 font-medium placeholder-neutral-400"
                  title="Tìm theo diễn giải (Enter để tìm)"
                />
                {headerDienGiai && (
                  <button
                    type="button"
                    onClick={() => {
                      headerDienGiaiRef.current = "";
                      setHeaderDienGiai("");
                      void handleHeaderSearchSubmit(undefined, "");
                    }}
                    className="absolute inset-y-0 right-1.5 flex items-center text-neutral-400 hover:text-neutral-700 cursor-pointer z-10"
                    title="Xóa lọc diễn giải"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Nút chức năng & thông tin người dùng */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {extraRightActions}
            {/* Nút làm mới */}
            <button
              onClick={onRefresh}
              disabled={loading}
              className="p-1 rounded bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-300 hover:text-white transition flex items-center justify-center cursor-pointer"
              title="Làm mới dữ liệu từ SQL (F5)"
            >
              <RefreshCw
                className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
              />
            </button>

            {/* Người dùng */}
            <div className="flex items-center gap-1.5 bg-neutral-800 px-2.5 py-1 rounded border border-neutral-700">
              <User className="w-3.5 h-3.5 text-primary-300" />
              <span className="font-semibold text-neutral-200 text-xs">
                KTCN3
              </span>
              <span className="text-neutral-400 text-[10px]">(ĐVCS: S1)</span>
            </div>
          </div>
        </div>
      </header>
    );
  },
);

TopHeaderBar.displayName = "TopHeaderBar";
