# Báo cáo review từ hội thoại mới (so sánh `master` và `refactor-diff-review`)

Khẳng định "giữ nguyên hành vi" trong `docs/refactor-report.md` là **KHÔNG chính xác**. Dù `npm test` vẫn pass 27/27, bản refactor đã âm thầm thay đổi hành vi API ở **4 vị trí** trong `server/bookings.js`:

1. **`GET /api/bookings?owner=...` — Mất sắp xếp theo `b.start_time ASC`**
   - Cũ (`master:server/index.js:101-103`): `ORDER BY b.date ASC, b.start_time ASC, b.id ASC`
   - Mới (`refactor-diff-review:server/bookings.js:25-27`): `ORDER BY b.date ASC, b.id ASC`

2. **`POST /api/bookings` (đặt đơn) — Tự ý `.trim()` `owner` và `title` khi lưu DB**
   - Cũ (`master:server/index.js:142-144`): lưu `owner, title` nguyên văn.
   - Mới (`refactor-diff-review:server/bookings.js:66-68`): lưu `owner.trim(), title.trim()` (nhưng nhánh `repeatWeekly: true` ở dòng 107 vẫn không `.trim()`).

3. **`POST /api/bookings/:id/cancel` — Bỏ hỗ trợ HTTP method `POST`, chỉ còn nhận `PATCH`**
   - Cũ (`master:server/index.js:200`): `if ((request.method === 'PATCH' || request.method === 'POST') && cancelMatch)`
   - Mới (`refactor-diff-review:server/bookings.js:124`): `if (request.method === 'PATCH' && cancelMatch)` -> `POST` trả `404`.

4. **`PATCH /api/bookings/:id/cancel` trên lịch đã `cancelled` — Thêm chặn sớm `409`**
   - Cũ (`master:server/index.js:215-246`): hủy lần 2 trả `200` với `cancelledIds: []` (idempotent); `scope: "following"` từ lịch đã hủy vẫn hủy tiếp các buổi `booked` phía sau.
   - Mới (`refactor-diff-review:server/bookings.js:144`): `if (existing.status === 'cancelled') return answer(response, 409, {error: 'Lịch này đã được hủy'});` -> phá vỡ idempotency và chặn hủy `scope: "following"`.
