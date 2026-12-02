# Smart Contract AI — Nền tảng Quản lý Nhân sự, Hợp đồng Thông minh & Ký số SHA-256

**Smart Contract AI** là hệ thống quản trị vòng đời nhân sự (HR), soạn thảo – gia hạn hợp đồng lao động đa loại, ký số điện tử bảo toàn tính toàn vẹn bằng **SHA-256**, giám sát chính sách lao động/BHXH tự động (**HR Policy Radar**), và tích hợp bộ công cụ **AI Suite 2.0** (tham vấn pháp chế theo Bộ luật Lao động Việt Nam 2019).

---

## 1. Công nghệ & Ngăn xếp Kỹ thuật

| Thành phần | Công nghệ sử dụng |
| :--- | :--- |
| **Frontend & Fullstack** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons |
| **Database & ORM** | MySQL 8.0, Prisma ORM (`prisma-client-js`) |
| **Bảo mật & Xác thực** | Băm mật khẩu `scrypt` + `timingSafeEqual`, Cookie `HttpOnly` ký `HMAC-SHA256`, RBAC 4 vai trò, SSRF Guard, Hash-Chain Audit Log |
| **AI Engine** | Google Gemini 2.5 Flash (JSON structured output) + Rule Engine fallback chuẩn BLLĐ 2019 |
| **Tài liệu & Xuất file** | `pdfkit` (hỗ trợ Unicode tiếng Việt), `docx` (Word), `exceljs` (Excel `.xlsx`), parser trích xuất nội dung `.docx`/`.pdf`/`.txt` |
| **Kiểm thử** | Vitest (Unit tests), Playwright (E2E Desktop / Tablet / Mobile + WCAG Contrast audit), ESLint, TypeScript |

---

## 2. Kiến trúc Dự án (Module / Service)

```text
├── prisma/
│   ├── schema.prisma              # Mô hình MySQL (User, EmployeeProfile, ContractTemplate, Contract, SignatureRecord, PolicySource, PolicyUpdate, AuditLog...)
│   └── seed.ts                    # Seed dữ liệu demo chuẩn 4 vai trò & lịch sử ký v1 -> v2
├── src/
│   ├── core/                      # Hạ tầng dùng chung
│   │   ├── ai/gemini-client.ts    # Client gọi Gemini 2.5 Flash JSON / Text
│   │   ├── db/prisma.ts           # Prisma Client singleton
│   │   └── security/              # auth.ts, crypto.ts, password.ts, rbac.ts, ssrf.ts
│   ├── modules/                   # Tách biệt theo từng miền nghiệp vụ (domain + service + UI)
│   │   ├── auth/                  # Đăng nhập / đăng xuất & audit auth
│   │   ├── employees/             # Hồ sơ nhân sự, onboarding tự động báo HR, che PII theo RBAC, xuất Excel
│   │   ├── contracts/             # Đa loại HĐ, tái ký v1->v2, ký số SHA-256, AI Suite 2.0, xuất PDF/DOCX
│   │   ├── templates/             # Quản lý thư viện mẫu hợp đồng có versioning
│   │   ├── signatures/            # Sổ lịch sử ký xuyên phiên bản & xác minh lại SHA-256
│   │   ├── policy-radar/          # Quét RSS/HTML chính thống, chống trùng SHA-256, AI phân tích tác động mẫu HĐ
│   │   ├── notifications/         # Thông báo đa vai trò & mốc gia hạn 45/30/3 ngày
│   │   ├── dashboard/             # Trung tâm điều hành theo vai trò
│   │   └── audit/                 # Nhật ký kiểm toán bất biến (SHA-256 Hash-Chain)
│   ├── shared/                    # AppShell (Light/Dark mode, responsive sidebar), RoleBadge
│   └── app/                       # Thin Next.js Pages & REST API Route Handlers (/api/*)
└── tests/
    ├── unit/                      # core.test.ts, policy-radar.test.ts, templates-and-signatures.test.ts, ai-copilot.test.ts
    └── e2e/                       # workflows.spec.ts, system-audit.spec.ts
```

---

## 3. Các Chức năng Chính

1. **Xác thực & Phân quyền RBAC 4 Vai trò (`/login`)**:
   - **HR (`HR`)**: Quản lý nhân sự, tạo/chỉnh sửa bản nháp hợp đồng, quản lý mẫu HĐ, chạy Policy Radar, quét mốc gia hạn và xuất báo cáo.
   - **Trưởng bộ phận (`DEPT_HEAD`)**: Xem nhân sự/hợp đồng thuộc phòng ban (PII nhạy cảm như CCCD/STK bị che tự động) và gửi đánh giá tái ký.
   - **Giám đốc (`DIRECTOR`)**: Phê duyệt cuối cùng, xem AI Executive Brief và thực hiện ký số điện tử.
   - **Nhân viên (`EMPLOYEE`)**: Khai báo hồ sơ onboarding, phản hồi gia hạn, ký xác nhận hợp đồng và tự kiểm tra hồ sơ của mình.
2. **Quản lý Đa dạng Loại Hợp đồng & Quy trình Tái ký 45 / 30 / 3 Ngày (`/contracts`, `/contracts/new`)**:
   - Hỗ trợ đầy đủ: **Hợp đồng Thử việc (`PROBATION`)**, **Hợp đồng Lao động (`FIXED_TERM_12M`, `FIXED_TERM_24M`, `INDEFINITE`)**, **Hợp đồng / Phụ lục Tăng lương (`SALARY_INCREASE`)**, và **Phụ lục điều chỉnh (`ADDENDUM`)**.
   - Quy tắc bất biến: Hợp đồng đã khóa trình ký hoặc đang hiệu lực không cho sửa đè; gia hạn hoặc tăng lương sẽ tạo phiên bản mới (`v2`, `v3`...) kèm bảng diff trước/sau và **giữ nguyên bản cũ** (`v1` trạng thái `RENEWED`).
3. **Sổ Lịch sử Ký số & Chứng thực SHA-256 (`/signatures`)**:
   - Lưu trữ toàn bộ chữ ký điện tử, mã xác thực `SC-*`, địa chỉ IP, timestamp và SHA-256 snapshot qua mọi phiên bản; hỗ trợ bấm **Xác minh SHA-256** để đối chiếu lại toàn vẹn dữ liệu.
4. **Thư viện Mẫu Hợp đồng (`/templates`)**:
   - Chuẩn hóa điều khoản và khung lương gợi ý theo từng loại hợp đồng, tự tăng version khi chỉnh sửa, nạp trực tiếp vào form tạo hợp đồng mới.
5. **AI Suite 2.0 (Luôn ở chế độ Tham vấn `advisoryOnly: true`)**:
   - **AI Rà soát Điều khoản**: Chấm điểm tuân thủ và phát hiện thiếu sót (thử việc > 60 ngày, thiếu NDA/BHXH, giảm quyền lợi khi gia hạn...).
   - **AI Smart Redline 1-Click**: Gợi ý sửa/thêm điều khoản dạng diff Đỏ → Xanh kèm căn cứ pháp lý và áp dụng 1 chạm trên bản nháp `DRAFT`/`REJECTED`.
   - **Smart Contract Copilot Chat**: Hỏi đáp trực tiếp theo ngữ cảnh từng hợp đồng và cảnh báo từ Policy Radar (không gửi PII nhạy cảm lên LLM).
   - **AI Executive Brief 15s**: Tóm tắt nhanh biến động lương, điểm rủi ro và trạng thái đồng thuận cho Giám đốc trước khi ký.
   - **AI Document Import**: Bóc tách file `.docx` / `.pdf` / `.txt` hoặc văn bản thô để tự điền form lập hợp đồng mới.
6. **HR Policy Radar (`/policy-radar`)**:
   - Quản lý danh sách nguồn tin chính sách lao động/BHXH (`RSS`/`HTML`) có kiểm tra chống SSRF.
   - Chống trùng bằng `SHA-256` (`contentHash`), dùng AI phân tích mức tác động tới từng mẫu hợp đồng và tự động gửi thông báo kèm link nguồn gốc đối chiếu cho HR & Giám đốc.
7. **Xuất Tài liệu & Audit Trail (`/audit`)**:
   - Xuất hợp đồng ra `.pdf` và `.docx`; xuất danh sách nhân sự ra `.xlsx`; kiểm tra tính toàn vẹn chuỗi Audit Hash-Chain.

---

## 4. Cài đặt & Chạy trên Máy Local

### Yêu cầu môi trường
- Node.js `>= 20.x` và `npm`
- MySQL `8.0` đang chạy (khuyên dùng XAMPP / Laragon + phpMyAdmin hoặc Docker MySQL)

### Các bước khởi chạy

1. **Sao chép file cấu hình môi trường**:
   ```bash
   cp .env.example .env
   ```
   Cập nhật các biến trong `.env`:
   ```env
   DATABASE_URL="mysql://root:@127.0.0.1:3306/smart_contract_ai"
   SESSION_SECRET="tao-chuoi-bi-mat-ngau-nhien-dai"
   GEMINI_API_KEY="" # Tùy chọn: điền API key Gemini nếu muốn bật Gemini 2.5 Flash (để trống vẫn chạy qua Rule Engine fallback)
   APP_URL="http://127.0.0.1:3000"
   ```

2. **Tạo database MySQL**:
   Tạo database rỗng tên `smart_contract_ai` (`utf8mb4_unicode_ci`) trên MySQL hoặc qua phpMyAdmin.

3. **Cài dependencies, đồng bộ schema và nạp dữ liệu mẫu**:
   ```bash
   npm ci
   npx prisma generate
   npx prisma db push
   npm run db:seed
   ```

4. **Chạy môi trường phát triển hoặc production**:
   ```bash
   # Development
   npm run dev -- --port 3000 --hostname 127.0.0.1

   # Production build & start
   npm run build
   npm run start -- --port 3456 --hostname 127.0.0.1
   ```

---

## 5. Tài khoản Demo (Môi trường Phát triển / Kiểm thử)

> Mật khẩu mặc định của toàn bộ tài khoản seed là **`SmartContract@2026`** (cần đổi hoặc tắt seed trên môi trường vận hành thực tế).

| Vai trò | Email đăng nhập | Quyền hạn chính |
| :--- | :--- | :--- |
| **Nhân sự (`HR`)** | `hr@smartcontract.ai` | Toàn quyền nhân sự, tạo/sửa nháp HĐ, mẫu HĐ, Policy Radar, xuất file |
| **Trưởng bộ phận (`DEPT_HEAD`)** | `tech.lead@smartcontract.ai` | Xem nhân sự/HĐ phòng Kỹ thuật & AI (che PII), đánh giá tái ký |
| **Giám đốc (`DIRECTOR`)** | `director@smartcontract.ai` | Phê duyệt & Ký số điện tử SHA-256, xem Executive Brief, Audit & Policy Radar |
| **Nhân viên (`EMPLOYEE`)** | `thuha@smartcontract.ai` | Tự khai báo hồ sơ, phản hồi tái ký, ký xác nhận HĐ cá nhân |

---

## 6. Lệnh Kiểm thử & Chất lượng Mã nguồn

```bash
npm run lint        # Kiểm tra ESLint
npm run typecheck   # Kiểm tra TypeScript strict (tsc --noEmit)
npm run test        # Chạy unit tests bằng Vitest
npm run build       # Build production Next.js
npm run test:e2e    # Chạy Playwright E2E trên Desktop / Tablet / Mobile
```

Kiểm tra sức khỏe dịch vụ (Health Check): `GET /api/health` trả về trạng thái kết nối MySQL (`200 OK` khi sẵn sàng).

---

## 7. Lưu ý Triển khai Production (Ubuntu / Nginx / PM2 / MySQL)

- Chạy Next.js behind Nginx reverse proxy (gắn `client_max_body_size 10M;`, truyền `X-Forwarded-For` và `X-Forwarded-Proto`). Cookie đăng nhập tự động bật cờ `Secure` khi request đi qua HTTPS.
- Cài gói font `fonts-dejavu-core` trên Ubuntu/Debian để `pdfkit` tìm thấy `/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf` và hiển thị đầy đủ dấu tiếng Việt khi xuất PDF.
- Nếu chạy phpMyAdmin trên server chung, nên chạy cô lập qua Docker bound vào `127.0.0.1` và bảo vệ thêm bằng Nginx Basic Auth.
