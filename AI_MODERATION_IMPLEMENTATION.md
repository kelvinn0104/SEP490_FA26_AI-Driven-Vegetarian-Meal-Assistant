# VeggieAI – AI hỗ trợ Moderator (Working Copy)

> Đây là bản sao làm việc được tạo từ ZIP nhánh `phanthanhtan`. Không có thao tác ghi/push/commit nào tới GitHub. ZIP gốc không bị thay đổi.

## 1. Phần đã tận dụng từ source hiện tại

- `CommunityService.CreateAsync` đã tạo `Post.Status = pending` và gọi `QueueForReviewAsync`.
- `ModerationService` và `ModerationController` đã có approve/reject/revision, lịch sử, thông báo `post_review`.
- `ILlmClient` / `LlmClient` đã có provider Gemini/OpenAI và ghi `AiModelLog` cho các lần gọi LLM.
- `Post` có `RecipeId`; `RecipeIngredient` liên kết `Ingredient`, nên scorer gửi danh sách nguyên liệu thật vào AI.
- `ContentModerationScreen.jsx` là màn Moderator hiện có. Khu vực user đang dùng `PostComposer.jsx`, không có các file riêng tên `CreatePostPage`/`ManagePostsPage` trong ZIP này.

## 2. Thành phần bổ sung trong working copy

### AI Service

`veggieai-ai-service/` là FastAPI mới:
- `GET /health`
- `POST /moderation/score` (header `X-API-Key`)
- Gemini JSON response schema + Pydantic validation.
- Chỉ trả khuyến nghị; không có quyền ghi Post hoặc duyệt/xóa bài.
- Lọc bỏ highlight không phải trích dẫn nguyên văn từ nội dung đầu vào.
- Ngưỡng mặc định: safe <= 20; warning 21–59; danger >= 60. Có thể cấu hình qua env.

### Backend

- `BE/VeggieAI.Service/Services/AI/Moderation/`: contracts, options và scorer.
- `ContentModerationScorer`: FastAPI trước, `ILlmClient` fallback sau. Nếu cả hai lỗi/timeout thì trả `unknown` và không làm thất bại việc đăng bài.
- `CommunityService.QueueForReviewAsync`: gọi scorer sau khi Post đã được lưu; truyền cả RecipeIngredient; lưu AI-only ModerationLog (`ReviewedBy = null`, `Decision = pending`, `AiDetails`).
- `ModerationLog`: thêm `AiDetails jsonb` và `AiDecisionMismatch`.
- `ModerationController`: thêm `GET /api/moderation/queue` và `GET /api/moderation/counts`.
- `ModerationService`: sắp xếp danger → warning → safe → unknown; lưu lại kết quả AI cùng quyết định Moderator và cờ mismatch.
- Từ chối bài bắt buộc có lý do.

### Frontend

- `ContentModerationScreen.jsx`: thêm bộ lọc màu, số lượng từng màu, điểm rủi ro, tags, summary và highlight có tooltip lý do.
- `adminApis.js`: thêm client cho queue/counts.
- User không được trả hoặc hiển thị màu rủi ro AI; luồng hiện tại đã báo bài sẽ xuất hiện sau khi được duyệt.

## 3. Cấu hình môi trường

### FastAPI (`veggieai-ai-service/.env`)

Copy `.env.example` thành `.env` rồi điền:
- `GOOGLE_API_KEY`: Gemini key, chỉ đặt ở server.
- `GEMINI_MODEL`: model Gemini được nhóm bật quyền.
- `MODERATION_API_KEY`: secret dài, ngẫu nhiên.
- `MODERATION_TIMEOUT_SECONDS`: mặc định 8.
- `MODERATION_SAFE_MAX_SCORE=20`
- `MODERATION_WARNING_MAX_SCORE=59`

### ASP.NET Core

Dùng biến môi trường (khuyến nghị):
- `ModerationAi__BaseUrl=http://localhost:8001`
- `ModerationAi__ApiKey`: cùng giá trị `MODERATION_API_KEY`.
- `ModerationAi__FastApiTimeoutSeconds=4`
- `ModerationAi__FallbackTimeoutSeconds=5`
- `ModerationAi__SafeMaxScore=20`
- `ModerationAi__WarningMaxScore=59`
- `Ai__Provider=Gemini`
- `Ai__Gemini__ApiKey`: Gemini key dùng cho fallback ASP.NET Core.

Không commit API key.

Tổng thời gian chờ mục tiêu: FastAPI tối đa 4 giây + fallback LLM tối đa 5 giây (chưa tính thời gian lưu log/DB).

## 4. Database migration

Repository ZIP hiện tại không dùng EF Core Migrations/DbContext snapshot; dự án dùng `EnsureCreated` kết hợp `DatabaseSchemaUpgrader` và các script SQL trong `BE/database/migrations/`. Vì vậy mình không tự ý khởi tạo một hệ EF migration mới song song. Working copy cập nhật `DatabaseSchemaUpgrader.cs` (tự nâng cấp khi API khởi động trên PostgreSQL) và bổ sung script versioned `BE/database/migrations/20261201_ai_content_moderation.sql` để nhóm có thể áp dụng/đối chiếu thủ công. Script:
- thêm `AiDetails JSONB`, `AiDecisionMismatch BOOLEAN`;
- chuyển nhãn cũ low/medium/high sang safe/warning/danger;
- thay check constraint RiskLevel;
- thêm index cho RiskLevel/ReviewedAt.

Với PostgreSQL, API cũng chạy schema upgrader hiện có khi khởi động. Nếu nhóm muốn chạy migration thủ công trước, hãy dùng script trên; script có tính idempotent.

## 5. API Moderator mới

Các endpoint nằm trong controller hiện hữu `/api/moderation`, bảo vệ bằng `AppRoles.Staff` (gồm Admin/Moderator và role tương thích trong dự án).

### GET queue

`GET /api/moderation/queue?type=blog&riskLevel=danger&page=1&pageSize=20`

`type`: `blog|video|recipe|all`; `riskLevel`: `safe|warning|danger|unknown|all`.

### GET counts

`GET /api/moderation/counts?type=all`

Trả `{ safe, warning, danger, unknown, total }`.

### Quyết định đã có sẵn

- `POST /api/moderation/mod-123/approve` – `{ "decision": "approved", "reason": "Đã kiểm tra nội dung và nguyên liệu." }`
- `POST /api/moderation/mod-123/reject` – `{ "decision": "rejected", "reason": "Công thức có thành phần động vật nhưng được giới thiệu là món chay." }` (reason bắt buộc)
- `POST /api/moderation/mod-123/revision` – `{ "decision": "revision", "reason": "Vui lòng bổ sung nguồn cho thông tin dinh dưỡng." }`

## 6. Chạy và kiểm thử

### FastAPI

```bash
cd veggieai-ai-service
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
# copy .env.example thành .env và điền key
uvicorn app.main:app --reload --port 8001
python -m pytest -q
```

### Backend

```bash
cd BE
 dotnet build VeggieAI.sln
 dotnet test VeggieAI.Service.Tests/VeggieAI.Service.Tests.csproj
```

### Frontend

```bash
cd FE
npm install
npm run build
```

### Demo 6 bài

Payloads có sẵn tại `veggieai-ai-service/samples/demo_posts.json`: 2 GREEN, 2 YELLOW, 2 RED. `expectedRiskLevel` là nhãn kỳ vọng để demo/đánh giá, không phải kết quả đảm bảo của mô hình. Nên chạy thử và kiểm tra response thật của Gemini.

## 7. Giới hạn cần biết trước khi merge

- Chưa thể kiểm chứng end-to-end với Gemini/Neon vì cần API key và database của nhóm.
- Môi trường dựng artifact hiện không có .NET SDK nên chưa chạy được `dotnet build`/`dotnet test`; đã thêm test project C# để nhóm chạy trên máy có .NET 10.
- `LlmClient` fallback dùng JSON mode + prompt yêu cầu schema; FastAPI dùng Gemini `responseSchema` và Pydantic validation.
- `ContentModerationScreen` hiện vẫn có hàng đợi Recipe cũ bên cạnh Blog/Video; AI moderation được nối cho Post blog/video có thể gắn Recipe. Các Recipe độc lập `pending_verification` vẫn theo quy trình cũ.
- `AiDecisionMismatch` được lưu ở mỗi log do Moderator tạo, cùng snapshot AI; có thể dùng để thống kê sau.

## 8. Chạy cả backend + AI service bằng Docker Compose

Trong `BE/`, copy `.env.example` thành `.env`, điền `GEMINI_API_KEY`, `MODERATION_API_KEY`, `JWT_KEY` và các cấu hình hiện có của dự án. Sau đó:

```bash
cd BE
docker compose up --build
```

Compose đã thêm service `moderation-ai` ở cổng 8001; API gọi service nội bộ qua `http://moderation-ai:8001`. Nếu chạy backend ngoài Docker, đặt `ModerationAi__BaseUrl=http://localhost:8001`.

## 9. Bảo vệ cấu hình

Trong bản sao làm việc, các giá trị có vẻ là bí mật trong `BE/VeggieAI.API/appsettings.json` (JWT signing key, DB password, invite codes) đã được thay bằng placeholder/rỗng. File ZIP gốc không thay đổi. Hãy cấu hình các giá trị thật qua environment variables hoặc secret manager khi chạy.
