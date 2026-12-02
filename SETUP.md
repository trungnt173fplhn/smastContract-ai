# Hướng dẫn Cài đặt & Khởi chạy Dự án (Cho Người mới Clone)

Tài liệu này hướng dẫn từng bước để cài đặt, kết nối **MySQL + phpMyAdmin**, nạp dữ liệu mẫu và chạy **Smart Contract AI** trên máy cá nhân sau khi `git clone`.

---

## 1. Yêu cầu Môi trường

- **Git**
- **Node.js `20.x` LTS trở lên** (đi kèm `npm` >= 10)
- **MySQL `8.0`** (cài qua một trong các cách: **Laragon / XAMPP** trên Windows kèm sẵn phpMyAdmin, **Docker**, hoặc MySQL Server độc lập)

Kiểm tra nhanh trong terminal:
```bash
node -v
npm -v
```

---

## 2. Clone Mã nguồn & Cài thư viện

```bash
git clone https://github.com/trungnt173fplhn/smastContract-ai.git
cd smastContract-ai
npm ci
```

---

## 3. Tạo Cơ sở dữ liệu MySQL (và phpMyAdmin nếu cần)

Chọn **1 trong 3 cách** dưới đây:

### Cách A: Dùng Laragon / XAMPP trên Windows (có sẵn phpMyAdmin)
1. Mở **Laragon** (hoặc **XAMPP Control Panel**) và bấm **Start MySQL** (và **Apache** nếu muốn mở phpMyAdmin).
2. Mở trình duyệt vào `http://localhost/phpmyadmin/` (Laragon/XAMPP mặc định user `root`, mật khẩu trống).
3. Tạo mới một Database tên **`smart_contract_ai`** với bảng mã **`utf8mb4_unicode_ci`**.

### Cách B: Dùng Docker (chạy nhanh cả MySQL 8 + phpMyAdmin)
```bash
# Chạy MySQL 8 trên cổng 3306
docker run -d --name scai-mysql -p 3306:3306 \
  -e MYSQL_ROOT_PASSWORD=rootpass \
  -e MYSQL_DATABASE=smart_contract_ai \
  mysql:8.0 --character-set-server=utf8mb4 --collation-server=utf8mb4_unicode_ci

# (Tùy chọn) Chạy phpMyAdmin tại http://localhost:8080
docker run -d --name scai-pma --link scai-mysql:db -p 8080:80 phpmyadmin:5.2
```
*(Nếu dùng cách này, trong file `.env` ở Bước 4 hãy đặt `DATABASE_URL="mysql://root:rootpass@127.0.0.1:3306/smart_contract_ai"`).*

### Cách C: Dùng MySQL CLI có sẵn trên máy
```bash
mysql -h 127.0.0.1 -P 3306 -u root -p -e "CREATE DATABASE IF NOT EXISTS smart_contract_ai CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

---

## 4. Cấu hình Biến môi trường (`.env`)

1. Tạo file `.env` từ file mẫu:
   - **macOS / Linux / Git Bash**:
     ```bash
     cp .env.example .env
     ```
   - **Windows PowerShell**:
     ```powershell
     Copy-Item .env.example .env
     ```

2. Sinh chuỗi bí mật `SESSION_SECRET` ngẫu nhiên bằng Node:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Mở `.env` và chỉnh lại các biến phù hợp với máy bạn:
   ```env
   # Nếu MySQL Laragon/XAMPP không có password:
   DATABASE_URL="mysql://root:@127.0.0.1:3306/smart_contract_ai"

   # Nếu MySQL có password (thay YOUR_PASSWORD):
   # DATABASE_URL="mysql://root:YOUR_PASSWORD@127.0.0.1:3306/smart_contract_ai"

   SESSION_SECRET="dan-chuoi-64-ky-tu-vua-sinh-vao-day"

   # Tùy chọn: API key Google Gemini (https://aistudio.google.com/apikey)
   # Nếu để trống, toàn bộ AI Review / Smart Redline / Copilot / Policy Radar vẫn hoạt động qua Rule Engine nội bộ.
   GEMINI_API_KEY=""

   APP_URL="http://127.0.0.1:3000"
   ```

---

## 5. Khởi tạo Bảng Prisma & Nạp Dữ liệu Demo

Chạy lần lượt các lệnh sau:

```bash
npx prisma generate
npx prisma db push
npm run db:seed
```

Khi thành công, terminal sẽ báo `Seed completed successfully.` và trong phpMyAdmin sẽ xuất hiện đủ **11 bảng** (`user`, `department`, `employeeprofile`, `contracttemplate`, `contract`, `renewalreview`, `signaturerecord`, `notification`, `policysource`, `policyupdate`, `auditlog`).

---

## 6. Chạy Ứng dụng & Đăng nhập Thử

Khởi động server phát triển:

```bash
npm run dev -- --port 3000 --hostname 127.0.0.1
```

Mở trình duyệt tại **`http://127.0.0.1:3000`** (tự chuyển về `/login`).
Có thể bấm nhanh 1 trong 4 thẻ tài khoản demo trên màn hình `/login` hoặc nhập tay (mật khẩu chung: **`SmartContract@2026`**):

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| **Nhân sự (`HR`)** | `hr@smartcontract.ai` | `SmartContract@2026` |
| **Trưởng bộ phận (`DEPT_HEAD`)** | `tech.lead@smartcontract.ai` | `SmartContract@2026` |
| **Giám đốc (`DIRECTOR`)** | `director@smartcontract.ai` | `SmartContract@2026` |
| **Nhân viên (`EMPLOYEE`)** | `thuha@smartcontract.ai` | `SmartContract@2026` |

Kiểm tra nhanh API Health Check: mở `http://127.0.0.1:3000/api/health` → trả về `{"ok":true,"database":"connected",...}`.

---

## 7. Chạy Bộ Kiểm thử (Verification)

```bash
# Kiểm tra ESLint + TypeScript + Unit tests
npm run lint
npm run typecheck
npm run test

# Build bản Production
npm run build

# Cài trình duyệt Playwright (chỉ cần 1 lần đầu) và chạy kiểm thử E2E
npx playwright install chromium
npm run test:e2e
# Sau khi E2E xong, chạy lại seed nếu muốn đưa DB về trạng thái ban đầu:
npm run db:seed
```

---

## 8. Khắc phục Lỗi Thường gặp

- **Lỗi `EPERM: operation not permitted, rename ... query_engine-windows.dll.node` trên Windows**:
  Do `npm run dev` đang chạy và giữ file DLL của Prisma. Hãy tắt `Ctrl+C` server dev trước rồi chạy lại `npx prisma generate`.
- **Lỗi kết nối MySQL `P1001: Can't reach database server`**:
  Kiểm tra lại MySQL đang bật trên cổng `3306`, đúng user/password trong `DATABASE_URL`, và đã tạo sẵn database `smart_contract_ai`.
- **Xuất file PDF bị lỗi font tiếng Việt trên Linux/Ubuntu**:
  Cài thêm gói font Unicode chuẩn cho `pdfkit`:
  ```bash
  sudo apt-get update && sudo apt-get install -y fonts-dejavu-core
  ```
- **Reset sạch toàn bộ dữ liệu demo**:
  ```bash
  npm run db:reset
  ```
