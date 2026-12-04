# AGENTS.md — Quy định bắt buộc cho Agent khi làm việc tại `web_vfp`

> File này được nạp tự động ở đầu mỗi phiên làm việc. Agent **BẮT BUỘC** đọc và tuân thủ toàn bộ các quy định dưới đây trước khi phân tích, sửa code hoặc trả lời.

---

## 1. Tuyệt đối KHÔNG thay đổi SQL Server

1. **KHÔNG thêm, sửa, xóa bất kỳ thành phần nào trong SQL Server** khi chưa có sự đồng ý rõ ràng từ người dùng:
   - Cấm `CREATE`, `ALTER`, `DROP` đối với bảng, cột, index, view, trigger, stored procedure, function, constraint.
   - Cấm tự ý sửa hoặc vá dữ liệu cũ đang có trong database.
2. Mọi script/truy vấn kiểm tra DB phải là **READ-ONLY** (`SELECT ... WITH (NOLOCK)`).
3. Mọi bài toán hiệu năng, lọc, tìm kiếm, hiển thị hoặc nghiệp vụ mới phải **tối ưu và xử lý ở tầng Backend (`webapp/backend`) hoặc Frontend (`webapp/frontend`)**, không đẩy sang sửa schema/SQL.
4. Khi viết code Backend thao tác DB hiện hữu (chi tiết tham khảo `memory.md`):
   - Phân biệt đúng 3 DB: `VTSYS` (danh mục `DmDt`, `DmVt`, ...), `VP_2014` (chứng từ `CtBH`/`CtBH0`, `SoCai`/`SoCaiVT`, hàm `fn_TCVNToUnicode`/`fn_UnicodeToTCVN`), `KH_2014` (phiếu xuất kho).
   - Văn bản tiếng Việt trong SQL lưu chuẩn **TCVN3**: đọc phải bọc `VP_2014.dbo.fn_TCVNToUnicode(...)`, ghi phải chuyển Unicode → TCVN3 qua `fn_UnicodeToTCVN(...)`; cột `char(n)` phải `RTRIM`/`.strip()`.
   - Mọi `EXEC` Stored Procedure qua `pyodbc` bắt buộc có `SET NOCOUNT ON;`.
   - Khi lưu phiếu bán hàng: 4 cột giá vốn (`Gia_Nt`, `Gia`, `Tien_Nt`, `Tien`) **luôn để `NULL`**.
   - Nếu chạy test ghi trên DB thật: bắt buộc bọc transaction và `ROLLBACK` (không để lại dữ liệu rác).

---

## 2. Chuẩn giao diện bảng số liệu: Bắt buộc dùng Excel Grid

Mọi màn hình hiển thị **danh sách chứng từ, chi tiết hàng hóa/hạch toán, sổ cái, công nợ, báo cáo hoặc bảng số liệu** phải sử dụng chuẩn **Excel Grid** đồng bộ với toàn dự án (không dựng bảng HTML tĩnh thiếu điều hướng hoặc lệch phong cách):

1. **Tái sử dụng helper & style sẵn có**:
   - CSS grid & sticky header: `.xl-grid`, `.xl-cell`, `.xl-input`, `.table-sticky-header` trong `webapp/frontend/src/index.css`.
   - Điều hướng bàn phím kiểu Excel: `useExcelGridNav` (`webapp/frontend/src/components/ui/useExcelGridNav.ts`), `useVirtualExcelGrid` (`webapp/frontend/src/components/ui/useVirtualExcelGrid.ts`).
   - Ô dữ liệu chuẩn: `ReadOnlyGridInput` / `ReadOnlyGridCell`, `NumCell`, `VfpLookupCell`, `excelCell.ts`.
   - Tham chiếu mẫu chuẩn giao diện danh sách 2 tầng (master + detail + splitter tích hợp tổng hợp/phân trang): `VoucherList.tsx` và `CashVoucherList.tsx`.
2. **Yêu cầu UX bắt buộc trên bảng**:
   - Hỗ trợ di chuyển ô/dòng bằng phím mũi tên (`Up`/`Down`/`Left`/`Right`), `Enter`/`Tab`, `Ctrl+C` copy giá trị ô, highlight rõ dòng đang chọn.
   - Thanh kéo chia tỷ lệ danh sách / chi tiết (splitter) không được bị kích hoạt nhầm khi bấm nút phân trang, double-click hoặc chọn text bên trong (`stopPropagation` cho controls con).
   - Cột số lượng / đơn giá / thành tiền căn phải (`text-right`) và dùng font `font-mono` với formatter chuẩn dự án (`formatCurrency`, `formatSpaceNumber`, `formatDate`).
   - Nếu có giao diện Mobile (`useIsMobile`): bố cục gọn theo card/sheet, không chồng lấn hoặc tràn khung nhìn; kích thước input và nút bấm dễ chạm, tên hàng hóa/thông tin chính dễ đọc.

---

## 3. Quy trình kiểm tra & BẮT BUỘC hướng dẫn người dùng tự test

### 3.1 Agent tự kiểm tra kỹ thuật trước khi kết thúc
- **Frontend** (tại `webapp/frontend`): chạy `npx tsc --noEmit` và `npm run build`.
- **Backend** (tại `webapp/backend`, khi có sửa code Python): chạy `python -m pytest`.
- Lưu ý môi trường Windows PowerShell 5.1: dùng `;` thay cho `&&` khi ghép lệnh.
- Chỉ báo kết quả đạt đối với các lệnh đã thực sự chạy sau lần chỉnh sửa cuối cùng.

### 3.2 Hướng dẫn người dùng tự test sau mỗi tính năng / bản sửa lỗi
Khi hoàn thành một tính năng mới hoặc sửa xong lỗi giao diện/nghiệp vụ, Agent **BẮT BUỘC** bổ sung ở cuối câu trả lời mục **"Hướng dẫn bạn tự test"** ngắn gọn, rõ ràng gồm 3 phần:
1. **Đường dẫn / Màn hình cần mở**: Route URL (ví dụ `/sales-invoices`, `/cash/receipts`, ...) hoặc nút/phím tắt mở dialog tương ứng.
2. **Các bước thao tác cụ thể**: Làm theo thứ tự từng bước (nhập gì, bấm nút/phím tắt nào, kiểm tra cả desktop và mobile nếu có sửa responsive).
3. **Kết quả mong đợi**: Giao diện phải hiển thị thế nào, số liệu/công nợ/chứng từ nào phải khớp, kèm các case biên cần thử lại (như nhấn `F5` refresh trang, chuyển trang phân trang, chuyển tab nhanh, đóng mở lại form).

---

## 4. Quy chuẩn code & phối hợp trong dự án

- **Kiến trúc**: Backend FastAPI (`webapp/backend/`) · Frontend React + Vite + TypeScript + TailwindCSS (`webapp/frontend/`).
- **Tránh trùng lặp**: Ưu tiên tái sử dụng component/hook/config dùng chung (`TopHeaderBar`, `Button`, `Badge`, `apiCache`, `accountingModules.ts`, ...).
- **File tạm**: Nếu phải tạo file tạm để phân tích/thử nghiệm, đặt trong `scratch/` và dọn sạch khi hoàn tất.
- **Trả lời người dùng**: Ngắn gọn bằng tiếng Việt, gắn link file dạng clickable (`file:///...`) đúng đường dẫn đã kiểm chứng.
