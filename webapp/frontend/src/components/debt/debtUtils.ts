import {
  DebtLedgerData,
  DebtLedgerEntry,
  DebtReconciliationData,
} from "../../types/debt";
import { formatDate, formatNumber2 } from "../../lib/format";

export const SESSION_FROM_KEY = "debtPanel.fromDate";
export const SESSION_TO_KEY = "debtPanel.toDate";
export const SESSION_MAX_KEY = "debtPanel.isMaximized";

/**
 * Class dùng chung cho 3 dòng tổng hợp (Dư đầu kỳ / Phát sinh trong kỳ / Dư cuối kỳ)
 * để đồng bộ giao diện bảng Excel Grid giữa DebtPanel và DebtReconciliationPanel.
 */
export const DEBT_SUMMARY_ROW_CLASSES = {
  opening:
    "[&>td.xl-cell]:!bg-sky-50 [&>td.xl-rowhead]:!bg-sky-100 [&>td.xl-rowhead]:!text-sky-900 [&>td.xl-rowhead]:!font-bold [&>td]:!border-b [&>td]:!border-sky-200",
  period:
    "[&>td.xl-cell]:!bg-amber-50 [&>td.xl-rowhead]:!bg-amber-100 [&>td.xl-rowhead]:!text-amber-900 [&>td.xl-rowhead]:!font-bold",
  closing:
    "[&>td.xl-cell]:!bg-blue-100 [&>td.xl-rowhead]:!bg-blue-200 [&>td.xl-rowhead]:!text-primary-950 [&>td.xl-rowhead]:!font-bold [&>td]:!border-t [&>td]:!border-blue-300",
} as const;

export const DEBT_SUMMARY_CARD_CLASSES = {
  opening: {
    box: "rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5",
    label: "text-[10px] font-bold uppercase text-sky-800",
    value: "font-mono font-bold text-primary-950",
  },
  closing: {
    box: "rounded-lg border border-blue-300 bg-blue-100 px-2.5 py-1.5",
    label: "text-[10px] font-bold uppercase text-primary-900",
    value: "font-mono font-bold text-primary-950",
  },
  periodDebit: {
    box: "rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1",
    label: "text-[10px] font-bold uppercase text-amber-800",
    value: "font-mono font-bold text-amber-950",
  },
  periodCredit: {
    box: "rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1",
    label: "text-[10px] font-bold uppercase text-emerald-700",
    value: "font-mono font-bold text-emerald-800",
  },
} as const;

export function getCurrentMonthBounds(): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  const mm = String(m + 1).padStart(2, "0");
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

export function getInitialDateBounds(): { start: string; end: string } {
  const defaults = getCurrentMonthBounds();
  try {
    const savedFrom = window.sessionStorage.getItem(SESSION_FROM_KEY);
    const savedTo = window.sessionStorage.getItem(SESSION_TO_KEY);
    return {
      start:
        savedFrom && /^\d{4}-\d{2}-\d{2}$/.test(savedFrom)
          ? savedFrom
          : defaults.start,
      end:
        savedTo && /^\d{4}-\d{2}-\d{2}$/.test(savedTo)
          ? savedTo
          : defaults.end,
    };
  } catch {
    return defaults;
  }
}

export function formatSpaceNumber(val: number | undefined | null): string {
  const num = Math.round(Number(val) || 0);
  const absStr = Math.abs(num)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return num < 0 ? `-${absStr}` : absStr;
}

export function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsvRows(
  filename: string,
  csvRows: (string | number)[][],
): void {
  const csvContent = csvRows
    .map((row) => row.map(escapeCsvCell).join(","))
    .join("\r\n");

  const blob = new Blob(["\uFEFF", csvContent], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeHtml(raw: string | number | null | undefined): string {
  const str = raw === null || raw === undefined ? "" : String(raw);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function exportDebtLedgerCsv(params: {
  ledger: DebtLedgerData | null;
  fallbackCode: string;
  tenDt: string;
  fromDate: string;
  toDate: string;
}): void {
  const { ledger, fallbackCode, tenDt, fromDate, toDate } = params;
  const code = (ledger?.ma_dt || fallbackCode || "ALL").trim();
  const customerName = tenDt || ledger?.ten_dt || "";
  const entries: DebtLedgerEntry[] = ledger?.entries || [];

  let running = ledger?.du_dau || 0;
  const csvRows: (string | number)[][] = [
    [`SỔ CHI TIẾT CÔNG NỢ PHẢI THU (TK ${ledger?.tk || "131"})`],
    [
      `Đối tượng: ${code}${customerName ? ` - ${customerName}` : ""}`,
      `Từ ngày: ${formatDate(fromDate)}`,
      `Đến ngày: ${formatDate(toDate)}`,
    ],
    [],
    ["Mã CT", "Ngày", "Số phiếu", "Diễn giải", "Ps tăng", "Ps giảm", "Lũy kế"],
    [
      "",
      "",
      "",
      "Dư đầu kỳ",
      ledger && ledger.du_dau_tang > 0 ? Math.round(ledger.du_dau_tang) : "",
      ledger && ledger.du_dau_giam > 0 ? Math.round(ledger.du_dau_giam) : "",
      ledger ? Math.round(ledger.du_dau) : "",
    ],
  ];

  for (const en of entries) {
    running =
      en.luy_ke !== undefined
        ? en.luy_ke
        : running + (Number(en.ps_tang) || 0) - (Number(en.ps_giam) || 0);
    csvRows.push([
      en.ma_ct || "",
      formatDate(en.ngay_ct),
      en.so_ct || "",
      en.dien_giai || "",
      en.ps_tang !== 0 ? Math.round(en.ps_tang) : "",
      en.ps_giam !== 0 ? Math.round(en.ps_giam) : "",
      Math.round(running),
    ]);
  }

  csvRows.push(
    [
      "",
      "",
      "",
      "Phát sinh trong kỳ",
      Math.round(ledger?.tong_ps_tang || 0),
      Math.round(ledger?.tong_ps_giam || 0),
      "",
    ],
    [
      "",
      "",
      "",
      "Dư cuối kỳ",
      Math.round(ledger?.du_cuoi_tang || 0),
      Math.round(ledger?.du_cuoi_giam || 0),
      Math.round(ledger?.du_cuoi || 0),
    ],
  );

  downloadCsvRows(`SoChiTietCongNo_${code}_${fromDate}_${toDate}.csv`, csvRows);
}

export function exportDebtReconciliationCsv(params: {
  data: DebtReconciliationData | null;
  fallbackCode: string;
  tenDt: string;
  fromDate: string;
  toDate: string;
}): void {
  const { data, fallbackCode, tenDt, fromDate, toDate } = params;
  const code = (data?.ma_dt || fallbackCode || "ALL").trim();
  const customerName = tenDt || data?.ten_dt || "";
  const entries = data?.entries || [];

  const csvRows: (string | number)[][] = [
    [`ĐỐI CHIẾU CÔNG NỢ CHI TIẾT (TK ${data?.tk || "131"})`],
    [
      `Đối tượng: ${code}${customerName ? ` - ${customerName}` : ""}`,
      `Từ ngày: ${formatDate(fromDate)}`,
      `Đến ngày: ${formatDate(toDate)}`,
    ],
    [],
    [
      "Mã",
      "Ngày",
      "Số",
      "Diễn giải",
      "Số lượng",
      "Đơn giá",
      "Thành tiền",
      "Ps nợ",
      "Ps có",
    ],
    [
      "",
      "",
      "",
      "Dư đầu kỳ",
      "",
      "",
      "",
      data && data.du_dau_tang > 0 ? Math.round(data.du_dau_tang) : "",
      data && data.du_dau_giam > 0 ? Math.round(data.du_dau_giam) : "",
    ],
  ];

  for (const en of entries) {
    csvRows.push([
      en.ma_ct || "",
      formatDate(en.ngay_ct),
      en.so_ct || "",
      en.dien_giai || "",
      "",
      "",
      "",
      en.ps_tang !== 0 ? Math.round(en.ps_tang) : "",
      en.ps_giam !== 0 ? Math.round(en.ps_giam) : "",
    ]);
    for (const item of en.items || []) {
      const ckTag =
        item.chiet_khau > 0 ? ` (CK ${Math.round(item.chiet_khau)}%)` : "";
      csvRows.push([
        "",
        "",
        "",
        `  ${item.ten_vt || item.ma_vt}${ckTag}`,
        Number(item.so_luong || 0),
        Math.round(item.don_gia || 0),
        Math.round(item.thanh_tien || 0),
        "",
        "",
      ]);
    }
  }

  csvRows.push(
    [
      "",
      "",
      "",
      "Phát sinh trong kỳ",
      "",
      "",
      "",
      Math.round(data?.tong_ps_tang || 0),
      Math.round(data?.tong_ps_giam || 0),
    ],
    [
      "",
      "",
      "",
      "Dư cuối kỳ",
      "",
      "",
      "",
      Math.round(data?.du_cuoi_tang || 0),
      Math.round(data?.du_cuoi_giam || 0),
    ],
  );

  downloadCsvRows(`DoiChieuCongNoChiTiet_${code}_${fromDate}_${toDate}.csv`, csvRows);
}

export function printDebtReconciliation(params: {
  data: DebtReconciliationData | null;
  fallbackCode: string;
  tenDt: string;
  fromDate: string;
  toDate: string;
}): void {
  const { data, fallbackCode, tenDt, fromDate, toDate } = params;
  const code = (data?.ma_dt || fallbackCode || "").trim();
  const customerName = tenDt || data?.ten_dt || "";
  const entries = data?.entries || [];

  const rowsHtml: string[] = [];
  rowsHtml.push(`
    <tr class="opening">
      <td class="c"></td>
      <td class="c"></td>
      <td class="c"></td>
      <td><b>Dư đầu kỳ</b></td>
      <td class="r"></td>
      <td class="r"></td>
      <td class="r"></td>
      <td class="r num"><b>${data && data.du_dau_tang > 0 ? escapeHtml(formatSpaceNumber(data.du_dau_tang)) : ""}</b></td>
      <td class="r num"><b>${data && data.du_dau_giam > 0 ? escapeHtml(formatSpaceNumber(data.du_dau_giam)) : ""}</b></td>
    </tr>
  `);

  for (const en of entries) {
    rowsHtml.push(`
      <tr class="group">
        <td class="c">${escapeHtml(en.ma_ct)}</td>
        <td class="c num">${escapeHtml(formatDate(en.ngay_ct))}</td>
        <td class="c">${escapeHtml(en.so_ct)}</td>
        <td>${escapeHtml(en.dien_giai)}</td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r num">${en.ps_tang !== 0 ? escapeHtml(formatSpaceNumber(en.ps_tang)) : ""}</td>
        <td class="r num">${en.ps_giam !== 0 ? escapeHtml(formatSpaceNumber(en.ps_giam)) : ""}</td>
      </tr>
    `);
    for (const it of en.items || []) {
      const ckTag =
        it.chiet_khau > 0 ? ` (CK ${Math.round(it.chiet_khau)}%)` : "";
      rowsHtml.push(`
        <tr class="item">
          <td class="c"></td>
          <td class="c"></td>
          <td class="c"></td>
          <td class="indent">${escapeHtml(`${it.ten_vt || it.ma_vt}${ckTag}`)}</td>
          <td class="r num">${escapeHtml(formatNumber2(it.so_luong))}</td>
          <td class="r num">${escapeHtml(formatSpaceNumber(it.don_gia))}</td>
          <td class="r num">${escapeHtml(formatSpaceNumber(it.thanh_tien))}</td>
          <td class="r"></td>
          <td class="r"></td>
        </tr>
      `);
    }
  }

  const html = `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Đối chiếu công nợ chi tiết - ${escapeHtml(code)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 11px; margin: 0; }
  h1 { text-align: center; font-size: 15px; margin: 0 0 4px; color: #1e3a8a; text-transform: uppercase; }
  .sub { text-align: center; font-size: 11px; margin-bottom: 10px; color: #334155; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #cbd5e1; padding: 3px 6px; vertical-align: middle; }
  thead th { background: #f1f5f9; color: #1e3a8a; font-size: 10.5px; text-transform: uppercase; }
  tr.opening td { background: #eff6ff; color: #1e3a8a; }
  tr.group td { background: #f8fafc; font-weight: 600; color: #1e3a8a; }
  tr.item td.indent { padding-left: 18px; }
  tr.period td { background: #f1f5f9; font-weight: 700; color: #1e3a8a; }
  tr.closing td { background: #1e3a8a; color: #ffffff; font-weight: 700; border-color: #1e40af; }
  .c { text-align: center; }
  .r { text-align: right; }
  .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .muted { color: #94a3b8; }
  .sign { margin-top: 18px; display: flex; justify-content: space-between; text-align: center; page-break-inside: avoid; }
  .sign > div { width: 30%; }
  .sign-title { font-weight: 700; margin-bottom: 48px; }
</style>
</head>
<body>
  <h1>ĐỐI CHIẾU CÔNG NỢ CHI TIẾT (TK ${escapeHtml(data?.tk || "131")})</h1>
  <div class="sub">
    Đối tượng: <b>${escapeHtml(code)}${customerName ? ` - ${escapeHtml(customerName)}` : ""}</b>
    &nbsp;·&nbsp; Từ ngày <b>${escapeHtml(formatDate(fromDate))}</b> đến <b>${escapeHtml(formatDate(toDate))}</b>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:36px">Mã</th>
        <th style="width:74px">Ngày</th>
        <th style="width:72px">Số</th>
        <th>Diễn giải</th>
        <th style="width:62px">SL</th>
        <th style="width:78px">Đơn giá</th>
        <th style="width:88px">Thành tiền</th>
        <th style="width:88px">Ps nợ</th>
        <th style="width:82px">Ps có</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml.join("")}
      <tr class="period">
        <td class="c"></td>
        <td class="c"></td>
        <td class="c"></td>
        <td>Phát sinh trong kỳ</td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r num">${escapeHtml(formatSpaceNumber(data?.tong_ps_tang || 0))}</td>
        <td class="r num">${escapeHtml(formatSpaceNumber(data?.tong_ps_giam || 0))}</td>
      </tr>
      <tr class="closing">
        <td class="c"></td>
        <td class="c"></td>
        <td class="c"></td>
        <td>DƯ CUỐI KỲ</td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r"></td>
        <td class="r num">${escapeHtml(formatSpaceNumber(data?.du_cuoi_tang || 0))}</td>
        <td class="r num">${escapeHtml(formatSpaceNumber(data?.du_cuoi_giam || 0))}</td>
      </tr>
    </tbody>
  </table>
  <div class="sign">
    <div><div class="sign-title">Người lập biểu</div></div>
    <div><div class="sign-title">Kế toán công nợ</div></div>
    <div><div class="sign-title">Xác nhận khách hàng</div></div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 150);
}
