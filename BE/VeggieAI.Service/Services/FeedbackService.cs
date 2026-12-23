using Microsoft.EntityFrameworkCore;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Repositories;

namespace VeggieAI.Service.Services;

public interface IFeedbackService
{
    Task<List<FeedbackReportDto>> GetFeedbacksAsync(string? type = null, string? category = null, string? status = null, string? search = null);
    Task<FeedbackOverviewStatsDto> GetFeedbackStatsAsync();
    Task<bool> ResolveFeedbackAsync(int id, ResolveFeedbackRequest request, int handlerId, string feedbackType = "report");
    Task<FeedbackReportDto> CreateReportAsync(CreateFeedbackReportRequest request, int reporterId);
    Task<FeedbackReportDto> SubmitAiFeedbackAsync(CreateAiFeedbackRequest request, int reviewerId);
}

/// <summary>
/// Màn "Phản hồi &amp; Báo cáo" của web admin. Báo cáo vi phạm (bảng Report) chỉ có MỘT luồng nghiệp vụ:
/// tạo báo cáo đi qua <see cref="ICommunityService.ReportAsync"/> (kiểm tra nội dung, chống trùng, tự ẩn khi điểm cao),
/// xử lý báo cáo đi qua <see cref="IModerationService.HandleReportAsync"/> (gỡ nội dung, đóng báo cáo trùng, thông báo, ghi log).
/// Service này chỉ còn là lớp chuyển đổi DTO cho các route /api/feedbacks, cộng thêm phần đánh giá AI (AiFeedback).
/// </summary>
public class FeedbackService : IFeedbackService
{
    private readonly IUnitOfWork _unitOfWork;
    private readonly IModerationService _moderationService;
    private readonly ICommunityService _communityService;

    public FeedbackService(IUnitOfWork unitOfWork, IModerationService moderationService, ICommunityService communityService)
    {
        _unitOfWork = unitOfWork;
        _moderationService = moderationService;
        _communityService = communityService;
    }

    public async Task<List<FeedbackReportDto>> GetFeedbacksAsync(string? type = null, string? category = null, string? status = null, string? search = null)
    {
        var items = new List<(DateTime CreatedAtUtc, FeedbackReportDto Dto)>();

        if (string.IsNullOrWhiteSpace(type) || type == "all" || type == "report")
        {
            var repQuery = _unitOfWork.Context.Reports
                .Include(r => r.Reporter)
                .Include(r => r.Handler)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(status) && status != "all")
            {
                repQuery = repQuery.Where(r => r.Status.ToLower() == status.Trim().ToLower());
            }

            if (!string.IsNullOrWhiteSpace(category) && category != "all")
            {
                repQuery = repQuery.Where(r => r.Category.ToLower() == category.Trim().ToLower());
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLower();
                repQuery = repQuery.Where(r =>
                    (r.Reason != null && r.Reason.ToLower().Contains(s)) ||
                    (r.Reporter != null && r.Reporter.DisplayName.ToLower().Contains(s)) ||
                    r.Category.ToLower().Contains(s));
            }

            var reports = await repQuery.OrderByDescending(r => r.CreatedAt).ToListAsync();

            var openByTarget = await _unitOfWork.Context.Reports.AsNoTracking()
                .Where(r => r.Status == "open")
                .Select(r => new
                {
                    r.TargetType,
                    r.TargetId,
                    r.ReporterId,
                    Created = r.Reporter != null ? r.Reporter.CreatedAt : DateTime.UtcNow
                })
                .ToListAsync();

            var scores = openByTarget
                .GroupBy(r => (r.TargetType, r.TargetId))
                .ToDictionary(g => g.Key, g =>
                {
                    var distinct = g.GroupBy(x => x.ReporterId).Select(x => x.First()).ToList();
                    return (
                        Count: distinct.Count,
                        Score: Math.Round(distinct.Sum(x => ReportScoring.ReporterWeight(x.Created)), 2)
                    );
                });

            foreach (var r in reports)
            {
                items.Add((r.CreatedAt, await MapReportAsync(r, scores)));
            }
        }

        if (string.IsNullOrWhiteSpace(type) || type == "all" || type == "ai_feedback")
        {
            var aiQuery = _unitOfWork.Context.AiFeedbacks
                .Include(f => f.Reviewer)
                .Include(f => f.Handler)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(status) && status != "all")
            {
                aiQuery = aiQuery.Where(f => f.Status.ToLower() == status.Trim().ToLower());
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLower();
                aiQuery = aiQuery.Where(f =>
                    (f.Comment != null && f.Comment.ToLower().Contains(s)) ||
                    (f.Reviewer != null && f.Reviewer.DisplayName.ToLower().Contains(s)));
            }

            var aiItems = await aiQuery.OrderByDescending(f => f.CreatedAt).ToListAsync();

            foreach (var f in aiItems)
            {
                var reviewerName = f.Reviewer?.DisplayName ?? "Điều phối viên";
                items.Add((f.CreatedAt, new FeedbackReportDto
                {
                    Id = f.Id,
                    FeedbackType = "ai_feedback",
                    ReporterName = reviewerName,
                    ReporterEmail = f.Reviewer?.Email ?? string.Empty,
                    ReporterAvatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(reviewerName)}&background=006948&color=ffffff",
                    TargetType = f.TargetType,
                    TargetId = f.TargetId,
                    TargetTitle = f.TargetType == "meal_plan" ? $"Thực đơn AI #{f.TargetId}" : $"Tư vấn AI #{f.TargetId}",
                    Category = "ai_accuracy",
                    CategoryLabel = "Đánh giá chất lượng AI",
                    Content = f.Comment,
                    Rating = f.Rating,
                    IsAccurate = f.IsAccurate,
                    Status = f.Status,
                    CreatedAt = f.CreatedAt.ToString("dd/MM/yyyy HH:mm"),
                    HandlerName = f.Handler?.DisplayName,
                    ResolutionNote = f.Status == "resolved" ? "Đã ghi nhận cải thiện AI." : null
                }));
            }
        }

        return items
            .OrderBy(x => x.Dto.Status == "open" ? 0 : 1)
            .ThenByDescending(x => x.Dto.Status == "open" ? (x.Dto.TrustScore ?? -1d) : -1d)
            .ThenByDescending(x => x.CreatedAtUtc)
            .Select(x => x.Dto)
            .ToList();
    }

    public async Task<FeedbackOverviewStatsDto> GetFeedbackStatsAsync()
    {
        var totalReports = await _unitOfWork.Context.Reports.CountAsync();
        var openReports = await _unitOfWork.Context.Reports.CountAsync(r => r.Status == "open");
        var resolvedReports = await _unitOfWork.Context.Reports.CountAsync(r => r.Status == "resolved");
        var dismissedReports = await _unitOfWork.Context.Reports.CountAsync(r => r.Status == "dismissed");
        var nutritionMisCount = await _unitOfWork.Context.Reports.CountAsync(r => r.Category == "nutrition_misinformation" && r.Status == "open");
        var spamCount = await _unitOfWork.Context.Reports.CountAsync(r => r.Category == "spam" && r.Status == "open");

        var ratings = await _unitOfWork.Context.AiFeedbacks.Select(f => (decimal)f.Rating).ToListAsync();
        var avgRating = ratings.Count > 0 ? Math.Round(ratings.Average(), 1) : 0m;

        return new FeedbackOverviewStatsDto
        {
            TotalReports = totalReports,
            OpenReports = openReports,
            ResolvedReports = resolvedReports,
            DismissedReports = dismissedReports,
            NutritionMisinformationCount = nutritionMisCount,
            SpamPolicyCount = spamCount,
            AvgAiSatisfaction = avgRating
        };
    }

    public async Task<bool> ResolveFeedbackAsync(int id, ResolveFeedbackRequest request, int handlerId, string feedbackType = "report")
    {
        if (feedbackType == "ai_feedback")
        {
            var item = await _unitOfWork.Context.AiFeedbacks.FindAsync(id);
            if (item == null) return false;
            item.Status = request.Decision == "dismissed" ? "acknowledged" : "resolved";
            item.HandledBy = handlerId;
        }
        else
        {
            // Báo cáo vi phạm: dùng chung nghiệp vụ với /api/moderation/reports/{id}/handle
            // (chặn xử lý lại, gỡ nội dung, đóng báo cáo trùng, khôi phục nội dung bị tự ẩn, thông báo, ghi log).
            await _moderationService.HandleReportAsync(id, new HandleReportRequest
            {
                Status = request.Decision == "dismissed" ? "dismissed" : "resolved",
                RemoveContent = request.HideTargetContent,
                Note = request.ResolutionNote
            }, handlerId);
            return true;
        }

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = handlerId,
            Action = "Xử lý phản hồi / báo cáo",
            Target = $"{feedbackType} #{id}",
            Details = request.ResolutionNote ?? request.Decision,
            LogType = "moderation"
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<FeedbackReportDto> CreateReportAsync(CreateFeedbackReportRequest request, int reporterId)
    {
        // Dùng chung nghiệp vụ với POST /api/community/reports
        var created = await _communityService.ReportAsync(reporterId, new CreateReportRequest
        {
            TargetType = request.TargetType,
            TargetId = request.TargetId,
            Category = request.Category,
            Reason = request.Reason
        });

        var report = await _unitOfWork.Context.Reports
            .AsNoTracking()
            .Include(r => r.Reporter)
            .Include(r => r.Handler)
            .FirstAsync(r => r.Id == created.Id);
        return await MapReportAsync(report);
    }

    public async Task<FeedbackReportDto> SubmitAiFeedbackAsync(CreateAiFeedbackRequest request, int reviewerId)
    {
        var feedback = new AiFeedback
        {
            ReviewedBy = reviewerId,
            TargetType = request.TargetType,
            TargetId = request.TargetId,
            Rating = request.Rating,
            IsAccurate = request.IsAccurate,
            Comment = request.Comment,
            Status = "open",
            CreatedAt = DateTime.UtcNow
        };

        await _unitOfWork.Context.AiFeedbacks.AddAsync(feedback);
        var aiTargetLabel = feedback.TargetType == "meal_plan" ? "Thực đơn AI" : "Tư vấn AI";
        await Notifier.QueueForStaffAsync(
            _unitOfWork.Context,
            NotificationTypes.System,
            $"Phản hồi AI mới ({feedback.Rating}/5 sao): {aiTargetLabel} #{feedback.TargetId}.",
            excludeUserId: reviewerId);
        await _unitOfWork.CommitAsync();

        var list = await GetFeedbacksAsync("ai_feedback", null, null, null);
        return list.First(r => r.Id == feedback.Id && r.FeedbackType == "ai_feedback");
    }

    private async Task<FeedbackReportDto> MapReportAsync(
        Report r,
        Dictionary<(string TargetType, int TargetId), (int Count, double Score)>? scores = null)
    {
        string targetTitle = r.TargetType == "recipe" ? $"Công thức #{r.TargetId}" :
                             r.TargetType == "comment" ? $"Bình luận #{r.TargetId}" : $"Bài viết #{r.TargetId}";

        if (r.TargetType == "recipe")
        {
            var recipe = await _unitOfWork.Context.Recipes.FindAsync(r.TargetId);
            if (recipe != null) targetTitle = recipe.Title;
        }
        else if (r.TargetType == "post")
        {
            var post = await _unitOfWork.Context.Posts.FindAsync(r.TargetId);
            if (post != null) targetTitle = post.Title;
        }

        (int Count, double Score) sc = default;
        if (scores != null)
        {
            scores.TryGetValue((r.TargetType, r.TargetId), out sc);
        }
        else
        {
            var score = Math.Round(ReportScoring.ReporterWeight(r.Reporter?.CreatedAt ?? DateTime.UtcNow), 2);
            sc = (1, score);
        }

        var reporterName = r.Reporter?.DisplayName ?? "Người dùng";
        var reporterAgeDays = r.Reporter != null
            ? Math.Max(0, (int)(DateTime.UtcNow - r.Reporter.CreatedAt).TotalDays)
            : 0;

        return new FeedbackReportDto
        {
            Id = r.Id,
            FeedbackType = "report",
            ReporterName = reporterName,
            ReporterEmail = r.Reporter?.Email ?? string.Empty,
            ReporterAvatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(reporterName)}&background=006948&color=ffffff",
            TargetType = r.TargetType,
            TargetId = r.TargetId,
            TargetTitle = targetTitle,
            Category = r.Category,
            CategoryLabel = MapCategoryLabel(r.Category),
            Content = r.Reason,
            Status = r.Status,
            CreatedAt = r.CreatedAt.ToString("dd/MM/yyyy HH:mm"),
            HandledAt = r.HandledAt?.ToString("dd/MM/yyyy HH:mm"),
            HandlerName = r.Handler?.DisplayName,
            ResolutionNote = r.Status == "resolved" ? "Đã xử lý bởi Điều phối viên." : (r.Status == "dismissed" ? "Đã từ chối báo cáo." : null),
            ReportCount = sc.Count == 0 ? 1 : sc.Count,
            TrustScore = sc.Score,
            Priority = ReportScoring.Priority(sc.Score),
            ReporterAgeDays = reporterAgeDays
        };
    }

    private static string MapCategoryLabel(string category) => category switch
    {
        "nutrition_misinformation" => "Sai lệch Dinh dưỡng",
        "spam" => "Spam / Quảng cáo rác",
        "offensive" => "Ngôn từ thù địch",
        "inappropriate" => "Không phù hợp",
        "ai_accuracy" => "Đánh giá chất lượng AI",
        _ => "Báo cáo khác"
    };
}
