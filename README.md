# Khởi động Tiếng Việt 1

Website trò chơi khởi động trước giờ học Tiếng Việt lớp 1, đi kèm sáng kiến v2.0.

## Chạy

Cần Docker Desktop (hoặc Docker Engine có Compose).

1. Chép `.env.example` thành `.env`, đặt `TEACHER_PIN` (ít nhất 6 ký tự).
2. Chạy `docker compose up -d --build`, rồi mở <http://127.0.0.1:8090>.

Cho các máy khác trong trường dùng: đặt `BIND_ADDR=0.0.0.0` trong `.env`, chạy lại lệnh trên, rồi mở `http://<địa chỉ IP của máy chủ>:8090`. Chỉ dùng trong mạng nội bộ; muốn đưa ra Internet phải đặt sau HTTPS.

## Dữ liệu

SQLite nằm trong volume `vui-hoc-tieng-viet_data`. Không lưu tên học sinh. `docker compose down` giữ nguyên dữ liệu; `docker compose down -v` xoá hết.

Sao lưu: `docker compose stop && docker compose cp web:/data/app.db ./sao-luu.db && docker compose start`

## Chuyển sang máy hoặc nền tảng khác

`initial.db` chứa sẵn lớp, bài học, câu hỏi, bảng hoa và phản hồi tại thời điểm xuất. Khi chạy lần đầu mà chưa có dữ liệu, website tự nạp tệp này; nếu đã có dữ liệu thì giữ nguyên, không ghi đè.

- Cập nhật tệp từ website đang chạy: `docker compose exec -T web node export-db.mjs > initial.db`, rồi build lại.
- Nền tảng cần chạy được Dockerfile, có **ổ đĩa lưu lâu dài gắn vào `/data`** (không có thì dữ liệu mất mỗi lần deploy lại) và ghi được bởi người dùng `node` (uid 1000).
- Biến môi trường: `TEACHER_PIN` (bắt buộc, ít nhất 6 ký tự), `PORT` (mặc định 3000), `INITIAL_DB` (nếu đặt tệp ở nơi khác).
- Chỉ chạy một bản (instance), vì dữ liệu là một tệp SQLite.

## Kiểm thử

`npm test` (Node 24 trở lên, không cần cài gói).
