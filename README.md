# AccOffice Frontend

React 19, TypeScript, Vite và Tailwind CSS.

Xem [hướng dẫn chạy local](../../docs/LOCAL-DEVELOPMENT.md) để bật PostgreSQL, MinIO và backend. Từ thư mục frontend chạy các lệnh sau.

```powershell
npm.cmd ci
npm.cmd run dev
```

Giao diện tại http://localhost:5173, proxy /api tới http://127.0.0.1:8080. Vite dùng cổng cố định để giữ đúng URL cấu hình CORS. Mật khẩu quản trị khởi tạo nằm trong docs/.local/access.md sau khi chạy script khởi tạo.

```powershell
npm.cmd run build
```

File .env.local cấu hình VITE_API_BASE_URL=/api được Git bỏ qua. Thay đổi cổng backend cần cập nhật proxy trong vite.config.ts.
