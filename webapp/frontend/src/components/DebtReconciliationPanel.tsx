import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Eye,
  FileSpreadsheet,
  FileText,
  Layers,
  Minimize2,
  Printer,
  RefreshCw,
  Square,
  X,
} from "lucide-react";
import {
  DebtReconciliationData,
  DebtReconciliationEntry,
} from "../types/debt";
import { VoucherFullDetail } from "../types/voucher";
import { VoucherForm } from "./VoucherForm";
import { canModalHandleEscape, isTopModal, useModalLock } from "../lib/modalLock";
import { cachedFetch, invalidate, isFresh, peek } from "../lib/apiCache";
import { Button } from "./ui/Button";
import { AutocompleteOption } from "./ui/Autocomplete";
import {
  getCustomer,
  initCustomerIndex,
  searchCustomers,
} from "../lib/customerIndex";
import {
  exportDebtReconciliationCsv,
  formatSpaceNumber,
  getInitialDateBounds,
  printDebtReconciliation,
  SESSION_FROM_KEY,
  SESSION_MAX_KEY,
  SESSION_TO_KEY,
} from "./debt/debtUtils";
import { DebtFilterToolbar } from "./debt/DebtFilterToolbar";
import { DebtReconciliationTable } from "./debt/DebtReconciliationTable";

const DEBT_RECON_CACHE_TTL_MS = 15_000;

interface DebtReconciliationPanelProps {
  isOpen: boolean;
  onClose: () => void;
  maDt: string;
  onVoucherSaved?: (stt?: string, savedVoucher?: VoucherFullDetail) => void;
}

export const DebtReconciliationPanel: React.FC<DebtReconciliationPanelProps> = ({
  isOpen,
  onClose,
  maDt,
  onVoucherSaved,
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const gridScrollRef = useRef<HTMLDivElement | null>(null);
  const gridHeadRef = useRef<HTMLTableSectionElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const maDtInputRef = useRef<HTMLInputElement | null>(null);
  const maDtLatestRef = useRef<string>("");
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSeqRef = useRef<number>(0);

  const [fromDate, setFromDate] = useState<string>(
    () => getInitialDateBounds().start,
  );
  const [toDate, setToDate] = useState<string>(
    () => getInitialDateBounds().end,
  );
  const [inputMaDt, setInputMaDt] = useState<string>("");
  const [tenDt, setTenDt] = useState<string>("");
  const [gioiHan, setGioiHan] = useState<number | null>(null);
  const [data, setData] = useState<DebtReconciliationData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
  const [isMaximized, setIsMaximized] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(SESSION_MAX_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [viewVoucher, setViewVoucher] = useState<VoucherFullDetail | null>(null);
  const [loadingVoucher, setLoadingVoucher] = useState<boolean>(false);
  const [showItems, setShowItems] = useState<boolean>(true);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_FROM_KEY, fromDate);
      window.sessionStorage.setItem(SESSION_TO_KEY, toDate);
    } catch {
      /* ignore */
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_MAX_KEY, isMaximized ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [isMaximized]);

  useModalLock(isOpen && !viewVoucher, panelRef);

  const fetchCustomersLocal = useCallback(
    async (query: string): Promise<AutocompleteOption[]> => {
      await initCustomerIndex();
      return searchCustomers(query);
    },
    [],
  );

  const fetchReconciliation = useCallback(
    async (
      targetMaDt?: string,
      bd?: string,
      kt?: string,
      force: boolean = false,
    ) => {
      const code = (targetMaDt ?? maDtLatestRef.current).trim().toUpperCase();
      const start = (bd ?? fromDate).trim();
      const end = (kt ?? toDate).trim();

      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;

      if (!code) {
        setTenDt("");
        setGioiHan(null);
        setData(null);
        setSelectedRowKey(null);
        setErrorMsg(null);
        setLoading(false);
        return;
      }

      const params = new URLSearchParams({
        ma_dt: code,
        ngay_bd: start,
        ngay_kt: end,
        tk: "131",
      });
      const queryStr = params.toString();
      const cacheKey = `debt-recon:${queryStr}`;
      const cached = !force
        ? peek<{ success?: boolean; data?: DebtReconciliationData }>(cacheKey)
        : undefined;

      if (cached?.success && cached.data) {
        setData(cached.data);
        setErrorMsg(null);
        if (cached.data.ten_dt) setTenDt(cached.data.ten_dt);
        if (typeof cached.data.gioi_han === "number") {
          setGioiHan(cached.data.gioi_han);
        }
        if (isFresh(cacheKey, DEBT_RECON_CACHE_TTL_MS)) {
          setLoading(false);
          return;
        }
      }

      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const reqSeq = ++fetchSeqRef.current;

      setLoading(!(cached?.success && cached.data));
      setErrorMsg(null);
      setSelectedRowKey(null);
      try {
        const json = await cachedFetch<{
          success?: boolean;
          data?: DebtReconciliationData;
          detail?: string | { message?: string };
          message?: string;
        }>(cacheKey, `/api/debt/reconciliation?${queryStr}`, {
          force,
          ttl: DEBT_RECON_CACHE_TTL_MS,
          signal: controller.signal,
        });
        if (fetchSeqRef.current !== reqSeq || controller.signal.aborted) return;

        if (json?.success && json?.data) {
          const nextData = json.data;
          setData(nextData);
          let nextName = nextData.ten_dt || "";
          let nextLimit =
            typeof nextData.gioi_han === "number" ? nextData.gioi_han : null;
          if (!nextName || nextLimit === null) {
            await initCustomerIndex();
            if (fetchSeqRef.current !== reqSeq || controller.signal.aborted) {
              return;
            }
            const hit = getCustomer(code);
            if (!nextName) nextName = hit?.ten_dt || "";
            if (nextLimit === null) {
              nextLimit = typeof hit?.gioi_han === "number" ? hit.gioi_han : 0;
            }
          }
          setTenDt(nextName);
          setGioiHan(nextLimit);
        } else {
          const detailMsg =
            typeof json?.detail === "string"
              ? json.detail
              : json?.detail?.message;
          setErrorMsg(
            detailMsg ||
              json?.message ||
              "Không thể tải đối chiếu công nợ chi tiết.",
          );
        }
      } catch (err: any) {
        if (err?.name === "AbortError" || fetchSeqRef.current !== reqSeq) return;
        if (err?.status === 404) {
          setErrorMsg(
            "Backend chưa nạp API /api/debt/reconciliation (404). Vui lòng khởi động lại Webapp / Tray App để cập nhật server.",
          );
        } else if (typeof err?.status === "number") {
          setErrorMsg(
            `Không thể tải đối chiếu công nợ chi tiết (HTTP ${err.status}).`,
          );
        } else {
          setErrorMsg(err?.message || "Lỗi kết nối máy chủ.");
        }
      } finally {
        if (fetchSeqRef.current === reqSeq) {
          setLoading(false);
        }
      }
    },
    [fromDate, toDate],
  );

  useEffect(() => {
    if (!isOpen) {
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
    }
    return () => {
      fetchAbortRef.current?.abort();
      fetchAbortRef.current = null;
    };
  }, [isOpen]);

  const applyLocalCustomerMeta = useCallback(
    (code: string, hintName?: string) => {
      if (!code) {
        setTenDt("");
        setGioiHan(null);
        return null;
      }
      const hit = getCustomer(code);
      if (hit) {
        setTenDt(hit.ten_dt || hintName || "");
        setGioiHan(typeof hit.gioi_han === "number" ? hit.gioi_han : null);
        return hit;
      }
      if (hintName !== undefined) setTenDt(hintName);
      setGioiHan(null);
      return null;
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setViewVoucher(null);
    const { start, end } = getInitialDateBounds();
    setFromDate(start);
    setToDate(end);

    const initialCode = (maDt || "").trim().toUpperCase();
    setInputMaDt(initialCode);
    maDtLatestRef.current = initialCode;

    if (initialCode) {
      void initCustomerIndex().then(() => {
        const hit = getCustomer(initialCode);
        if (hit && maDtLatestRef.current === initialCode) {
          setTenDt((prev) => prev || hit.ten_dt || "");
          setGioiHan((prev) =>
            prev !== null
              ? prev
              : typeof hit.gioi_han === "number"
                ? hit.gioi_han
                : null,
          );
        }
      });
      void fetchReconciliation(initialCode, start, end);
    } else {
      setTenDt("");
      setGioiHan(null);
      setData(null);
      setTimeout(() => {
        maDtInputRef.current?.focus();
        maDtInputRef.current?.select();
      }, 45);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, maDt]);

  const handleSelectCustomer = useCallback(
    (code: string, hintName?: string) => {
      const clean = code.trim().toUpperCase();
      setInputMaDt(clean);
      maDtLatestRef.current = clean;
      applyLocalCustomerMeta(clean, hintName);
      void fetchReconciliation(clean, fromDate, toDate);
    },
    [applyLocalCustomerMeta, fetchReconciliation, fromDate, toDate],
  );

  const handleMaDtChange = useCallback(
    (val: string) => {
      const clean = val.toUpperCase();
      setInputMaDt(clean);
      maDtLatestRef.current = clean;
      applyLocalCustomerMeta(clean.trim());
    },
    [applyLocalCustomerMeta],
  );

  const handleMaDtEnter = useCallback(() => {
    const clean = maDtLatestRef.current.trim().toUpperCase();
    const hit = applyLocalCustomerMeta(clean);
    if (hit) {
      setInputMaDt(hit.ma_dt);
      maDtLatestRef.current = hit.ma_dt;
      void fetchReconciliation(hit.ma_dt, fromDate, toDate);
    } else {
      void fetchReconciliation(clean, fromDate, toDate);
    }
  }, [applyLocalCustomerMeta, fetchReconciliation, fromDate, toDate]);

  const handleExportExcel = useCallback(() => {
    exportDebtReconciliationCsv({
      data,
      fallbackCode: maDtLatestRef.current,
      tenDt,
      fromDate,
      toDate,
    });
  }, [data, fromDate, tenDt, toDate]);

  const handlePrint = useCallback(() => {
    printDebtReconciliation({
      data,
      fallbackCode: maDtLatestRef.current,
      tenDt,
      fromDate,
      toDate,
    });
  }, [data, fromDate, tenDt, toDate]);

  const entries = data?.entries || [];

  const totalItemRows = useMemo(
    () => entries.reduce((sum, en) => sum + (en.items?.length || 0), 0),
    [entries],
  );

  const selectedEntry: DebtReconciliationEntry | null = useMemo(() => {
    if (!selectedRowKey) return null;
    if (selectedRowKey.startsWith("entry-")) {
      return entries[Number(selectedRowKey.slice(6))] ?? null;
    }
    if (selectedRowKey.startsWith("item-")) {
      const idx = Number(selectedRowKey.split("-")[1]);
      return entries[idx] ?? null;
    }
    return null;
  }, [entries, selectedRowKey]);

  const handleOpenEntryVoucher = useCallback(
    async (entry?: DebtReconciliationEntry | null) => {
      const target = entry ?? selectedEntry;
      if (!target?.stt || loadingVoucher) return;
      setLoadingVoucher(true);
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/vouchers/${encodeURIComponent(target.stt)}?db_mode=sales`,
        );
        const json = await res.json();
        if (res.ok && json.success && json.data) {
          setViewVoucher(json.data as VoucherFullDetail);
        } else {
          setErrorMsg(
            json?.detail?.message ||
              json?.message ||
              `Chứng từ ${target.ma_ct || ""} (${target.so_ct || target.stt}) không phải hóa đơn bán hàng (CtBH) nên chưa hỗ trợ xem chi tiết.`,
          );
        }
      } catch (err: any) {
        setErrorMsg(err?.message || "Lỗi kết nối khi tải chi tiết hóa đơn.");
      } finally {
        setLoadingVoucher(false);
      }
    },
    [loadingVoucher, selectedEntry],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (viewVoucher || !isTopModal(panelRef)) return;
      if (e.key === "Escape") {
        if (!canModalHandleEscape(panelRef)) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key === "F3") {
        if (selectedEntry) {
          e.preventDefault();
          e.stopPropagation();
          void handleOpenEntryVoucher(selectedEntry);
        }
        return;
      }
      if (e.key === "F7" && !e.ctrlKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        handlePrint();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        !e.shiftKey &&
        !e.altKey &&
        e.key.toLowerCase() === "e"
      ) {
        e.preventDefault();
        e.stopPropagation();
        handleExportExcel();
        return;
      }
      if (e.key === "F5") {
        e.preventDefault();
        e.stopPropagation();
        void fetchReconciliation(undefined, undefined, undefined, true);
        return;
      }
      if (e.key === "F4") {
        e.preventDefault();
        e.stopPropagation();
        maDtInputRef.current?.focus();
        maDtInputRef.current?.select();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    fetchReconciliation,
    handleExportExcel,
    handleOpenEntryVoucher,
    handlePrint,
    isOpen,
    onClose,
    selectedEntry,
    viewVoucher,
  ]);

  if (!isOpen) return null;

  const activeCode = (data?.ma_dt || inputMaDt || "").trim();

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end md:items-center justify-center p-0 md:p-4 bg-neutral-900/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Đối chiếu công nợ chi tiết"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={`flex flex-col w-full bg-white rounded-none md:rounded-xl shadow-2xl border-0 md:border border-neutral-300 overflow-hidden transition-all pt-safe md:pt-0 ${
          isMaximized
            ? "md:max-w-[98vw] h-[100dvh] md:h-[95vh]"
            : "md:max-w-[1280px] h-[100dvh] md:h-[90vh] md:max-h-[92vh]"
        }`}
        data-purpose="debt-reconciliation-modal"
      >
        {/* ===== Modal Header ===== */}
        <header className="flex items-center justify-between px-3.5 md:px-4 py-2.5 md:py-2 bg-gradient-to-r from-primary-900 via-primary-800 to-neutral-900 text-white border-b border-primary-900 shrink-0 select-none">
          <div className="flex items-center gap-2 min-w-0">
            <FileText className="w-4 h-4 text-blue-200 shrink-0" />
            <h1 className="text-xs sm:text-sm font-bold tracking-wide uppercase text-white truncate">
              Đối Chiếu Công Nợ Chi Tiết
            </h1>
            <span className="text-[11px] font-mono bg-white/10 text-neutral-100 px-1.5 py-0.5 rounded border border-white/15 shrink-0">
              TK {data?.tk || "131"}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              className="hidden md:inline-flex items-center justify-center w-6 h-6 rounded hover:bg-white/15 text-neutral-200 cursor-pointer"
              title={isMaximized ? "Thu gọn" : "Phóng to"}
              onClick={() => setIsMaximized((prev) => !prev)}
              type="button"
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Square className="w-3 h-3" />
              )}
            </button>
            <button
              className="inline-flex items-center justify-center w-9 h-9 md:w-6 md:h-6 rounded hover:bg-danger-600 text-neutral-200 hover:text-white cursor-pointer"
              title="Đóng [Esc]"
              onClick={onClose}
              type="button"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ===== Filter Toolbar (reused) ===== */}
        <DebtFilterToolbar
          fromDate={fromDate}
          toDate={toDate}
          inputMaDt={inputMaDt}
          tenDt={tenDt}
          loading={loading}
          errorMsg={errorMsg}
          maDtInputRef={maDtInputRef}
          onFromDateChange={setFromDate}
          onToDateChange={setToDate}
          onMaDtChange={handleMaDtChange}
          onSelectCustomer={handleSelectCustomer}
          onMaDtEnter={handleMaDtEnter}
          onSearch={() => void fetchReconciliation()}
          fetchCustomers={fetchCustomersLocal}
          extraActions={
            <div className="hidden md:flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className={`h-7 px-2.5 ${
                  showItems
                    ? "border-primary-300 bg-primary-50 text-primary-800"
                    : "text-neutral-600"
                }`}
                onClick={() => setShowItems((prev) => !prev)}
                type="button"
                title={
                  showItems
                    ? "Thu gọn để chỉ xem tổng hợp chứng từ"
                    : "Hiển thị đầy đủ chi tiết hàng hóa trong đơn"
                }
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{showItems ? "Thu gọn hàng" : "Hiện hàng"}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                onClick={handleExportExcel}
                type="button"
                title="Xuất Excel UTF-8 CSV (Ctrl+E)"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>Xuất Excel</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2.5"
                onClick={handlePrint}
                type="button"
                title="In đối chiếu công nợ (F7)"
              >
                <Printer className="w-3.5 h-3.5 text-neutral-600" />
                <span>In sổ</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 w-7 p-0"
                onClick={() =>
                  void fetchReconciliation(undefined, undefined, undefined, true)
                }
                disabled={loading}
                type="button"
                title="Làm mới dữ liệu (F5)"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-neutral-600 ${
                    loading ? "animate-spin" : ""
                  }`}
                />
              </Button>
            </div>
          }
        />

        {/* ===== Main Reconciliation Grid ===== */}
        <DebtReconciliationTable
          data={data}
          entries={entries}
          loading={loading}
          inputMaDt={inputMaDt}
          showItems={showItems}
          selectedRowKey={selectedRowKey}
          gridScrollRef={gridScrollRef}
          gridHeadRef={gridHeadRef}
          tableRef={tableRef}
          onSelectRowKey={setSelectedRowKey}
          onOpenEntryVoucher={(entry) => void handleOpenEntryVoucher(entry)}
        />

        {/* ===== Footer ===== */}
        <footer
          className="bg-neutral-100 px-3.5 md:px-4 pt-2.5 pb-2.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-300 shrink-0 select-none text-xs"
          style={{
            paddingBottom: "max(0.625rem, env(safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="flex items-center gap-2 text-neutral-600 min-w-0 truncate">
            <span className="font-semibold text-neutral-800 shrink-0">
              {entries.length} CT · {totalItemRows} dòng hàng
            </span>
            {activeCode && (
              <>
                <span className="text-neutral-300">|</span>
                <span className="shrink-0">
                  GH nợ:{" "}
                  <b
                    className={`font-mono ${
                      gioiHan !== null &&
                      gioiHan > 0 &&
                      data &&
                      data.du_cuoi >= gioiHan
                        ? "text-danger-700"
                        : "text-primary-800"
                    }`}
                  >
                    {gioiHan !== null ? formatSpaceNumber(gioiHan) : "—"}
                  </b>
                </span>
              </>
            )}
            <span className="hidden lg:inline-flex items-center gap-2 ml-2 text-[11px] text-neutral-500">
              <span className="text-neutral-300">|</span>
              <span>
                <kbd>Enter</kbd>/<kbd>F3</kbd> Xem phiếu
              </span>
              <span>
                <kbd>F4</kbd> Mã ĐT
              </span>
              <span>
                <kbd>F5</kbd> Làm mới
              </span>
              <span>
                <kbd>F7</kbd> In sổ
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-8 px-2.5 md:px-3 border-primary-300 bg-primary-50 hover:bg-primary-100 text-primary-800 disabled:opacity-45"
              disabled={!selectedEntry || loadingVoucher}
              onClick={() => void handleOpenEntryVoucher(selectedEntry)}
              type="button"
              title="Xem chi tiết hóa đơn đang chọn (Enter trên dòng hoặc F3)"
            >
              {loadingVoucher ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary-700" />
              ) : (
                <Eye className="w-3.5 h-3.5 text-primary-700" />
              )}
              <span>Xem HĐ</span>
              <kbd className="text-[9px] py-0 px-1 ml-0.5 border-primary-300 bg-white text-primary-800">
                F3
              </kbd>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-8 px-2.5 md:px-3 md:hidden border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
              onClick={handleExportExcel}
              type="button"
              title="Xuất Excel UTF-8 CSV (Ctrl+E)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>CSV</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-8 px-2.5 md:px-3 md:hidden"
              onClick={handlePrint}
              type="button"
              title="In đối chiếu (F7)"
            >
              <Printer className="w-3.5 h-3.5 text-neutral-600" />
              <span>In</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-8 px-2.5 md:px-3 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 hidden md:inline-flex"
              onClick={handleExportExcel}
              type="button"
              title="Xuất Excel UTF-8 CSV (Ctrl+E)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Xuất CSV</span>
              <kbd className="text-[9px] py-0 px-1 ml-0.5 border-emerald-300 bg-white text-emerald-800">
                Ctrl+E
              </kbd>
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-9 md:h-8 px-2.5 md:px-3"
              onClick={onClose}
              type="button"
              title="Đóng (Esc)"
            >
              <X className="w-3.5 h-3.5 text-neutral-500" />
              <span>Đóng</span>
              <kbd className="text-[9px] py-0 px-1 ml-0.5">Esc</kbd>
            </Button>
          </div>
        </footer>
      </div>

      {/* Mở hóa đơn/chứng từ toàn màn hình bằng chế độ sửa của VoucherForm */}
      {viewVoucher && (
        <div className="fixed inset-0 z-[75] bg-white flex flex-col overflow-hidden">
          {(() => {
            const maCt: "X1" | "N5" =
              (viewVoucher.ma_ct || "").trim().toUpperCase() === "N5"
                ? "N5"
                : "X1";
            return (
              <VoucherForm
                key={`debt-recon-edit:${viewVoucher.stt}`}
                stt={viewVoucher.stt}
                voucher={viewVoucher}
                mode="S"
                voucherMode={maCt === "N5" ? "return" : "sales"}
                maCt={maCt}
                onBack={() => setViewVoucher(null)}
                onSaveSuccess={(savedStt, savedVoucher) => {
                  setViewVoucher(null);
                  invalidate("debt-recon:");
                  invalidate("debt-ledger:");
                  void fetchReconciliation(undefined, undefined, undefined, true);
                  onVoucherSaved?.(savedStt, savedVoucher);
                }}
              />
            );
          })()}
        </div>
      )}
    </div>
  );
};
