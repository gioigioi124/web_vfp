import React, { useCallback, useEffect, useRef, useState } from "react";
import { VoucherDetail } from "../types/voucher";
import { searchProducts, initProductIndex } from "../lib/productIndex";
import { initCatalogCache, searchKho } from "../lib/catalogCache";
import { AutocompleteOption } from "./ui/Autocomplete";
import { DetailGridListView } from "./detail-grid/DetailGridListView";
import { DetailGridFormRow } from "./detail-grid/DetailGridFormRow";
import { MobileDetailItemList } from "./detail-grid/MobileDetailItemList";
import { useDetailGridEnrich } from "./detail-grid/useDetailGridEnrich";
import { useDetailGridNav } from "./detail-grid/useDetailGridNav";
import { useIsMobile } from "../hooks/useViewport";

/** Kết quả tra giá trả về cho DetailGrid (đơn giá ngoại tệ + % chiết khấu). */
export interface PriceLookupResult {
  gia_nt9: number;
  chiet_khau: number;
  expired?: boolean;
}

export interface DetailGridHandle {
  focusMaVt: (rowIndex: number) => void;
  getFocusedColumnIndex: () => number | undefined;
  scheduleFocusCell: (rowIndex: number, colIndex?: number) => void;
}

interface DetailGridProps {
  items: VoucherDetail[];
  currency?: string;
  /** Khi true: bảng lấp đầy chiều cao khung cha (dùng trong split view của ctbhh). */
  embedded?: boolean;
  /** 'list' (ctbhh) hoặc 'form' (ctbhd - thêm cột TK Có / CK / TT). */
  variant?: "list" | "form";
  /** Chế độ nghiệp vụ: 'sales' | 'return' (VP_2014) hoặc 'warehouse' (KH_2014). */
  voucherMode?: "sales" | "return" | "warehouse";
  /** Mã chứng từ ('X1' | 'N5') dùng để xác định nhãn, TK và cột TT = K khi nhập lại. */
  maCt?: string;
  /** Chế độ sửa dữ liệu (Phase 2) */
  editable?: boolean;
  /** Bật/tắt tô đậm kích thước và độ dày trong cột Tên vật tư (biến thể form). */
  highlightSpecs?: boolean;
  activeRowIndex?: number;
  onSelectRow?: (index: number) => void;
  onChangeItem?: (
    index: number,
    updatedItem: VoucherDetail,
    fieldName?: string,
  ) => void;
  onDeleteItem?: (index: number) => void;
  onAddItem?: () => void;
  onValidationError?: (message: string | null) => void;
  firstMaVtRef?: React.RefObject<HTMLInputElement | null>;
  gridRef?: React.RefObject<DetailGridHandle | null>;
  onLookupPrice?: (maVt: string) => Promise<PriceLookupResult | null>;
}

export const DetailGrid: React.FC<DetailGridProps> = React.memo(
  ({
    items,
    currency = "VND",
    embedded = false,
    variant = "list",
    voucherMode = "sales",
    maCt,
    editable = false,
    highlightSpecs = false,
    activeRowIndex = 0,
    onSelectRow,
    onChangeItem,
    onDeleteItem,
    onAddItem,
    onValidationError,
    firstMaVtRef,
    gridRef,
    onLookupPrice,
  }) => {
    const isMobile = useIsMobile();
    const isWarehouse = voucherMode === "warehouse";
    const isReturn =
      (maCt || (voucherMode === "return" ? "N5" : "X1"))
        .trim()
        .toUpperCase() === "N5";
    const defaultTt: "C" | "K" = isReturn ? "K" : "C";

    const fetchVatTuOptions = useCallback(
      async (query: string): Promise<AutocompleteOption[]> => {
        await initProductIndex();
        return searchProducts(query);
      },
      [],
    );

    const fetchKhoOptionsLocal = useCallback(
      async (query: string): Promise<AutocompleteOption[]> => {
        await initCatalogCache();
        return searchKho(query);
      },
      [],
    );

    const tableRef = useRef<HTMLTableElement | null>(null);
    const maVtInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
    const pendingFocusRowRef = useRef<number | null>(null);
    const [internalActiveRow, setInternalActiveRow] = useState<number>(0);

    useEffect(() => {
      if (!onSelectRow) {
        setInternalActiveRow(0);
      }
    }, [items, onSelectRow]);

    const currentActiveRow = onSelectRow ? activeRowIndex : internalActiveRow;
    const handleSelectRow = useCallback(
      (idx: number) => {
        setInternalActiveRow(idx);
        onSelectRow?.(idx);
      },
      [onSelectRow],
    );

    const itemsRef = useRef<VoucherDetail[]>(items);
    itemsRef.current = items;

    const { tryAddNewRow, applyRow, enrichVatTuRow } = useDetailGridEnrich({
      isWarehouse,
      isReturn,
      defaultTt,
      itemsRef,
      maVtInputRefs,
      pendingFocusRowRef,
      onChangeItem,
      onAddItem,
      onValidationError,
      onLookupPrice,
    });

    const {
      handleReadOnlyCopy,
      handleReadOnlyCellKeyDown,
      handleCellNavigate,
      handleCellKeyDown,
      handleFormTableFocusCapture,
      handleFormGridMouseDown,
    } = useDetailGridNav({
      items,
      variant,
      editable,
      currentActiveRow,
      tableRef,
      maVtInputRefs,
      pendingFocusRowRef,
      gridRef,
      tryAddNewRow,
      onDeleteItem,
    });

    if (variant === "form") {
      if (isMobile) {
        return (
          <MobileDetailItemList
            items={items}
            editable={editable}
            isWarehouse={isWarehouse}
            isReturn={isReturn}
            currency={currency}
            activeRowIndex={currentActiveRow}
            itemsRef={itemsRef}
            firstMaVtRef={firstMaVtRef}
            fetchVatTuOptions={fetchVatTuOptions}
            fetchKhoOptionsLocal={fetchKhoOptionsLocal}
            onSelectRow={handleSelectRow}
            onApplyRow={applyRow}
            onEnrichVatTuRow={enrichVatTuRow}
            onAddItem={onAddItem}
            onDeleteItem={onDeleteItem}
          />
        );
      }
      return (
        <div className="w-full h-full flex flex-col bg-white overflow-hidden">
          <div
            className="overflow-auto flex-1 table-sticky-header"
            onMouseDown={handleFormGridMouseDown}
          >
            <table
              ref={tableRef}
              onFocusCapture={handleFormTableFocusCapture}
              className="w-full min-w-[1120px] table-fixed text-left dense-table border-collapse text-[11.5px] xl-grid xl-grid-no-hover"
            >
              <thead className="sticky top-0 z-10 bg-neutral-100 [&_th]:bg-neutral-100 [&_th]:!px-1 text-neutral-700 font-semibold text-[10.5px] uppercase tracking-tight select-none border-b border-neutral-300">
                <tr className="divide-x divide-neutral-200">
                  <th className="w-7 text-center" scope="col">
                    #
                  </th>
                  <th className="w-[116px]" scope="col">
                    Mã vật tư
                  </th>
                  <th className="w-auto" scope="col">
                    Tên vật tư
                  </th>
                  <th className="w-[42px] text-center" scope="col">
                    Đvt
                  </th>
                  <th className="w-[66px] text-right" scope="col">
                    Số lượng
                  </th>
                  {!isWarehouse && (
                    <th className="w-[46px] text-center" scope="col">
                      {isReturn ? "TK Nợ" : "TK Có"}
                    </th>
                  )}
                  <th className="w-[56px] text-center" scope="col">
                    Kho
                  </th>
                  <th className="w-[56px] text-right" scope="col">
                    Số tấm
                  </th>
                  <th className="w-[44px] text-right" scope="col">
                    Hệ số
                  </th>
                  <th className="w-[66px] text-right" scope="col">
                    {isReturn ? "SL nhập" : "SL bán"}
                  </th>
                  {!isWarehouse && (
                    <>
                      <th className="w-[96px] text-right" scope="col">
                        Đơn giá
                      </th>
                      <th className="w-[108px] text-right" scope="col">
                        Thành tiền
                      </th>
                      <th className="w-[44px] text-center" scope="col">
                        CK %
                      </th>
                    </>
                  )}
                  <th className="w-7 text-center" scope="col">
                    TT
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 font-sans text-neutral-900 font-semibold">
                {items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isWarehouse ? 10 : 14}
                      className="px-4 py-8 text-center text-neutral-400 italic text-xs font-sans"
                    >
                      Không có dòng mặt hàng nào.{" "}
                      {editable && onAddItem && (
                        <button
                          type="button"
                          onClick={onAddItem}
                          className="text-primary-700 underline font-semibold ml-1 cursor-pointer"
                        >
                          Thêm dòng mới
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => (
                    <DetailGridFormRow
                      key={it.stt0 || idx}
                      item={it}
                      idx={idx}
                      isActive={idx === currentActiveRow}
                      editable={editable}
                      isWarehouse={isWarehouse}
                      isReturn={isReturn}
                      currency={currency}
                      highlightSpecs={highlightSpecs}
                      itemsRef={itemsRef}
                      maVtInputRefs={maVtInputRefs}
                      firstMaVtRef={firstMaVtRef}
                      fetchVatTuOptions={fetchVatTuOptions}
                      fetchKhoOptionsLocal={fetchKhoOptionsLocal}
                      onSelectRow={handleSelectRow}
                      onApplyRow={applyRow}
                      onEnrichVatTuRow={enrichVatTuRow}
                      onCellNavigate={handleCellNavigate}
                      onCellKeyDown={handleCellKeyDown}
                      onReadOnlyKeyDown={handleReadOnlyCellKeyDown}
                      onReadOnlyCopy={handleReadOnlyCopy}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    return (
      <DetailGridListView
        items={items}
        currency={currency}
        embedded={embedded}
        isWarehouse={isWarehouse}
        isReturn={isReturn}
        currentActiveRow={currentActiveRow}
        tableRef={tableRef}
        onSelectRow={handleSelectRow}
        onKeyDown={handleReadOnlyCellKeyDown}
        onCopy={handleReadOnlyCopy}
      />
    );
  },
);

DetailGrid.displayName = "DetailGrid";
