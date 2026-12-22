-- =====================================================================
-- 20261222_ai_daily_usage.sql
-- Đếm lượt dùng AI theo tài khoản / ngày (giờ Việt Nam) để chống lạm dụng.
-- Giới hạn chỉnh ở Cài đặt hệ thống: chatbot. / youtube. / scan. / mealplan.daily_limit_per_user.
-- Idempotent: API tự chạy nội dung này lúc khởi động (DatabaseSchemaUpgrader).
-- =====================================================================

CREATE TABLE IF NOT EXISTS veggieai."AiDailyUsage" (
    "UserId"    INT         NOT NULL REFERENCES veggieai."User"("Id") ON DELETE CASCADE,
    "UsageDate" DATE        NOT NULL,
    "Feature"   VARCHAR(30) NOT NULL,
    "Count"     INT         NOT NULL DEFAULT 0,
    PRIMARY KEY ("UserId", "UsageDate", "Feature")
);
