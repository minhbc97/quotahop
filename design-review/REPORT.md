# Báo cáo fix round — `design-t3-refresh`

## Kết quả theo danh sách yêu cầu

1. **Mặc định engine khi tạo agent:** Đã sửa trường hợp chọn Codex rõ ràng không còn kế thừa model của Claude. API production trên data tạm xác nhận agent mới có `engine=codex`, command `codex` và tham số catalog của Codex. Trường hợp không truyền engine tiếp tục dùng engine mặc định workspace; test helper xác nhận cả hai trường hợp.
2. **Đổi engine và model:** Đổi engine sẽ xóa model cũ; fallback cũng được xóa khi trùng engine chính mới. Đã thao tác trên workspace tạm và xác nhận ô model rỗng sau khi đổi.
3. **Engine mặc định:** Engine hiện tại có badge `Default`; engine khác dùng nút `Set as default`.
4. **Catalog engine cố định:** Đã bỏ nút và dialog `Add engine` giả.
5. **First-run wizard:** Sau khi tạo Lead, có thể đóng bằng X/Esc. Bước cuối có thể bỏ qua mà không gửi request. Wizard vẫn mở lại được từ Settings; trước khi tạo Lead, wizard tiếp tục được ép hoàn tất.
6. **Project step:** Khi workspace đã có tên và repo, Project được lược bỏ; chỉ số tiến trình được tính lại theo số bước còn lại.
7. **Trạng thái engine:** Hiển thị `Checking…` trong lúc truy vấn trạng thái đang tải.
8. **Độ tương phản viền:** Token `--border` được làm dịu, còn `--input` và viền control giữ rõ. Tỉ lệ được ghi trong [contrast.md](contrast.md).
9. **Sidebar:** Nav đang chọn dùng nền accent dịu cùng dấu nhấn primary, không còn nền xanh đặc.
10. **Home:** Nút Needs you không còn bóng kiểu comic.
11. **Settings:** Bố cục một cột có giới hạn chiều rộng; từng mục có mô tả, các cài đặt được chia section với nút lưu tương ứng, và breadcrumb phản ánh mục đang chọn.
12. **Ảnh design review:** Đã xem Home, Inbox, Engines, Workflows, Settings và các bước wizard trong giao diện chạy thật ở light/dark. Ảnh được trả về như hình xem trong phiên UI nhưng công cụ hiện có không cung cấp cách lưu ảnh đó vào đường dẫn repo; thử điều hướng tới URL `data:` để xuất bị browser chặn. Vì vậy không có bộ PNG ở `design-review/`. Dialog Add engine không còn tồn tại nên không có dialog để chụp.
13. **Tài liệu contrast:** Đã tạo [contrast.md](contrast.md), gồm các cặp token light/dark và ngưỡng đối chiếu.

## Kiểm tra

- API trên production build với thư mục data tạm: tạo workspace và agent Codex, kiểm tra engine/command/args; không gửi message.
- Wizard: xác nhận Project được bỏ qua khi workspace đã có tên và repo; tạo Lead không gửi nội dung; đóng wizard, mở lại từ Settings, bỏ qua bước gửi request. Inbox vẫn trống.
- UI: xem trang chủ, Inbox, Engines, Workflows, Settings ở cả light/dark; kiểm tra đổi engine, nút default và lưu Settings.
- `npm run check`: đạt.
- `npm run build`: đạt; Vite báo cảnh báo chunk lớn hơn 500 kB.
- `npm test`: còn thất bại tại `scripts/test-workflow.ts:75` (`did not settle`), trong test dừng lượt writer; call path ở dòng 563. Lỗi này đã xuất hiện trước fix round. Không chỉnh runner/bus trong vòng sửa này.
- `scripts/test-engine-settings.ts`: đạt khi chạy riêng.

