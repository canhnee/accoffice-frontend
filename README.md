# AccOffice Frontend

React 19, TypeScript, Vite và Tailwind CSS.

Xem [hướng dẫn chạy local](../../docs/README.md#chạy-local) để bật PostgreSQL, MinIO và backend. Từ thư mục frontend chạy các lệnh sau.

```powershell
npm.cmd ci
npm.cmd run dev
```

Giao diện tại http://localhost:5173, proxy /api tới http://127.0.0.1:8080. Vite dùng cổng cố định để giữ đúng URL cấu hình CORS. Trang đăng nhập có nút đăng nhập nhanh bằng admin/admin123 khi VITE_DEV_QUICK_LOGIN=true. Cờ này được bật sẵn trong cấu hình local và .env.example.

```powershell
npm.cmd run build
```

File .env.local cấu hình VITE_API_BASE_URL=/api được Git bỏ qua. Thay đổi cổng backend cần cập nhật proxy trong vite.config.ts.
