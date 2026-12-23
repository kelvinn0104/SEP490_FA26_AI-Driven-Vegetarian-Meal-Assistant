using System.Globalization;
using Microsoft.EntityFrameworkCore;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Data;
using VeggieAI.Repository.Repositories;

namespace VeggieAI.Service.Services;

public static class SystemSettingKeys
{
    public const string ModerationMediumRiskThreshold = "moderation.medium_risk_threshold";
    public const string ModerationHighRiskThreshold = "moderation.high_risk_threshold";
    public const string ProfileReminderDays = "profile.reminder_days";
    public const string ChatbotDailyLimit = "chatbot.daily_limit_per_user";
    public const string YouTubeDailyLimit = "youtube.daily_limit_per_user";
    public const string ScanDailyLimit = "scan.daily_limit_per_user";
    public const string MealPlanDailyLimit = "mealplan.daily_limit_per_user";
    public const string ChatbotHistoryMessages = "chatbot.history_messages";
}

public static class SystemSettingReader
{
    public static async Task<int> GetIntAsync(
        VeggieAIDbContext db,
        string key,
        int defaultValue,
        int min,
        int max,
        CancellationToken ct = default)
    {
        var raw = await db.SystemSettings
            .AsNoTracking()
            .Where(x => x.Key == key)
            .Select(x => x.Value)
            .FirstOrDefaultAsync(ct);

        return int.TryParse(raw?.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed)
            ? Math.Clamp(parsed, min, max)
            : defaultValue;
    }

    public static async Task<decimal> GetDecimalAsync(
        VeggieAIDbContext db,
        string key,
        decimal defaultValue,
        decimal min,
        decimal max,
        CancellationToken ct = default)
    {
        var raw = await db.SystemSettings
            .AsNoTracking()
            .Where(x => x.Key == key)
            .Select(x => x.Value)
            .FirstOrDefaultAsync(ct);

        var normalized = raw?.Trim().Replace(',', '.');
        return decimal.TryParse(normalized, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsed)
            ? Math.Clamp(parsed, min, max)
            : defaultValue;
    }
}

public interface ISystemSettingService
{
    Task<List<SystemSettingDto>> GetSettingsAsync(string? search, CancellationToken ct = default);
    /// <summary>Tạo mới hoặc cập nhật theo Key (upsert).</summary>
    Task<SystemSettingDto> SaveSettingAsync(SaveSystemSettingRequest request, int userId, CancellationToken ct = default);
    Task DeleteSettingAsync(string key, int userId, CancellationToken ct = default);
}

public class SystemSettingService : ISystemSettingService
{
    private readonly IUnitOfWork _unitOfWork;

    public SystemSettingService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<List<SystemSettingDto>> GetSettingsAsync(string? search, CancellationToken ct = default)
    {
        var query = _unitOfWork.Context.SystemSettings
            .AsNoTracking()
            .Include(s => s.UpdatedByUser)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(x => x.Key.ToLower().Contains(s)
                || x.Value.ToLower().Contains(s)
                || (x.Description != null && x.Description.ToLower().Contains(s)));
        }

        var items = await query.OrderBy(x => x.Key).ToListAsync(ct);
        return items.Select(MapToDto).ToList();
    }

    public async Task<SystemSettingDto> SaveSettingAsync(SaveSystemSettingRequest request, int userId, CancellationToken ct = default)
    {
        var key = (request.Key ?? string.Empty).Trim();
        var value = (request.Value ?? string.Empty).Trim();
        if (key.Length == 0) throw new AppException("Khóa cấu hình không được để trống.");
        if (value.Length == 0) throw new AppException("Giá trị cấu hình không được để trống.");
        var description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();

        var db = _unitOfWork.Context;
        var setting = await db.SystemSettings.FirstOrDefaultAsync(x => x.Key == key, ct);
        var isNew = setting == null;
        string? oldValue = setting?.Value;

        if (setting == null)
        {
            setting = new SystemSetting { Key = key };
            await db.SystemSettings.AddAsync(setting, ct);
        }

        setting.Value = value;
        setting.Description = description;
        setting.UpdatedBy = userId > 0 ? userId : null;
        setting.UpdatedAt = DateTime.UtcNow;

        await db.SystemLogs.AddAsync(new SystemLog
        {
            UserId = userId > 0 ? userId : null,
            Action = isNew ? "Thêm cấu hình hệ thống" : "Cập nhật cấu hình hệ thống",
            Target = key,
            Details = isNew ? $"Giá trị: {Truncate(value)}" : $"{Truncate(oldValue)} → {Truncate(value)}",
            LogType = "system"
        }, ct);

        await _unitOfWork.CommitAsync();

        setting.UpdatedByUser = userId > 0 ? await db.Users.FindAsync([userId], ct) : null;
        return MapToDto(setting);
    }

    public async Task DeleteSettingAsync(string key, int userId, CancellationToken ct = default)
    {
        var normalized = (key ?? string.Empty).Trim();
        var db = _unitOfWork.Context;
        var setting = await db.SystemSettings.FirstOrDefaultAsync(x => x.Key == normalized, ct)
                      ?? throw AppException.NotFound("Khóa cấu hình");

        db.SystemSettings.Remove(setting);
        await db.SystemLogs.AddAsync(new SystemLog
        {
            UserId = userId > 0 ? userId : null,
            Action = "Xóa cấu hình hệ thống",
            Target = setting.Key,
            Details = $"Giá trị cũ: {Truncate(setting.Value)}",
            LogType = "system"
        }, ct);

        await _unitOfWork.CommitAsync();
    }

    private static SystemSettingDto MapToDto(SystemSetting s) => new()
    {
        Key = s.Key,
        Value = s.Value,
        Description = s.Description,
        UpdatedByName = s.UpdatedByUser?.DisplayName,
        // Hiển thị theo giờ Việt Nam (UTC+7) cho màn hình quản trị
        UpdatedAt = s.UpdatedAt.AddHours(7).ToString("dd/MM/yyyy HH:mm")
    };

    private static string Truncate(string? v) => v is { Length: > 120 } ? v[..120] + "…" : v ?? string.Empty;
}
