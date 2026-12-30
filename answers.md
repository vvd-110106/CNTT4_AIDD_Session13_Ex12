# Bài 12: Soát diff refactor và tìm thay đổi hành vi bị lọt test

## 1. Kết quả kiểm tra ban đầu

- Áp `docs/refactor.diff` trên nhánh riêng `refactor-diff-review` (`git apply docs/refactor.diff`).
- Chạy `npm test`: **27/27 test pass** ở cả bản trước (`evidence/test-before-diff.txt`) lẫn bản sau (`evidence/test-after-diff.txt`), dù thực tế diff đã âm thầm thay đổi **4 hành vi API** (5 trường hợp quan sát được).
- Nguyên nhân: bộ test hiện có chưa phủ các trường hợp sắp xếp cùng ngày khi lọc `owner`, giữ khoảng trắng ở `owner`/`title`, gọi hủy bằng `POST`, và hủy lặp lại / hủy `scope: "following"` trên lịch đã `cancelled`.

## 2. Bảng các chỗ khác nhau về hành vi (đã chứng minh bằng yêu cầu HTTP thực tế)

(Kết quả chạy lệnh chứng minh trực tiếp bản trước vs bản sau lưu tại `evidence/before-vs-after-proof.txt`.)

| Chỗ khác | Yêu cầu thử | Trước (`master`) | Sau (`refactor-diff-review`) | Giữ hay bỏ |
|---|---|---|---|---|
| 1. `GET /api/bookings?owner=...` bỏ `b.start_time ASC` trong `ORDER BY` (`server/bookings.js:26`) | Tạo lịch `14:00–15:00` (`Chieu`) trước, rồi `09:00–10:00` (`Sang`) cùng ngày `2027-06-01` cho `owner: "An"`, sau đó gọi `GET /api/bookings?owner=An` | `200` — trả `Sang (09:00)` trước, `Chieu (14:00)` sau | `200` — trả `Chieu (14:00)` trước, `Sang (09:00)` sau (theo `id ASC`) | **Bỏ** — lỗi rõ ràng khi tách code, làm lệch thứ tự giờ trong ngày so với bản cũ và so với `GET /api/bookings` không lọc `owner` |
| 2. `POST /api/bookings` (đặt đơn) tự ý `.trim()` `owner` và `title` khi lưu DB (`server/bookings.js:67`) | Gửi `POST /api/bookings` với `owner: "  Binh  "`, `title: "  Hop nhom  "`, rồi gọi `GET /api/bookings` và `GET /api/bookings?owner=Binh` | Lưu nguyên `"  Binh  "` / `"  Hop nhom  "`; `GET ?owner=Binh` trả `0` kết quả | Lưu `"Binh"` / `"Hop nhom"`; `GET ?owner=Binh` trả `1` kết quả (nhưng nhánh `repeatWeekly: true` vẫn không `.trim()`) | **Bỏ** trong bản refactor — dù nghe hợp lý nhưng làm đổi dữ liệu API và thiếu nhất quán với nhánh lặp tuần; nếu muốn chuẩn hóa đầu vào phải tách thành task riêng |
| 3. Hủy lịch bỏ hỗ trợ HTTP `POST`, chỉ còn nhận `PATCH` (`server/bookings.js:124`) | Tạo lịch tương lai (`id=7`) rồi gửi `POST /api/bookings/7/cancel` với body `{}` | `200` `{"ok":true,"id":7,"status":"cancelled","cancelledIds":[7]}` | `404` `{"error":"Không tìm thấy"}` (lịch không bị hủy) | **Bỏ** — làm gãy client đang gọi `POST /api/bookings/:id/cancel` |
| 4a. `PATCH /api/bookings/:id/cancel` lần 2 trên lịch tương lai đã `cancelled` (`server/bookings.js:144`) | Tạo lịch tương lai (`id=8`), gọi `PATCH /api/bookings/8/cancel` lần 1 (`200`), gọi tiếp `PATCH /api/bookings/8/cancel` lần 2 | `200` `{"ok":true,"id":8,"status":"cancelled","cancelledIds":[]}` (idempotent) | `409` `{"error":"Lịch này đã được hủy"}` | **Bỏ** trong bản refactor — đổi mã trạng thái từ `200` sang `409` phá vỡ tính idempotent; nếu muốn đổi hành vi phải tách thành task riêng |
| 4b. `PATCH /api/bookings/:id/cancel` với `{"scope":"following"}` từ bản ghi neo đã `cancelled` trong chuỗi lặp tuần (`server/bookings.js:144`) | Tạo chuỗi 3 tuần (`id=9,10,11`), hủy riêng `id=9` (`scope: "single"`), rồi gọi `PATCH /api/bookings/9/cancel` với `{"scope":"following"}` | `200` `{"ok":true,"id":9,"status":"cancelled","cancelledIds":[10,11]}` (hủy tiếp các buổi sau) | `409` `{"error":"Lịch này đã được hủy"}` (các buổi `10, 11` vẫn bị giữ `booked`) | **Bỏ** — chặn luôn luồng hủy các buổi còn lại của chuỗi |

## 3. Bản refactor giữ nguyên hành vi và bộ test bổ sung

- Đã làm lại bản refactor sạch trên nhánh `master`: tách toàn bộ route `/api/bookings` từ `server/index.js` sang `server/bookings.js` và giữ nguyên 100% hành vi API ban đầu (không đổi `ORDER BY`, không `.trim()`, giữ cả `PATCH` và `POST` cho cancel, giữ idempotent & `scope: "following"` khi bản ghi đã `cancelled`).
- Đã bổ sung 5 test hồi quy trong `tests/refactor-behavior.test.js` cho đủ 4 nhóm hành vi (5 ca) vừa phát hiện.
- Kết quả xác minh sau refactor sạch (`evidence/test-after-clean-refactor.txt` và `evidence/build-after-clean-refactor.txt`): **32/32 test pass**, `npm run build` thành công.
