using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VeggieAI.Model.Constants;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Repositories;

namespace VeggieAI.Service.Services;

public interface IBroadcastNotificationService
{
    Task<List<BroadcastNotificationDto>> GetBroadcastsAsync(string? status = null, string? type = null, string? search = null);
    Task<BroadcastStatsDto> GetStatsAsync();
    Task<BroadcastNotificationDto> CreateBroadcastAsync(CreateBroadcastNotificationRequest request, int creatorId);
    Task<BroadcastNotificationDto?> UpdateBroadcastAsync(int id, UpdateBroadcastNotificationRequest request, int modId);
    Task<bool> DeleteBroadcastAsync(int id, int modId);
    Task<bool> SendNowAsync(int id, int modId);
    Task<List<UserNotificationDto>> GetUserNotificationsAsync(int userId);

    /// <summary>
    /// Gửi các thông báo "scheduled" đã tới giờ (ScheduledAt &lt;= nowUtc). Gọi định kỳ bởi job nền.
    /// Trả về số thông báo đã gửi trong lượt này.
    /// </summary>
    Task<int> DispatchDueScheduledAsync(DateTime nowUtc, int batchSize = 20, CancellationToken ct = default);
}

public class BroadcastNotificationService : IBroadcastNotificationService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly ILogger<BroadcastNotificationService>? _log;

    public BroadcastNotificationService(IUnitOfWork unitOfWork, ILogger<BroadcastNotificationService>? log = null)
    {
        _unitOfWork = unitOfWork;
        _log = log;
    }

    public async Task<List<BroadcastNotificationDto>> GetBroadcastsAsync(string? status = null, string? type = null, string? search = null)
    {
        var query = _unitOfWork.Context.BroadcastNotifications
            .Include(b => b.CreatedBy)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(status) && status != "all")
        {
            query = query.Where(b => b.Status.ToLower() == status.Trim().ToLower());
        }

        if (!string.IsNullOrWhiteSpace(type) && type != "all")
        {
            query = query.Where(b => b.Type.ToLower() == type.Trim().ToLower());
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(b => b.Title.ToLower().Contains(s) || b.Message.ToLower().Contains(s));
        }

        var list = await query.OrderByDescending(b => b.CreatedAt).ToListAsync();
        return list.Select(MapToDto).ToList();
    }

    public async Task<BroadcastStatsDto> GetStatsAsync()
    {
        var list = await _unitOfWork.Context.BroadcastNotifications.ToListAsync();
        var sentList = list.Where(b => b.Status == "sent").ToList();

        return new BroadcastStatsDto
        {
            TotalSent = sentList.Count,
            ScheduledCount = list.Count(b => b.Status == "scheduled"),
            AvgOpenRate = sentList.Count > 0 ? Math.Round(sentList.Average(b => b.OpenRate), 1) : 0m,
            TotalClicks = sentList.Sum(b => b.ClickCount)
        };
    }

    private async Task<List<int>> ResolveRecipientUserIdsAsync(string targetAudience)
    {
        var activeUsersQuery = _unitOfWork.Context.Users
            .Where(u => u.Role == RoleConstants.User && u.Status == "active");

        return targetAudience switch
        {
            "challenge_participants" => await _unitOfWork.Context.ChallengeCheckins
                .Select(c => c.UserId)
                .Distinct()
                .ToListAsync(),
            "fitness" => await _unitOfWork.Context.HealthProfiles
                .Where(hp => hp.HealthGoal == "gain")
                .Select(hp => hp.UserId)
                .ToListAsync(),
            "beginners" => await activeUsersQuery
                .Where(u => u.CreatedAt >= DateTime.UtcNow.AddDays(-30))
                .Select(u => u.Id)
                .ToListAsync(),
            _ => await activeUsersQuery.Select(u => u.Id).ToListAsync()
        };
    }

    private async Task DeliverInAppNotificationsAsync(BroadcastNotification broadcast, List<int> recipientIds)
    {
        if (recipientIds.Count == 0) return;

        var notifType = broadcast.Type == "urgent" ? "nutrition_alert" : "system";
        var notifications = recipientIds.Select(uid => new Notification
        {
            UserId = uid,
            Type = notifType,
            Content = $"{broadcast.Title}: {broadcast.Message}",
            IsRead = false,
            CreatedAt = DateTime.UtcNow
        }).ToList();

        await _unitOfWork.Context.Notifications.AddRangeAsync(notifications);
    }

    public async Task<BroadcastNotificationDto> CreateBroadcastAsync(CreateBroadcastNotificationRequest request, int creatorId)
    {
        var normalizedStatus = request.Status is "sent" or "scheduled" or "draft" ? request.Status : "draft";
        DateTime? scheduledAt = normalizedStatus == "scheduled" ? RequireScheduledAt(request.ScheduledAt) : null;
        var recipientIds = await ResolveRecipientUserIdsAsync(request.TargetAudience);

        var item = new BroadcastNotification
        {
            Title = request.Title.Trim(),
            Message = request.Message.Trim(),
            Type = request.Type,
            TargetAudience = request.TargetAudience,
            Status = normalizedStatus,
            ScheduledAt = scheduledAt,
            SentAt = normalizedStatus == "sent" ? DateTime.UtcNow : null,
            RecipientsCount = recipientIds.Count,
            OpenRate = 0m,
            ClickCount = 0,
            ActionUrl = string.IsNullOrWhiteSpace(request.ActionUrl) ? null : request.ActionUrl.Trim(),
            CreatedById = creatorId,
            CreatedAt = DateTime.UtcNow
        };

        _unitOfWork.Context.BroadcastNotifications.Add(item);

        if (normalizedStatus == "sent")
        {
            await DeliverInAppNotificationsAsync(item, recipientIds);
        }

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = creatorId,
            Action = normalizedStatus == "sent" ? "Phát sóng thông báo" : "Lưu thông báo",
            Target = item.Title,
            Details = $"Đối tượng: {item.TargetAudience} ({recipientIds.Count} người nhận)",
            LogType = "moderation"
        });

        await _unitOfWork.CommitAsync();
        return MapToDto(item);
    }

    public async Task<BroadcastNotificationDto?> UpdateBroadcastAsync(int id, UpdateBroadcastNotificationRequest request, int modId)
    {
        var item = await _unitOfWork.Context.BroadcastNotifications.FindAsync(id);
        if (item == null) return null;

        var wasSent = item.Status == "sent";
        if (wasSent && request.Status != "sent")
            throw AppException.Conflict("Thông báo đã được gửi, không thể chuyển về nháp hoặc hẹn giờ lại.");

        var normalizedStatus = request.Status is "sent" or "scheduled" or "draft" ? request.Status : "draft";
        DateTime? scheduledAt = normalizedStatus == "scheduled" ? RequireScheduledAt(request.ScheduledAt) : null;
        var recipientIds = await ResolveRecipientUserIdsAsync(request.TargetAudience);

        item.Title = request.Title.Trim();
        item.Message = request.Message.Trim();
        item.Type = request.Type;
        item.TargetAudience = request.TargetAudience;
        item.Status = normalizedStatus;
        item.ScheduledAt = scheduledAt;
        item.RecipientsCount = recipientIds.Count;
        item.ActionUrl = string.IsNullOrWhiteSpace(request.ActionUrl) ? null : request.ActionUrl.Trim();

        if (!wasSent && request.Status == "sent")
        {
            item.SentAt = DateTime.UtcNow;
            await DeliverInAppNotificationsAsync(item, recipientIds);
        }

        await _unitOfWork.CommitAsync();
        return MapToDto(item);
    }

    public async Task<bool> DeleteBroadcastAsync(int id, int modId)
    {
        var item = await _unitOfWork.Context.BroadcastNotifications.FindAsync(id);
        if (item == null) return false;

        _unitOfWork.Context.BroadcastNotifications.Remove(item);
        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<bool> SendNowAsync(int id, int modId)
    {
        var item = await _unitOfWork.Context.BroadcastNotifications.FindAsync(id);
        if (item == null) return false;

        if (item.Status != "sent")
        {
            var recipientIds = await ResolveRecipientUserIdsAsync(item.TargetAudience);
            item.Status = "sent";
            item.SentAt = DateTime.UtcNow;
            item.RecipientsCount = recipientIds.Count;
            await DeliverInAppNotificationsAsync(item, recipientIds);
            await _unitOfWork.CommitAsync();
        }

        return true;
    }

    public async Task<int> DispatchDueScheduledAsync(DateTime nowUtc, int batchSize = 20, CancellationToken ct = default)
    {
        var db = _unitOfWork.Context;
        var dueIds = await db.BroadcastNotifications
            .AsNoTracking()
            .Where(b => b.Status == "scheduled" && b.ScheduledAt != null && b.ScheduledAt <= nowUtc)
            .OrderBy(b => b.ScheduledAt)
            .Select(b => b.Id)
            .Take(Math.Clamp(batchSize, 1, 200))
            .ToListAsync(ct);

        var sent = 0;
        foreach (var id in dueIds)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                if (await DispatchOneAsync(id, nowUtc, ct)) sent++;
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                // Một thông báo lỗi không chặn các thông báo khác; trạng thái vẫn là "scheduled" nên lượt sau thử lại.
                db.ChangeTracker.Clear();
                _log?.LogError(ex, "Gửi thông báo hẹn giờ #{BroadcastId} thất bại", id);
            }
        }

        return sent;
    }

    /// <summary>
    /// Gửi một thông báo hẹn giờ. Trên PostgreSQL, bước "giành quyền" (UPDATE ... WHERE Status = 'scheduled')
    /// và việc tạo Notification nằm chung một transaction: nhiều instance chạy song song cũng chỉ gửi một lần,
    /// và nếu lỗi giữa chừng thì rollback về "scheduled".
    /// </summary>
    private async Task<bool> DispatchOneAsync(int id, DateTime nowUtc, CancellationToken ct)
    {
        var db = _unitOfWork.Context;

        if (!db.Database.IsRelational())
        {
            // InMemory (dự phòng khi không kết nối được PostgreSQL): không có transaction/ExecuteUpdate
            var mem = await db.BroadcastNotifications.FirstOrDefaultAsync(b => b.Id == id && b.Status == "scheduled", ct);
            if (mem == null) return false;
            await MarkSentAndDeliverAsync(mem, nowUtc);
            await _unitOfWork.CommitAsync();
            return true;
        }

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var claimed = await db.BroadcastNotifications
            .Where(b => b.Id == id && b.Status == "scheduled")
            .ExecuteUpdateAsync(s => s.SetProperty(b => b.Status, "sent"), ct);
        if (claimed == 0)
        {
            await tx.RollbackAsync(ct);
            return false;
        }

        var item = await db.BroadcastNotifications.FirstAsync(b => b.Id == id, ct);
        await MarkSentAndDeliverAsync(item, nowUtc);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return true;
    }

    private async Task MarkSentAndDeliverAsync(BroadcastNotification item, DateTime nowUtc)
    {
        var recipientIds = await ResolveRecipientUserIdsAsync(item.TargetAudience);
        item.Status = "sent";
        item.SentAt = nowUtc;
        item.RecipientsCount = recipientIds.Count;
        await DeliverInAppNotificationsAsync(item, recipientIds);

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = null,
            Action = "Phát sóng thông báo hẹn giờ",
            Target = item.Title,
            Details = $"#{item.Id} — Đối tượng: {item.TargetAudience} ({recipientIds.Count} người nhận)",
            LogType = "moderation"
        });
    }

    /// <summary>Thông báo hẹn giờ bắt buộc có ScheduledAt; quy đổi về UTC (Npgsql chỉ nhận UTC cho timestamptz).</summary>
    private static DateTime RequireScheduledAt(DateTime? scheduledAt)
    {
        if (scheduledAt is not { } value)
            throw new AppException("Thông báo hẹn giờ cần có thời điểm gửi (scheduledAt).");

        return value.Kind switch
        {
            DateTimeKind.Utc => value,
            DateTimeKind.Local => value.ToUniversalTime(),
            _ => DateTime.SpecifyKind(value, DateTimeKind.Utc)
        };
    }

    public async Task<List<UserNotificationDto>> GetUserNotificationsAsync(int userId)
    {
        var list = await _unitOfWork.Context.Notifications
            .Where(n => n.UserId == userId)
            .OrderByDescending(n => n.CreatedAt)
            .Take(50)
            .ToListAsync();

        return list.Select(n => new UserNotificationDto
        {
            Id = n.Id,
            Type = n.Type,
            Content = n.Content,
            IsRead = n.IsRead,
            CreatedAt = n.CreatedAt.ToString("dd/MM/yyyy HH:mm")
        }).ToList();
    }

    private static BroadcastNotificationDto MapToDto(BroadcastNotification b)
    {
        return new BroadcastNotificationDto
        {
            Id = b.Id,
            Title = b.Title,
            Message = b.Message,
            Type = b.Type,
            TypeLabel = GetTypeLabel(b.Type),
            TargetAudience = b.TargetAudience,
            TargetAudienceLabel = $"{GetAudienceLabel(b.TargetAudience)} ({b.RecipientsCount} người)",
            Status = b.Status,
            ScheduledAt = b.ScheduledAt?.ToString("dd/MM/yyyy HH:mm"),
            SentAt = b.SentAt?.ToString("dd/MM/yyyy HH:mm"),
            RecipientsCount = b.RecipientsCount,
            OpenRate = b.OpenRate,
            ClickCount = b.ClickCount,
            ActionUrl = b.ActionUrl,
            CreatedAt = b.CreatedAt.ToString("dd/MM/yyyy HH:mm"),
            CreatedByName = b.CreatedBy?.DisplayName ?? "Điều phối viên (Mod)"
        };
    }

    private static string GetTypeLabel(string type) => type switch
    {
        "tip" => "Mẹo Dinh Dưỡng Khoa Học",
        "challenge" => "Nhắc Nhở Thử Thách",
        "urgent" => "Cảnh Báo Dị Ứng & Sức Khỏe",
        "recipe" => "Công Thức Thuần Chay Mới",
        "event" => "Sự Kiện & Workshop",
        _ => "Thông Báo Chung"
    };

    private static string GetAudienceLabel(string aud) => aud switch
    {
        "all" => "Toàn bộ người dùng",
        "challenge_participants" => "Người tham gia Thử thách",
        "beginners" => "Người dùng mới (30 ngày)",
        "fitness" => "Nhóm Tăng cơ & Thể thao",
        _ => "Cộng đồng"
    };
}
