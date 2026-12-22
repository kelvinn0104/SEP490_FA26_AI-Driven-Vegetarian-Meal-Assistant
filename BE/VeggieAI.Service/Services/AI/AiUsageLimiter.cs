using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Data;

namespace VeggieAI.Service.Services.AI;

public static class AiUsageFeatures
{
    public const string Chat = "chat";
    public const string YouTube = "youtube";
    public const string Scan = "scan";
    /// <summary>Tạo thực đơn và đổi món theo yêu cầu riêng (chỉ khi có gọi AI).</summary>
    public const string MealPlan = "meal_plan";
}

/// <param name="Allowed">false khi tài khoản đã dùng hết lượt trong ngày.</param>
/// <param name="Limit">Giới hạn đang áp dụng; 0 = không giới hạn.</param>
/// <param name="Day">Ngày (giờ Việt Nam) đã tính lượt, dùng khi hoàn lượt; null = không tính lượt.</param>
public sealed record AiUsageTicket(string Feature, bool Allowed, int Limit, DateOnly? Day);

/// <summary>Giới hạn lượt dùng AI theo tài khoản và theo ngày, cấu hình trong SystemSetting.</summary>
public interface IAiUsageLimiter
{
    /// <summary>Giữ một lượt. Kiểm tra và cộng lượt trong cùng một câu lệnh nên gửi song song cũng không vượt giới hạn.</summary>
    Task<AiUsageTicket> TakeAsync(int userId, string feature, CancellationToken ct = default);
    /// <summary>Trả lại lượt khi AI lỗi, để người dùng không mất lượt oan.</summary>
    Task RefundAsync(int userId, AiUsageTicket ticket);
}

public class AiUsageLimiter : IAiUsageLimiter
{
    public const int DefaultChatLimit = 200;
    public const int DefaultYouTubeLimit = 10;
    public const int DefaultScanLimit = 30;
    public const int DefaultMealPlanLimit = 30;

    private readonly VeggieAIDbContext _db;
    private readonly ILogger<AiUsageLimiter> _log;

    public AiUsageLimiter(VeggieAIDbContext db, ILogger<AiUsageLimiter> log)
    {
        _db = db;
        _log = log;
    }

    public async Task<AiUsageTicket> TakeAsync(int userId, string feature, CancellationToken ct = default)
    {
        var (key, fallback, max) = feature switch
        {
            AiUsageFeatures.Chat => (SystemSettingKeys.ChatbotDailyLimit, DefaultChatLimit, 10000),
            AiUsageFeatures.YouTube => (SystemSettingKeys.YouTubeDailyLimit, DefaultYouTubeLimit, 1000),
            AiUsageFeatures.Scan => (SystemSettingKeys.ScanDailyLimit, DefaultScanLimit, 1000),
            AiUsageFeatures.MealPlan => (SystemSettingKeys.MealPlanDailyLimit, DefaultMealPlanLimit, 1000),
            _ => throw new ArgumentOutOfRangeException(nameof(feature), feature, "Tính năng AI chưa có giới hạn."),
        };
        var limit = await SystemSettingReader.GetIntAsync(_db, key, fallback, 0, max, ct);
        if (limit <= 0) return new AiUsageTicket(feature, true, 0, null);

        var day = AiMappers.TodayVn();
        try
        {
            var taken = _db.Database.IsRelational()
                ? await _db.Database.ExecuteSqlInterpolatedAsync($@"
INSERT INTO veggieai.""AiDailyUsage"" AS u (""UserId"", ""UsageDate"", ""Feature"", ""Count"")
VALUES ({userId}, {day}, {feature}, 1)
ON CONFLICT (""UserId"", ""UsageDate"", ""Feature"")
DO UPDATE SET ""Count"" = u.""Count"" + 1 WHERE u.""Count"" < {limit}", ct) > 0
                : await TakeInMemoryAsync(userId, day, feature, limit, ct);
            return new AiUsageTicket(feature, taken, limit, taken ? day : null);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            // Bộ đếm lỗi thì vẫn cho dùng AI: giới hạn chỉ để chống lạm dụng, không được làm đứng tính năng chính.
            _log.LogError(ex, "Không đếm được lượt AI {Feature} của user {UserId}", feature, userId);
            return new AiUsageTicket(feature, true, limit, null);
        }
    }

    public async Task RefundAsync(int userId, AiUsageTicket ticket)
    {
        if (ticket.Day is not { } day) return;
        try
        {
            if (_db.Database.IsRelational())
            {
                await _db.Database.ExecuteSqlInterpolatedAsync($@"
UPDATE veggieai.""AiDailyUsage"" SET ""Count"" = ""Count"" - 1
WHERE ""UserId"" = {userId} AND ""UsageDate"" = {day} AND ""Feature"" = {ticket.Feature} AND ""Count"" > 0");
                return;
            }
            var row = await _db.AiDailyUsages.FindAsync(userId, day, ticket.Feature);
            if (row is not { Count: > 0 }) return;
            row.Count--;
            await _db.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Không hoàn được lượt AI {Feature} của user {UserId}", ticket.Feature, userId);
        }
    }

    /// <summary>Chỉ dùng cho InMemory Database (chạy thử khi không có PostgreSQL).</summary>
    private async Task<bool> TakeInMemoryAsync(int userId, DateOnly day, string feature, int limit, CancellationToken ct)
    {
        var row = await _db.AiDailyUsages.FindAsync([userId, day, feature], ct);
        if (row is null)
        {
            row = new AiDailyUsage { UserId = userId, UsageDate = day, Feature = feature };
            _db.AiDailyUsages.Add(row);
        }
        if (row.Count >= limit) return false;
        row.Count++;
        await _db.SaveChangesAsync(ct);
        return true;
    }
}
