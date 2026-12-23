using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using VeggieAI.Model.Constants;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Repositories;

namespace VeggieAI.Service.Services;

public interface IModerationService
{
    Task<List<ModerationItemDto>> GetPendingItemsAsync(string? type = null);
    Task<List<ModerationItemDto>> GetModerationHistoryAsync(int limit = 30);
    Task<bool> ModerateAsync(string id, ModerationActionRequest request, int reviewerId);
    Task<int> GetPendingCountAsync();

    /// <summary>Danh sách báo cáo vi phạm cho staff. status: open (mặc định) | resolved | dismissed | all.</summary>
    Task<PagedResult<StaffReportDto>> GetReportsAsync(string? status, PageQuery page, CancellationToken ct = default);

    /// <summary>Xử lý báo cáo: resolved (có thể gỡ nội dung) hoặc dismissed. Gửi thông báo kết quả cho người báo cáo.</summary>
    Task<StaffReportDto> HandleReportAsync(int reportId, HandleReportRequest request, int handlerId, CancellationToken ct = default);
}

public class ModerationService : IModerationService
{
    private readonly IUnitOfWork _unitOfWork;

    public ModerationService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<List<ModerationItemDto>> GetPendingItemsAsync(string? type = null)
    {
        var normalizedType = string.IsNullOrWhiteSpace(type) ? "all" : type.Trim().ToLowerInvariant();
        var posts = await _unitOfWork.Moderation.GetPendingModerationPostsAsync(normalizedType);
        var result = posts.Select(p =>
        {
            var log = p.ModerationLogs.OrderByDescending(l => l.ReviewedAt).FirstOrDefault();
            return new ModerationItemDto
            {
                Id = $"mod-{p.Id}",
                Title = p.Title,
                Author = p.User?.DisplayName ?? "Tác giả",
                AuthorAvatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(p.User?.DisplayName ?? "Author")}&background=006948&color=ffffff",
                Category = p.Recipe?.Category?.Name ?? (p.PostType == "video" ? "Video Thực dưỡng" : "Blog Chia sẻ"),
                SubmittedAt = p.CreatedAt.ToString("yyyy-MM-dd HH:mm"),
                Type = p.PostType,
                Status = p.Status,
                AiScore = log?.AiConfidence is { } confidence ? (int)(confidence * 100) : 0,
                FlagReason = log?.Reason,
                HasRecipeNutrition = p.Recipe?.KcalPerServing > 0,
                Calories = (int)Math.Round(p.Recipe?.KcalPerServing ?? 0),
                Protein = p.Recipe != null ? $"{p.Recipe.ProteinG}g" : "",
                Carbs = p.Recipe != null ? $"{p.Recipe.CarbG}g" : "",
                Fat = p.Recipe != null ? $"{p.Recipe.FatG}g" : "",
                Content = p.Content,
                MediaUrl = p.MediaUrl
            };
        }).ToList();

        if (normalizedType is "all" or "recipe")
        {
            var unlinkedRecipes = await _unitOfWork.Moderation.GetPendingStandaloneRecipesAsync();

            foreach (var r in unlinkedRecipes)
            {
                result.Add(new ModerationItemDto
                {
                    Id = $"r{r.Id}",
                    Title = r.Title,
                    Author = r.Creator?.DisplayName ?? "Người dùng",
                    AuthorAvatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(r.Creator?.DisplayName ?? "User")}&background=006948&color=ffffff",
                    Category = r.Category?.Name ?? "Công thức món chay",
                    SubmittedAt = r.CreatedAt.ToString("yyyy-MM-dd HH:mm"),
                    Type = "recipe",
                    Status = "pending",
                    HasRecipeNutrition = r.KcalPerServing > 0,
                    Calories = (int)Math.Round(r.KcalPerServing),
                    Protein = $"{r.ProteinG}g",
                    Carbs = $"{r.CarbG}g",
                    Fat = $"{r.FatG}g",
                    Content = r.Instructions,
                    MediaUrl = r.ImageUrl
                });
            }
        }

        return result.OrderByDescending(item => item.SubmittedAt, StringComparer.Ordinal).ToList();
    }

    public async Task<List<ModerationItemDto>> GetModerationHistoryAsync(int limit = 30)
    {
        var logs = await _unitOfWork.Context.ModerationLogs
            .Include(l => l.Post)
                .ThenInclude(p => p!.User)
            .Include(l => l.Post)
                .ThenInclude(p => p!.Recipe)
                    .ThenInclude(r => r!.Category)
            .Include(l => l.Reviewer)
            .Where(l => l.Decision != "pending")
            .OrderByDescending(l => l.ReviewedAt)
            .Take(limit)
            .ToListAsync();

        return logs.Where(l => l.Post != null).Select(l =>
        {
            var p = l.Post!;
            return new ModerationItemDto
            {
                Id = $"mod-{p.Id}",
                Title = p.Title,
                Author = p.User?.DisplayName ?? "Người dùng",
                AuthorAvatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(p.User?.DisplayName ?? "User")}&background=006948&color=ffffff",
                Category = p.Recipe?.Category?.Name ?? (p.PostType == "video" ? "Video Thực dưỡng" : "Bài viết Cộng đồng"),
                SubmittedAt = p.CreatedAt.ToString("yyyy-MM-dd HH:mm"),
                Type = p.PostType,
                Status = p.Status,
                Decision = l.Decision,
                FlagReason = l.Reason,
                ReviewedBy = l.Reviewer?.DisplayName ?? "Điều phối viên (Mod)",
                ReviewedAt = l.ReviewedAt.ToString("yyyy-MM-dd HH:mm"),
                HasRecipeNutrition = p.Recipe?.KcalPerServing > 0,
                Calories = (int)Math.Round(p.Recipe?.KcalPerServing ?? 0),
                Protein = p.Recipe != null ? $"{p.Recipe.ProteinG}g" : "",
                Carbs = p.Recipe != null ? $"{p.Recipe.CarbG}g" : "",
                Fat = p.Recipe != null ? $"{p.Recipe.FatG}g" : "",
                Content = p.Content,
                MediaUrl = p.MediaUrl
            };
        }).ToList();
    }

    public async Task<bool> ModerateAsync(string id, ModerationActionRequest request, int reviewerId)
    {
        var postId = ParseId(id);
        var post = await _unitOfWork.Moderation.GetPendingPostByIdAsync(postId);
        if (post == null)
        {
            if (await _unitOfWork.Context.Posts.AnyAsync(p => p.Id == postId))
                throw AppException.Conflict("Bài viết không còn chờ duyệt. Hãy tải lại hàng đợi.");
            return false;
        }

        var decision = (request.Decision ?? "").Trim().ToLowerInvariant();
        if (decision is not ("approved" or "rejected" or "revision"))
            throw new AppException("Quyết định không hợp lệ. Cho phép: approved, rejected, revision.");

        post.Status = decision switch
        {
            "approved" => "published",
            "rejected" => "removed",
            _ => "pending"
        };

        var reason = string.IsNullOrWhiteSpace(request.Reason)
            ? decision switch
            {
                "approved" => "Bài viết phù hợp với tiêu chuẩn cộng đồng.",
                "revision" => "Bài viết cần chỉnh sửa thêm trước khi xuất bản.",
                _ => "Nội dung vi phạm tiêu chuẩn cộng đồng."
            }
            : request.Reason.Trim();

        var log = new ModerationLog
        {
            PostId = post.Id,
            ReviewedBy = reviewerId,
            Decision = decision,
            RiskLevel = "low",
            Reason = reason,
            ReviewedAt = DateTime.UtcNow
        };
        await _unitOfWork.Moderation.AddModerationLogAsync(log);

        var title = Notifier.Quote(post.Title);
        Notifier.Queue(_unitOfWork.Context, post.UserId, NotificationTypes.PostReview, decision switch
        {
            "approved" => $"Bài viết {title} đã được duyệt và hiển thị trên cộng đồng.",
            "revision" => $"Bài viết {title} cần chỉnh sửa trước khi xuất bản. Lý do: {reason}",
            _ => $"Bài viết {title} không được duyệt. Lý do: {reason}"
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<PagedResult<StaffReportDto>> GetReportsAsync(string? status, PageQuery page, CancellationToken ct = default)
    {
        var db = _unitOfWork.Context;
        var s = string.IsNullOrWhiteSpace(status) ? "open" : status.Trim().ToLowerInvariant();
        var q = db.Reports.AsNoTracking().AsQueryable();
        if (s != "all") q = q.Where(r => r.Status == s);

        var total = await q.CountAsync(ct);
        var all = await q.Select(r => new
        {
            r.Id,
            r.TargetType,
            r.TargetId,
            r.Category,
            r.Reason,
            r.Status,
            r.CreatedAt,
            r.HandledAt,
            r.ReporterId,
            ReporterName = r.Reporter != null ? r.Reporter.DisplayName : "",
            ReporterCreatedAt = r.Reporter != null ? r.Reporter.CreatedAt : DateTime.UtcNow,
        }).ToListAsync(ct);

        // Điểm theo nội dung: tổng trọng số (tuổi tài khoản) của các người báo cáo khác nhau có báo cáo đang mở
        var openByTarget = await db.Reports.AsNoTracking().Where(r => r.Status == "open")
            .Select(r => new { r.TargetType, r.TargetId, r.ReporterId, Created = r.Reporter != null ? r.Reporter.CreatedAt : DateTime.UtcNow })
            .ToListAsync(ct);
        var scores = openByTarget.GroupBy(r => (r.TargetType, r.TargetId)).ToDictionary(g => g.Key, g =>
        {
            var d = g.GroupBy(x => x.ReporterId).Select(x => x.First()).ToList();
            return (Count: d.Count, Score: Math.Round(d.Sum(x => ReportScoring.ReporterWeight(x.Created)), 2));
        });

        var ordered = all.Select(r =>
        {
            scores.TryGetValue((r.TargetType, r.TargetId), out var sc);
            return (r, sc);
        });
        ordered = s == "open"
            ? ordered.OrderByDescending(x => x.sc.Score).ThenByDescending(x => x.r.CreatedAt)
            : ordered.OrderByDescending(x => x.r.CreatedAt);

        var items = new List<StaffReportDto>();
        foreach (var (r, sc) in ordered.Skip(page.Skip).Take(page.PageSize))
            items.Add(new StaffReportDto(r.Id, r.TargetType, r.TargetId, await TargetPreviewAsync(r.TargetType, r.TargetId, ct),
                r.Category, r.Reason, r.Status, r.ReporterName, r.CreatedAt, r.HandledAt,
                sc.Count == 0 ? 1 : sc.Count, sc.Score, ReportScoring.Priority(sc.Score),
                (int)(DateTime.UtcNow - r.ReporterCreatedAt).TotalDays));

        return new PagedResult<StaffReportDto> { Items = items, TotalCount = total, Page = page.Page, PageSize = page.PageSize };
    }

    public async Task<StaffReportDto> HandleReportAsync(int reportId, HandleReportRequest request, int handlerId, CancellationToken ct = default)
    {
        var db = _unitOfWork.Context;
        var report = await db.Reports.Include(r => r.Reporter).FirstOrDefaultAsync(r => r.Id == reportId, ct)
                     ?? throw AppException.NotFound("Báo cáo");
        if (report.Status != "open") throw AppException.Conflict("Báo cáo này đã được xử lý.");

        var status = (request.Status ?? "").Trim().ToLowerInvariant();
        if (status is not ("resolved" or "dismissed"))
            throw new AppException("status phải là resolved hoặc dismissed.");

        string? removedOwnerMessage = null;
        int removedOwnerId = 0;
        if (status == "resolved" && request.RemoveContent)
        {
            switch (report.TargetType)
            {
                case "post":
                    var post = await db.Posts.FirstOrDefaultAsync(p => p.Id == report.TargetId, ct);
                    if (post != null && post.Status != "removed")
                    {
                        post.Status = "removed";
                        removedOwnerId = post.UserId;
                        removedOwnerMessage = $"Bài viết {Notifier.Quote(post.Title)} đã bị gỡ do vi phạm tiêu chuẩn cộng đồng.";
                    }
                    break;
                case "comment":
                    var comment = await db.Comments.FirstOrDefaultAsync(c => c.Id == report.TargetId, ct);
                    if (comment != null && comment.Status != "removed")
                    {
                        comment.Status = "removed";
                        removedOwnerId = comment.UserId;
                        removedOwnerMessage = "Một bình luận của bạn đã bị gỡ do vi phạm tiêu chuẩn cộng đồng.";
                    }
                    break;
                case "recipe":
                    var recipe = await db.Recipes.FirstOrDefaultAsync(r => r.Id == report.TargetId, ct);
                    if (recipe != null && recipe.Status != "hidden")
                    {
                        recipe.Status = "hidden";
                        recipe.UpdatedAt = DateTime.UtcNow;
                        removedOwnerId = recipe.CreatedBy;
                        removedOwnerMessage = $"Công thức {Notifier.Quote(recipe.Title)} đã bị ẩn do vi phạm tiêu chuẩn.";
                    }
                    break;
            }
        }

        report.Status = status;
        report.HandledBy = handlerId > 0 ? handlerId : null;
        report.HandledAt = DateTime.UtcNow;

        var siblings = await db.Reports.Where(r => r.Id != report.Id && r.Status == "open"
            && r.TargetType == report.TargetType && r.TargetId == report.TargetId).ToListAsync(ct);
        if (status == "resolved" && request.RemoveContent)
        {
            // Nội dung đã gỡ → đóng luôn các báo cáo còn mở của cùng nội dung
            foreach (var sib in siblings)
            {
                sib.Status = "resolved"; sib.HandledBy = report.HandledBy; sib.HandledAt = report.HandledAt;
                Notifier.Queue(db, sib.ReporterId, NotificationTypes.ReportResult, $"Báo cáo #{sib.Id} của bạn đã được xử lý. Cảm ơn bạn đã giúp cộng đồng VeggieAI an toàn hơn.");
            }
        }
        else if (siblings.Count == 0)
        {
            // Không còn báo cáo nào mở: khôi phục nội dung đã bị tự động ẩn
            if (report.TargetType == "post")
            {
                var fp = await db.Posts.FirstOrDefaultAsync(p => p.Id == report.TargetId && p.Status == "flagged", ct);
                if (fp != null) fp.Status = "published";
            }
            else if (report.TargetType == "comment")
            {
                var fc = await db.Comments.FirstOrDefaultAsync(c => c.Id == report.TargetId && c.Status == "hidden", ct);
                if (fc != null) fc.Status = "visible";
            }
        }

        var note = string.IsNullOrWhiteSpace(request.Note) ? "" : $" Ghi chú: {request.Note.Trim()}";
        Notifier.Queue(db, report.ReporterId, NotificationTypes.ReportResult, status == "resolved"
            ? $"Báo cáo #{report.Id} của bạn đã được xử lý. Cảm ơn bạn đã giúp cộng đồng VeggieAI an toàn hơn.{note}"
            : $"Báo cáo #{report.Id} của bạn đã được xem xét và không ghi nhận vi phạm.{note}");
        if (removedOwnerMessage != null && removedOwnerId != report.ReporterId)
            Notifier.Queue(db, removedOwnerId, NotificationTypes.ReportResult, removedOwnerMessage);

        await db.SystemLogs.AddAsync(new SystemLog
        {
            UserId = report.HandledBy,
            Action = "Xử lý báo cáo vi phạm",
            Target = $"report #{report.Id} ({report.TargetType} #{report.TargetId})",
            Details = $"{status}{(status == "resolved" && request.RemoveContent ? ", gỡ nội dung" : "")}"
                      + (string.IsNullOrWhiteSpace(request.Note) ? "" : $": {request.Note.Trim()}"),
            LogType = "moderation"
        }, ct);

        await _unitOfWork.CommitAsync();

        return new StaffReportDto(report.Id, report.TargetType, report.TargetId,
            await TargetPreviewAsync(report.TargetType, report.TargetId, ct), report.Category, report.Reason, report.Status,
            report.Reporter?.DisplayName ?? "", report.CreatedAt, report.HandledAt);
    }

    private async Task<string?> TargetPreviewAsync(string type, int id, CancellationToken ct)
    {
        var db = _unitOfWork.Context;
        var text = type switch
        {
            "post" => await db.Posts.Where(p => p.Id == id).Select(p => p.Title).FirstOrDefaultAsync(ct),
            "comment" => await db.Comments.Where(c => c.Id == id).Select(c => c.Content).FirstOrDefaultAsync(ct),
            "recipe" => await db.Recipes.Where(r => r.Id == id).Select(r => r.Title).FirstOrDefaultAsync(ct),
            _ => null
        };
        return text is { Length: > 160 } ? text[..160] + "…" : text;
    }

    public Task<int> GetPendingCountAsync() => _unitOfWork.Moderation.GetPendingCountAsync();

    private static int ParseId(string id)
    {
        if (int.TryParse(id, out var num)) return num;
        if (id.StartsWith("mod-", StringComparison.OrdinalIgnoreCase) && int.TryParse(id[4..], out var parsed))
        {
            return parsed;
        }
        return 0;
    }
}

public interface IAiService
{
    Task<List<AiModelDto>> GetModelsAsync();
    Task<AiMonitoringSummaryDto> GetMonitoringSummaryAsync();
    Task<List<AiTelemetryLogDto>> GetTelemetryLogsAsync(int limit = 20);
    Task<NutritionAnalysisResponse> ParseNutritionAsync(string recipeText, int? userId = null);

    /// <summary>Đổi trạng thái mô hình và trả về mô hình sau cập nhật (null nếu không tồn tại).</summary>
    Task<AiModelDto?> UpdateModelStatusAsync(int id, string status);
}

public class AiService : IAiService
{
    // Khớp CHECK constraint cột AiModel.Status trong VeggieAI_Database.sql
    private static readonly HashSet<string> AllowedModelStatuses = new(StringComparer.OrdinalIgnoreCase) { "active", "inactive", "retraining" };

    /// <summary>Khối lượng mặc định (g) khi văn bản không ghi rõ số gam cho nguyên liệu.</summary>
    private const decimal DefaultPortionGrams = 100m;

    private readonly IUnitOfWork _unitOfWork;
    private readonly VeggieAI.Service.Services.AI.ILlmClient _llm;
    private readonly ILogger<AiService> _log;

    public AiService(IUnitOfWork unitOfWork, VeggieAI.Service.Services.AI.ILlmClient llm, ILogger<AiService> log)
    {
        _unitOfWork = unitOfWork;
        _llm = llm;
        _log = log;
    }

    /// <summary>
    /// Danh sách mô hình kèm số liệu thật từ AiModelLog: tổng lượt gọi, độ trễ trung bình
    /// và Accuracy = tỉ lệ lượt gọi thành công (%). Mô hình chưa có log → 0.
    /// </summary>
    public async Task<List<AiModelDto>> GetModelsAsync()
    {
        var models = await _unitOfWork.AiModels.GetAllAsync();
        var stats = await _unitOfWork.AiModels.GetLogStatsByModelAsync();
        return models.OrderBy(m => m.Id).Select(m => ToDto(m, stats.GetValueOrDefault(m.Id))).ToList();
    }

    private static readonly Dictionary<string, string> FeatureLabels = new(StringComparer.OrdinalIgnoreCase)
    {
        ["chatbot"] = "Chatbot AI (Gemini)",
        ["chat_db"] = "Chatbot (Kho tri thức DB)",
        ["meal_planner"] = "Lập thực đơn AI",
        ["meal_planner_quick"] = "Lập thực đơn nhanh",
        ["meal_planner_rule"] = "Lập thực đơn (Rule Engine)",
        ["vision"] = "Quét ảnh Nguyên liệu",
        ["vision_scan"] = "Quét ảnh Nguyên liệu",
        ["youtube_recipe"] = "Đọc Video YouTube",
        ["community_recipe"] = "Trích xuất Công thức Bài viết",
        ["nutrition_parse"] = "Phân tích Dinh dưỡng",
        ["moderation"] = "Kiểm duyệt Nội dung AI",
        ["meal_planner_llm"] = "Lập thực đơn AI",
    };

    private static string ResolveFeatureKey(AiModelLog l)
    {
        if (!string.IsNullOrWhiteSpace(l.Feature)) return l.Feature.Trim().ToLowerInvariant();
        if (!string.IsNullOrWhiteSpace(l.MetricName) && FeatureLabels.ContainsKey(l.MetricName))
            return l.MetricName.Trim().ToLowerInvariant();
        return (l.Model?.Type ?? "chatbot").Trim().ToLowerInvariant();
    }

    private static string GetFeatureLabel(string feature) =>
        FeatureLabels.TryGetValue(feature, out var label) ? label : feature.ToUpperInvariant();

    public async Task<AiMonitoringSummaryDto> GetMonitoringSummaryAsync()
    {
        var db = _unitOfWork.Context;
        var logs = await db.AiModelLogs
            .AsNoTracking()
            .Include(l => l.Model)
            .Where(l => !(l.MetricName == "Accuracy" && l.Feature == null && l.QuerySummary == null))
            .OrderByDescending(l => l.CreatedAt)
            .Take(1000)
            .ToListAsync();

        var modules = logs
            .GroupBy(ResolveFeatureKey)
            .Select(g =>
            {
                var total = g.Count();
                var ok = g.Count(x => x.IsSuccess);
                var avgLat = total > 0 ? (int)Math.Round(g.Average(x => (double)(x.LatencyMs ?? 0))) : 0;
                var tokens = g.Sum(x => x.TokensUsed ?? 0);
                var last = g.Max(x => x.CreatedAt);
                return new AiModuleUsageDto
                {
                    Feature = g.Key,
                    Label = GetFeatureLabel(g.Key),
                    TotalCalls = total,
                    SuccessCalls = ok,
                    FailedCalls = total - ok,
                    AvgLatencyMs = avgLat,
                    TotalTokens = tokens,
                    LastUsedAt = last.ToString("yyyy-MM-dd HH:mm:ss"),
                };
            })
            .OrderByDescending(m => m.TotalCalls)
            .ToList();

        // Bổ sung số liệu kiểm duyệt AI tự động từ ModerationLog nếu chưa ghi vào AiModelLog
        if (!modules.Any(m => m.Feature == "moderation"))
        {
            var modTotal = await db.ModerationLogs.CountAsync();
            if (modTotal > 0)
            {
                var modLast = await db.ModerationLogs.MaxAsync(m => m.ReviewedAt);
                modules.Add(new AiModuleUsageDto
                {
                    Feature = "moderation",
                    Label = GetFeatureLabel("moderation"),
                    TotalCalls = modTotal,
                    SuccessCalls = modTotal,
                    FailedCalls = 0,
                    AvgLatencyMs = 0,
                    TotalTokens = 0,
                    LastUsedAt = modLast.ToString("yyyy-MM-dd HH:mm:ss"),
                });
            }
        }

        var totalCalls = logs.Count;
        var successCalls = logs.Count(l => l.IsSuccess);
        return new AiMonitoringSummaryDto
        {
            Provider = _llm.ActiveProvider,
            PrimaryModel = _llm.PrimaryModel,
            ProviderConfigured = _llm.IsConfigured,
            TotalCalls = totalCalls,
            SuccessCalls = successCalls,
            FailedCalls = totalCalls - successCalls,
            AvgLatencyMs = totalCalls > 0 ? (int)Math.Round(logs.Average(l => (double)(l.LatencyMs ?? 0))) : 0,
            TotalTokens = logs.Sum(l => l.TokensUsed ?? 0),
            Modules = modules,
        };
    }

    public async Task<List<AiTelemetryLogDto>> GetTelemetryLogsAsync(int limit = 20)
    {
        var take = Math.Clamp(limit, 1, 200);
        var db = _unitOfWork.Context;
        var rawLogs = await _unitOfWork.AiModels.GetRecentLogsAsync(take);
        var filteredLogs = rawLogs
            .Where(l => !(l.MetricName == "Accuracy" && l.Feature == null && l.QuerySummary == null))
            .ToList();

        var items = filteredLogs.Select(l =>
        {
            var feature = ResolveFeatureKey(l);
            var label = GetFeatureLabel(feature);
            var modelName = l.Model?.Name ?? "VeggieAI";
            var sourceName = !string.IsNullOrWhiteSpace(l.MetricName) && l.MetricName != "Accuracy"
                ? l.MetricName
                : modelName;
            var query = l.QuerySummary ?? string.Empty;
            var msg = l.ErrorMessage
                ?? (!string.IsNullOrWhiteSpace(query)
                    ? query
                    : $"{modelName}: {(l.IsSuccess ? "thành công" : "thất bại")} • {l.LatencyMs ?? 0}ms • {l.TokensUsed ?? 0} tokens");

            return (CreatedAtUtc: l.CreatedAt, Dto: new AiTelemetryLogDto
            {
                Id = $"log-{l.Id}",
                Timestamp = l.CreatedAt.ToLocalTime().ToString("HH:mm:ss"),
                CreatedAt = l.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                Tag = feature.ToUpperInvariant(),
                Feature = feature,
                FeatureLabel = label,
                ModelName = sourceName,
                Provider = l.Model?.Provider ?? _llm.ActiveProvider,
                UserName = l.User?.DisplayName ?? "Hệ thống",
                UserEmail = l.User?.Email,
                QuerySummary = query,
                Message = msg,
                TokensUsed = l.TokensUsed ?? 0,
                LatencyMs = l.LatencyMs ?? 0,
                Type = l.IsSuccess ? "success" : "error"
            });
        }).ToList();

        // Nếu nhật ký AiModelLog còn ít (hệ thống mới nâng cấp), bổ sung lịch sử thực thi AI thực tế từ các bảng nghiệp vụ toàn dự án
        if (items.Count < take)
        {
            var need = Math.Min(25, take - items.Count);
            var chatRows = await db.ChatMessages
                .AsNoTracking()
                .Include(m => m.Session!).ThenInclude(s => s.User)
                .Where(m => m.Sender == "user")
                .OrderByDescending(m => m.CreatedAt)
                .Take(need)
                .ToListAsync();

            foreach (var c in chatRows)
            {
                var summary = c.Content.Length > 140 ? c.Content[..140] + "…" : c.Content;
                items.Add((c.CreatedAt, new AiTelemetryLogDto
                {
                    Id = $"chat-{c.Id}",
                    Timestamp = c.CreatedAt.ToLocalTime().ToString("HH:mm:ss"),
                    CreatedAt = c.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    Tag = "CHATBOT",
                    Feature = "chatbot",
                    FeatureLabel = GetFeatureLabel("chatbot"),
                    ModelName = "Chat History",
                    Provider = "VeggieAI",
                    UserName = c.Session?.User?.DisplayName ?? $"User #{c.Session?.UserId}",
                    UserEmail = c.Session?.User?.Email,
                    QuerySummary = summary,
                    Message = summary,
                    TokensUsed = 0,
                    LatencyMs = 0,
                    Type = "success"
                }));
            }

            var scanRows = await db.IngredientScans
                .AsNoTracking()
                .Include(s => s.User)
                .OrderByDescending(s => s.CreatedAt)
                .Take(Math.Min(10, need))
                .ToListAsync();

            foreach (var s in scanRows)
            {
                items.Add((s.CreatedAt, new AiTelemetryLogDto
                {
                    Id = $"scan-{s.Id}",
                    Timestamp = s.CreatedAt.ToLocalTime().ToString("HH:mm:ss"),
                    CreatedAt = s.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    Tag = "VISION_SCAN",
                    Feature = "vision_scan",
                    FeatureLabel = GetFeatureLabel("vision_scan"),
                    ModelName = "Gemini Vision",
                    Provider = "Google Gemini",
                    UserName = s.User?.DisplayName ?? $"User #{s.UserId}",
                    UserEmail = s.User?.Email,
                    QuerySummary = "Quét ảnh nguyên liệu",
                    Message = $"Quét ảnh nguyên liệu (#{s.Id})",
                    TokensUsed = 0,
                    LatencyMs = 0,
                    Type = "success"
                }));
            }

            var planRows = await db.MealPlans
                .AsNoTracking()
                .Include(p => p.User)
                .OrderByDescending(p => p.CreatedAt)
                .Take(Math.Min(10, need))
                .ToListAsync();

            foreach (var p in planRows)
            {
                var summary = $"Thực đơn {p.StartDate:dd/MM} – {p.EndDate:dd/MM} (mục tiêu: {p.HealthGoal})";
                items.Add((p.CreatedAt, new AiTelemetryLogDto
                {
                    Id = $"plan-{p.Id}",
                    Timestamp = p.CreatedAt.ToLocalTime().ToString("HH:mm:ss"),
                    CreatedAt = p.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    Tag = "MEAL_PLANNER",
                    Feature = "meal_planner",
                    FeatureLabel = GetFeatureLabel("meal_planner"),
                    ModelName = "Meal Planner",
                    Provider = "VeggieAI",
                    UserName = p.User?.DisplayName ?? $"User #{p.UserId}",
                    UserEmail = p.User?.Email,
                    QuerySummary = summary,
                    Message = summary,
                    TokensUsed = 0,
                    LatencyMs = 0,
                    Type = "success"
                }));
            }

            var videoRows = await db.VideoRecipes
                .AsNoTracking()
                .OrderByDescending(v => v.UpdatedAt)
                .Take(Math.Min(10, need))
                .ToListAsync();

            foreach (var v in videoRows)
            {
                var summary = $"Video YouTube: {v.Title ?? v.VideoTitle ?? v.VideoId}";
                items.Add((v.UpdatedAt, new AiTelemetryLogDto
                {
                    Id = $"video-{v.Id}",
                    Timestamp = v.UpdatedAt.ToLocalTime().ToString("HH:mm:ss"),
                    CreatedAt = v.UpdatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
                    Tag = "YOUTUBE_RECIPE",
                    Feature = "youtube_recipe",
                    FeatureLabel = GetFeatureLabel("youtube_recipe"),
                    ModelName = "Gemini Video",
                    Provider = "Google Gemini",
                    UserName = v.CreatedBy.HasValue ? $"User #{v.CreatedBy.Value}" : "Hệ thống",
                    UserEmail = null,
                    QuerySummary = summary,
                    Message = string.IsNullOrWhiteSpace(v.Error) ? summary : $"{summary} • Lỗi: {v.Error}",
                    TokensUsed = 0,
                    LatencyMs = 0,
                    Type = v.Status == "failed" ? "error" : "success"
                }));
            }
        }

        return items
            .OrderByDescending(x => x.CreatedAtUtc)
            .Take(take)
            .Select(x => x.Dto)
            .ToList();
    }

    /// <summary>
    /// Phân tích dinh dưỡng từ văn bản công thức. Mọi con số đều tính từ bảng Ingredient trong CSDL:
    /// 1) tìm tên nguyên liệu xuất hiện trong văn bản, lấy số gam đứng trước (vd "200g tofu"), mặc định 100g;
    /// 2) không khớp được gì và Gemini đã cấu hình → nhờ Gemini ánh xạ văn bản (vd tiếng Việt) sang tên nguyên liệu
    ///    trong danh mục + số gam (Source = "gemini"); Gemini không tự đưa ra số dinh dưỡng.
    /// Vẫn không khớp → Analyzed = false (FE đã có giao diện cho trường hợp này).
    /// </summary>
    public async Task<NutritionAnalysisResponse> ParseNutritionAsync(string recipeText, int? userId = null)
    {
        var sw = System.Diagnostics.Stopwatch.StartNew();
        var text = recipeText ?? string.Empty;
        if (string.IsNullOrWhiteSpace(text))
            return new NutritionAnalysisResponse { Analyzed = false, Source = "database" };

        var ingredients = await _unitOfWork.Context.Ingredients
            .AsNoTracking()
            .Include(i => i.IngredientAllergies).ThenInclude(ia => ia.Allergy)
            .ToListAsync();

        var source = "database";
        var matches = IngredientTextMatcher.Match(text, ingredients, DefaultPortionGrams);
        if (matches.Count == 0 && _llm.IsConfigured)
        {
            matches = await MapWithLlmAsync(text, ingredients, userId);
            if (matches.Count > 0) source = "gemini";
        }
        if (matches.Count == 0)
        {
            await _llm.RecordEventAsync(new AiTelemetryEvent(
                "nutrition_parse", "nutrition_parse", userId, (int)sw.ElapsedMilliseconds, false,
                source, text, null, "Không khớp nguyên liệu trong CSDL"));
            return new NutritionAnalysisResponse { Analyzed = false, Source = source };
        }

        decimal Sum(Func<Ingredient, decimal> per100g) => matches.Sum(m => per100g(m.Ingredient) * m.Grams / 100m);
        var kcal = Sum(i => i.KcalPer100g);
        var protein = Sum(i => i.ProteinPer100g);
        var carb = Sum(i => i.CarbPer100g);
        var fat = Sum(i => i.FatPer100g);
        var iron = Sum(i => i.IronPer100g);
        var b12 = Sum(i => i.B12Per100g);

        // Nhu cầu tham chiếu lấy từ bảng NutrientStandard (người trưởng thành, mức cao nhất trong bảng)
        var standards = await _unitOfWork.Context.NutrientStandards.AsNoTracking().ToListAsync();
        var ironRef = standards.Count > 0 ? standards.Max(s => s.IronMg) : 0m;
        var b12Ref = standards.Count > 0 ? standards.Max(s => s.B12Mcg) : 0m;

        var allergens = matches
            .SelectMany(m => m.Ingredient.IngredientAllergies)
            .Select(ia => ia.Allergy?.Name)
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Distinct()
            .ToList();

        if (source == "database")
        {
            await _llm.RecordEventAsync(new AiTelemetryEvent(
                "nutrition_parse", "nutrition_parse", userId, (int)sw.ElapsedMilliseconds, true,
                "PostgreSQL Ingredients", text));
        }

        return new NutritionAnalysisResponse
        {
            Analyzed = true,
            Source = source,
            Calories = (int)Math.Round(kcal),
            Protein = $"{Math.Round(protein, 1)}g",
            Carbs = $"{Math.Round(carb, 1)}g",
            Fat = $"{Math.Round(fat, 1)}g",
            B12Percent = b12Ref > 0 ? $"{Math.Round(b12 / b12Ref * 100m)}% nhu cầu ({Math.Round(b12, 2)}mcg)" : $"{Math.Round(b12, 2)}mcg",
            IronPercent = ironRef > 0 ? $"{Math.Round(iron / ironRef * 100m)}% nhu cầu ({Math.Round(iron, 1)}mg)" : $"{Math.Round(iron, 1)}mg",
            AbsorptionRating = "Chưa đánh giá (CSDL không có dữ liệu hấp thu)",
            VeganPurity = $"Khớp {matches.Count} nguyên liệu thực vật trong CSDL",
            AllergenAlert = allergens.Count > 0
                ? $"Có chứa: {string.Join(", ", allergens)}"
                : "Không phát hiện chất gây dị ứng trong các nguyên liệu đã khớp",
            MatchedIngredients = matches.Select(m => $"{m.Ingredient.Name} ({Math.Round(m.Grams)}g)").ToList()
        };
    }

    private async Task<List<IngredientTextMatcher.Hit>> MapWithLlmAsync(string text, List<Ingredient> ingredients, int? userId)
    {
        try
        {
            var catalog = string.Join("\n", ingredients.Select(i => $"{i.Id}: {i.Name}"));
            var response = await _llm.GenerateAsync(new LlmRequest
            {
                Task = AI.AiModelTypes.Chatbot,
                Feature = "nutrition_parse",
                QuerySummary = $"Phân tích dinh dưỡng: {text}",
                UserId = userId,
                Temperature = 0,
                MaxOutputTokens = 1024,
                JsonOutput = true,
                SystemPrompt = "Bạn ánh xạ nguyên liệu trong văn bản công thức sang danh mục nguyên liệu cho sẵn. " +
                               "Chỉ dùng id có trong danh mục; bỏ qua nguyên liệu không có trong danh mục. Ước lượng số gam nếu văn bản không ghi. " +
                               "Trả JSON dạng {\"items\":[{\"id\":1,\"grams\":100}]}.",
                Messages = { LlmMessage.User($"Danh mục (id: tên):\n{catalog}\n\nVăn bản công thức:\n{text}") }
            });

            using var doc = System.Text.Json.JsonDocument.Parse(response.Text);
            if (!doc.RootElement.TryGetProperty("items", out var items) || items.ValueKind != System.Text.Json.JsonValueKind.Array)
                return new();

            var byId = ingredients.ToDictionary(i => i.Id);
            var hits = new Dictionary<int, IngredientTextMatcher.Hit>();
            foreach (var item in items.EnumerateArray())
            {
                if (!item.TryGetProperty("id", out var idEl) || !idEl.TryGetInt32(out var id) || !byId.TryGetValue(id, out var ing)) continue;
                var grams = item.TryGetProperty("grams", out var gEl) && gEl.TryGetDecimal(out var g) && g > 0 && g <= 5000 ? g : DefaultPortionGrams;
                hits[id] = new IngredientTextMatcher.Hit(ing, grams);
            }
            return hits.Values.ToList();
        }
        catch (Exception ex)
        {
            // Gemini lỗi/không phản hồi → trả rỗng để API báo "không phân tích được" thay vì 500
            _log.LogWarning(ex, "Không ánh xạ được nguyên liệu bằng LLM cho parse-macros");
            return new();
        }
    }

    public async Task<AiModelDto?> UpdateModelStatusAsync(int id, string status)
    {
        var normalized = (status ?? string.Empty).Trim().ToLowerInvariant();
        if (!AllowedModelStatuses.Contains(normalized))
            throw new AppException($"Trạng thái mô hình không hợp lệ: '{status}'. Cho phép: {string.Join(", ", AllowedModelStatuses)}.");

        var model = await _unitOfWork.AiModels.GetByIdAsync(id);
        if (model == null) return null;

        model.Status = normalized;
        model.UpdatedAt = DateTime.UtcNow;
        _unitOfWork.AiModels.Update(model);
        await _unitOfWork.CommitAsync();

        var stats = await _unitOfWork.AiModels.GetLogStatsByModelAsync();
        return ToDto(model, stats.GetValueOrDefault(model.Id));
    }

    private static AiModelDto ToDto(AiModel m, AiModelLogStats? s) => new()
    {
        Id = m.Id,
        Name = m.Name,
        Type = m.Type,
        Provider = m.Provider,
        Version = m.Version,
        Status = m.Status,
        Accuracy = s is { TotalCalls: > 0 } ? Math.Round((decimal)s.SuccessCalls / s.TotalCalls * 100m, 1) : 0m,
        AvgLatencyMs = (int)Math.Round(s?.AvgLatencyMs ?? 0),
        TotalCalls = s?.TotalCalls ?? 0
    };
}

/// <summary>Tìm nguyên liệu trong văn bản tự do: so khớp không dấu, ưu tiên tên dài, đọc số gam đứng trước.</summary>
internal static class IngredientTextMatcher
{
    public record Hit(Ingredient Ingredient, decimal Grams);

    private static readonly System.Text.RegularExpressions.Regex GramsBefore = new(
        @"(\d+(?:[.,]\d+)?)\s*(kg|g|gr|gram|gam)\s*$",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.Compiled);

    public static List<Hit> Match(string text, IEnumerable<Ingredient> ingredients, decimal defaultGrams)
    {
        var haystack = Fold(text);
        // Mỗi nguyên liệu có thể khớp theo tên chính (trước dấu "(") hoặc tên phụ trong ngoặc
        var candidates = ingredients
            .SelectMany(i => Aliases(i.Name).Select(a => (Ingredient: i, Alias: Fold(a))))
            .Where(c => c.Alias.Length >= 3)
            .OrderByDescending(c => c.Alias.Length)
            .ToList();

        var taken = new bool[haystack.Length];
        var hits = new Dictionary<int, Hit>();
        foreach (var (ingredient, alias) in candidates)
        {
            if (hits.ContainsKey(ingredient.Id)) continue;
            var idx = FindFree(haystack, alias, taken);
            if (idx < 0) continue;
            for (var k = idx; k < idx + alias.Length; k++) taken[k] = true;

            var grams = defaultGrams;
            var before = haystack[..idx];
            var m = GramsBefore.Match(before);
            if (m.Success && decimal.TryParse(m.Groups[1].Value.Replace(',', '.'),
                    System.Globalization.NumberStyles.Number, System.Globalization.CultureInfo.InvariantCulture, out var qty))
            {
                grams = m.Groups[2].Value.Equals("kg", StringComparison.OrdinalIgnoreCase) ? qty * 1000m : qty;
            }
            hits[ingredient.Id] = new Hit(ingredient, grams);
        }
        return hits.Values.ToList();
    }

    private static int FindFree(string haystack, string needle, bool[] taken)
    {
        var start = 0;
        while (start <= haystack.Length - needle.Length)
        {
            var idx = haystack.IndexOf(needle, start, StringComparison.Ordinal);
            if (idx < 0) return -1;
            var boundaryLeft = idx == 0 || !char.IsLetterOrDigit(haystack[idx - 1]);
            var end = idx + needle.Length;
            var boundaryRight = end == haystack.Length || !char.IsLetterOrDigit(haystack[end]);
            var free = true;
            for (var k = idx; k < end && free; k++) free = !taken[k];
            if (boundaryLeft && boundaryRight && free) return idx;
            start = idx + 1;
        }
        return -1;
    }

    private static IEnumerable<string> Aliases(string name)
    {
        var open = name.IndexOf('(');
        if (open < 0)
        {
            yield return name.Trim();
            yield break;
        }
        yield return name[..open].Trim();
        var close = name.IndexOf(')', open);
        var inner = close > open ? name[(open + 1)..close] : name[(open + 1)..];
        if (!string.IsNullOrWhiteSpace(inner)) yield return inner.Trim();
    }

    /// <summary>Chữ thường, bỏ dấu tiếng Việt (đ → d), giữ nguyên độ dài để vị trí khớp không lệch.</summary>
    private static string Fold(string s)
    {
        var chars = new char[s.Length];
        for (var i = 0; i < s.Length; i++)
        {
            var c = char.ToLowerInvariant(s[i]);
            if (c == 'đ') { chars[i] = 'd'; continue; }
            var decomposed = c.ToString().Normalize(System.Text.NormalizationForm.FormD);
            chars[i] = decomposed.Length > 0 ? decomposed[0] : c;
        }
        return new string(chars);
    }
}

public interface IDashboardService
{
    Task<DashboardOverviewDto> GetOverviewStatsAsync();
    Task<List<DietDistributionItemDto>> GetDietDistributionAsync();
    Task<List<WeeklyChartDayDto>> GetWeeklyChartDataAsync(int days = 7);
    Task<List<ActivityItemDto>> GetRecentActivitiesAsync();
}

public class DashboardService : IDashboardService
{
    public const int MinChartDays = 1;
    public const int MaxChartDays = 90;

    /// <summary>Giờ Việt Nam (UTC+7) dùng để gom số liệu theo ngày cho biểu đồ.</summary>
    private static readonly TimeSpan VnOffset = TimeSpan.FromHours(7);

    private readonly IUnitOfWork _unitOfWork;

    public DashboardService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<DashboardOverviewDto> GetOverviewStatsAsync()
    {
        var db = _unitOfWork.Context;
        var now = DateTime.UtcNow;
        var thirtyDaysAgo = now.AddDays(-30);
        var sixtyDaysAgo = now.AddDays(-60);

        var totalUsers = await db.Users.CountAsync();
        var totalMods = await db.Users.CountAsync(u => u.Role == RoleConstants.Mod);
        var totalRoles = await db.Roles.CountAsync();
        var usersLast30 = await db.Users.CountAsync(u => u.CreatedAt >= thirtyDaysAgo);
        var usersPrev30 = await db.Users.CountAsync(u => u.CreatedAt >= sixtyDaysAgo && u.CreatedAt < thirtyDaysAgo);

        var totalRecipes = await db.Recipes.CountAsync();
        var totalCategories = await db.Categories.CountAsync();
        var totalIngredients = await db.Ingredients.CountAsync();
        var blogsCount = await db.Posts.CountAsync(p => p.PostType == "blog");
        var videosCount = await db.Posts.CountAsync(p => p.PostType == "video");
        var blogsLast30 = await db.Posts.CountAsync(p => p.PostType == "blog" && p.CreatedAt >= thirtyDaysAgo);
        var blogsPrev30 = await db.Posts.CountAsync(p => p.PostType == "blog" && p.CreatedAt >= sixtyDaysAgo && p.CreatedAt < thirtyDaysAgo);
        var videosLast30 = await db.Posts.CountAsync(p => p.PostType == "video" && p.CreatedAt >= thirtyDaysAgo);
        var videosPrev30 = await db.Posts.CountAsync(p => p.PostType == "video" && p.CreatedAt >= sixtyDaysAgo && p.CreatedAt < thirtyDaysAgo);
        var pendingCount = await _unitOfWork.Moderation.GetPendingCountAsync();
        var openFeedbacks = await db.Reports.CountAsync(r => r.Status == "open");
        var activeChallenges = await db.VeganChallenges.CountAsync(c => c.Status == "active");
        var pendingScans = await db.VeganProductScans.CountAsync(s => s.VeganStatus == "pending_review");

        var totalAiQueries = await db.AiModelLogs.CountAsync();
        var failedAiQueries = await db.AiModelLogs.CountAsync(l => !l.IsSuccess);
        var aiAccuracy = totalAiQueries > 0
            ? $"{Math.Round((decimal)(totalAiQueries - failedAiQueries) / totalAiQueries * 100m, 1)}%"
            : "Chưa có dữ liệu";

        // Số liệu thật của tiến trình API đang chạy (không phải cả cụm máy chủ)
        var process = System.Diagnostics.Process.GetCurrentProcess();
        var usedMb = process.WorkingSet64 / 1024 / 1024;
        var availableMb = GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / 1024 / 1024;
        var ramPercent = availableMb > 0 ? (int)Math.Clamp(Math.Round(usedMb * 100.0 / availableMb), 0, 100) : 0;
        var host = Environment.GetEnvironmentVariable("RENDER_SERVICE_NAME") ?? Environment.MachineName;
        var region = Environment.GetEnvironmentVariable("RENDER_REGION");

        return new DashboardOverviewDto
        {
            TotalUsers = totalUsers,
            TotalMods = totalMods,
            TotalRoles = totalRoles,
            UserGrowth = GrowthPercent(usersLast30, usersPrev30),
            TotalRecipes = totalRecipes,
            TotalCategories = totalCategories,
            TotalIngredients = totalIngredients,
            TotalBlogs = blogsCount,
            BlogGrowth = GrowthPercent(blogsLast30, blogsPrev30),
            TotalVideos = videosCount,
            VideoGrowth = GrowthPercent(videosLast30, videosPrev30),
            PendingModeration = pendingCount,
            OpenFeedbacks = openFeedbacks,
            ActiveChallenges = activeChallenges,
            PendingProductScans = pendingScans,
            TotalAiQueries = totalAiQueries,
            SystemErrorsCount = failedAiQueries,
            Cluster = string.IsNullOrWhiteSpace(region) ? host : $"{host} ({region})",
            RamUsage = $"{usedMb}MB / {availableMb}MB",
            RamPercent = ramPercent,
            GpuLoad = "Không áp dụng (AI chạy qua Gemini API)",
            AiAccuracy = aiAccuracy
        };
    }

    /// <summary>% thay đổi 30 ngày gần nhất so với 30 ngày trước đó; kỳ trước = 0 thì trả 100% nếu có phát sinh, ngược lại 0.</summary>
    private static decimal GrowthPercent(int current, int previous) =>
        previous > 0
            ? Math.Round((decimal)(current - previous) / previous * 100m, 1)
            : (current > 0 ? 100m : 0m);

    /// <summary>
    /// CSDL chưa có trường "chế độ ăn" (vegan/lacto-ovo...), nên thống kê theo mục tiêu sức khỏe thật trong HealthProfile.
    /// </summary>
    public async Task<List<DietDistributionItemDto>> GetDietDistributionAsync()
    {
        var db = _unitOfWork.Context;
        var totalUsers = await db.Users.CountAsync(u => u.Role == RoleConstants.User);
        if (totalUsers == 0) return new List<DietDistributionItemDto>();

        var byGoal = await db.HealthProfiles
            .Where(h => h.User != null && h.User.Role == RoleConstants.User)
            .GroupBy(h => h.HealthGoal)
            .Select(g => new { Goal = g.Key, Count = g.Count() })
            .ToListAsync();
        var withProfile = byGoal.Sum(g => g.Count);

        var groups = new[]
        {
            (Type: "loss", Name: "Giảm cân", Color: "#006948"),
            (Type: "maintain", Name: "Duy trì cân nặng", Color: "#336b53"),
            (Type: "gain", Name: "Tăng cân / tăng cơ", Color: "#556447"),
        };

        var result = groups.Select(g =>
        {
            var count = byGoal.Where(x => x.Goal == g.Type).Sum(x => x.Count);
            return BuildItem(g.Type, g.Name, g.Color, count, totalUsers);
        }).ToList();
        result.Add(BuildItem("none", "Chưa có hồ sơ sức khỏe", "#9aa59d", Math.Max(0, totalUsers - withProfile), totalUsers));
        return result;
    }

    private static DietDistributionItemDto BuildItem(string type, string name, string color, int count, int total)
    {
        var percent = total > 0 ? Math.Round((decimal)count / total * 100m, 1) : 0m;
        return new DietDistributionItemDto
        {
            Name = name,
            Type = type,
            Count = count,
            Percent = percent,
            Color = color,
            Subtext = $"{count:N0} người dùng ({percent}%)"
        };
    }

    /// <summary>
    /// Biểu đồ theo ngày (giờ VN) cho <paramref name="days"/> ngày gần nhất, tính từ DB:
    /// NewUsers = tài khoản tạo mới, Recipes = công thức tạo mới, Queries = lượt gọi AI (AiModelLog),
    /// ActiveUsers = số người dùng khác nhau có đăng nhập/làm mới phiên (RefreshToken) hoặc gọi AI trong ngày.
    /// </summary>
    public async Task<List<WeeklyChartDayDto>> GetWeeklyChartDataAsync(int days = 7)
    {
        days = Math.Clamp(days, MinChartDays, MaxChartDays);
        var db = _unitOfWork.Context;
        var todayVn = DateOnly.FromDateTime(DateTime.UtcNow + VnOffset);
        var firstDay = todayVn.AddDays(-(days - 1));
        var fromUtc = firstDay.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc) - VnOffset;

        var userDates = await db.Users.Where(u => u.CreatedAt >= fromUtc).Select(u => u.CreatedAt).ToListAsync();
        var recipeDates = await db.Recipes.Where(r => r.CreatedAt >= fromUtc).Select(r => r.CreatedAt).ToListAsync();
        var aiCalls = await db.AiModelLogs.Where(l => l.CreatedAt >= fromUtc)
            .Select(l => new { l.CreatedAt, l.UserId }).ToListAsync();
        var sessions = await db.RefreshTokens.Where(t => t.CreatedAt >= fromUtc)
            .Select(t => new { t.CreatedAt, t.UserId }).ToListAsync();

        DateOnly VnDay(DateTime utc) => DateOnly.FromDateTime(utc + VnOffset);

        var activeByDay = sessions.Select(s => (Day: VnDay(s.CreatedAt), s.UserId))
            .Concat(aiCalls.Where(a => a.UserId != null).Select(a => (Day: VnDay(a.CreatedAt), UserId: a.UserId!.Value)))
            .GroupBy(x => x.Day)
            .ToDictionary(g => g.Key, g => g.Select(x => x.UserId).Distinct().Count());
        var newUsersByDay = userDates.GroupBy(VnDay).ToDictionary(g => g.Key, g => g.Count());
        var recipesByDay = recipeDates.GroupBy(VnDay).ToDictionary(g => g.Key, g => g.Count());
        var queriesByDay = aiCalls.GroupBy(a => VnDay(a.CreatedAt)).ToDictionary(g => g.Key, g => g.Count());

        var list = new List<WeeklyChartDayDto>();
        for (var d = firstDay; d <= todayVn; d = d.AddDays(1))
        {
            var newUsers = newUsersByDay.GetValueOrDefault(d);
            list.Add(new WeeklyChartDayDto
            {
                Day = days <= 7 ? WeekdayLabel(d) : d.ToString("dd/MM"),
                Date = d.ToString("yyyy-MM-dd"),
                Recipes = recipesByDay.GetValueOrDefault(d),
                Queries = queriesByDay.GetValueOrDefault(d),
                Users = newUsers,
                NewUsers = newUsers,
                ActiveUsers = activeByDay.GetValueOrDefault(d)
            });
        }

        // Height/Y: toạ độ cột (thang 0–200px) theo ActiveUsers; IsPeak = ngày hoạt động cao nhất
        var max = list.Max(x => x.ActiveUsers);
        foreach (var item in list)
        {
            item.Height = max > 0 ? (int)Math.Round(item.ActiveUsers * 200.0 / max) : 0;
            item.Y = 220 - item.Height;
            item.IsPeak = max > 0 && item.ActiveUsers == max;
        }
        return list;
    }

    private static string WeekdayLabel(DateOnly d) => d.DayOfWeek switch
    {
        DayOfWeek.Monday => "Thứ 2",
        DayOfWeek.Tuesday => "Thứ 3",
        DayOfWeek.Wednesday => "Thứ 4",
        DayOfWeek.Thursday => "Thứ 5",
        DayOfWeek.Friday => "Thứ 6",
        DayOfWeek.Saturday => "Thứ 7",
        _ => "Chủ nhật"
    };


    public async Task<List<ActivityItemDto>> GetRecentActivitiesAsync()
    {
        var logs = await _unitOfWork.Context.SystemLogs
            .Include(l => l.User)
            .OrderByDescending(l => l.CreatedAt)
            .Take(8)
            .ToListAsync();

        if (logs.Count > 0)
        {
            return logs.Select(l =>
            {
                var type = l.LogType switch
                {
                    "user_management" => "Tài khoản",
                    "role_management" => "Phân quyền",
                    "moderation" => "Kiểm duyệt",
                    "auth" => "Bảo mật",
                    _ => "Hệ thống"
                };

                var icon = l.LogType switch
                {
                    "user_management" => "person_add",
                    "role_management" => "admin_panel_settings",
                    "moderation" => "verified_user",
                    "auth" => "login",
                    _ => "bolt"
                };

                var bgClass = l.LogType switch
                {
                    "user_management" => "bg-primary-fixed",
                    "role_management" => "bg-secondary-fixed",
                    "moderation" => "bg-tertiary-fixed",
                    "auth" => "bg-surface-container-high",
                    _ => "bg-surface-container-high"
                };

                var textClass = l.LogType switch
                {
                    "user_management" => "text-on-primary-fixed-variant",
                    "role_management" => "text-on-secondary-fixed-variant",
                    "moderation" => "text-on-tertiary-fixed-variant",
                    "auth" => "text-on-surface-variant",
                    _ => "text-on-surface"
                };

                return new ActivityItemDto
                {
                    Id = $"act-{l.Id}",
                    Type = type,
                    TypeIcon = icon,
                    TypeBgClass = bgClass,
                    TypeTextClass = textClass,
                    User = l.User?.DisplayName ?? "Hệ thống VeggieAI",
                    Action = l.Action,
                    Target = l.Target ?? "Hệ thống",
                    Details = l.Details ?? l.Action,
                    Time = FormatTimeAgo(l.CreatedAt),
                    Status = "Hoàn tất",
                    StatusBgClass = "bg-secondary-container",
                    StatusTextClass = "text-on-secondary-container",
                    Avatar = $"https://ui-avatars.com/api/?name={Uri.EscapeDataString(l.User?.DisplayName ?? "Sys")}&background=006948&color=ffffff"
                };
            }).ToList();
        }

        // Chưa có SystemLog nào → trả danh sách rỗng (FE hiển thị trạng thái trống), không dựng hoạt động giả
        return new List<ActivityItemDto>();
    }

    private static string FormatTimeAgo(DateTime dt)
    {
        var span = DateTime.UtcNow - dt;
        if (span.TotalMinutes < 1) return "Vừa xong";
        if (span.TotalMinutes < 60) return $"{(int)span.TotalMinutes} phút trước";
        if (span.TotalHours < 24) return $"{(int)span.TotalHours} giờ trước";
        return $"{(int)span.TotalDays} ngày trước";
    }
}

public interface IRoleService
{
    Task<List<RoleDto>> GetRolesAsync();
    Task<List<PermissionDto>> GetAllPermissionsAsync();
    Task<List<string>> GetPermissionsByRoleAsync(string role);
    Task<RoleDto> SaveRoleAsync(string? id, SaveRoleRequest request);
    Task<bool> DeleteRoleAsync(string id);
}

public class RoleService : IRoleService
{
    private readonly IUnitOfWork _unitOfWork;

    public RoleService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    public async Task<List<RoleDto>> GetRolesAsync()
    {
        var roles = await _unitOfWork.Context.Roles
            .Include(r => r.RolePermissions)
            .OrderBy(r => r.CreatedAt)
            .ToListAsync();

        if (roles.Count == 0)
        {
            return GetFallbackRoles();
        }

        var users = await _unitOfWork.Users.GetAllAsync();
        return roles.Select(r =>
        {
            var roleKey = r.IsSystem
                ? (r.Id is RoleConstants.SuperAdminRoleId or RoleConstants.ModRoleId or RoleConstants.UserRoleId
                    ? RoleConstants.Normalize(r.Id)
                    : RoleConstants.Normalize(r.Name))
                : string.Empty;

            var userCount = roleKey switch
            {
                RoleConstants.SuperAdmin => users.Count(u => RoleConstants.Normalize(u.Role) == RoleConstants.SuperAdmin),
                RoleConstants.Mod => users.Count(u => RoleConstants.Normalize(u.Role) == RoleConstants.Mod),
                RoleConstants.User => users.Count(u => RoleConstants.Normalize(u.Role) == RoleConstants.User),
                _ => users.Count(u => string.Equals(u.Role, r.Id, StringComparison.OrdinalIgnoreCase)
                                   || string.Equals(u.Role, r.Name, StringComparison.OrdinalIgnoreCase))
            };

            return new RoleDto
            {
                Id = r.Id,
                Name = r.Name,
                Description = r.Description ?? string.Empty,
                UserCount = userCount,
                Permissions = r.RolePermissions.Select(rp => rp.PermissionId).ToList(),
                IsSystem = r.IsSystem,
                Theme = r.Theme,
                Icon = r.Icon
            };
        }).ToList();
    }

    public async Task<List<PermissionDto>> GetAllPermissionsAsync()
    {
        var perms = await _unitOfWork.Context.Permissions.OrderBy(p => p.GroupName).ToListAsync();
        if (perms.Count == 0)
        {
            return GetFallbackPermissions();
        }

        return perms.Select(p => new PermissionDto
        {
            Id = p.Id,
            Label = p.Label,
            Group = p.GroupName
        }).ToList();
    }

    public async Task<List<string>> GetPermissionsByRoleAsync(string role)
    {
        var normalized = RoleConstants.Normalize(role);
        if (normalized == RoleConstants.SuperAdmin)
        {
            var allDbPerms = await _unitOfWork.Context.Permissions
                .Select(p => p.Id)
                .ToListAsync();
            return allDbPerms.Count > 0
                ? allDbPerms
                : GetFallbackPermissions().Select(p => p.Id).ToList();
        }

        var candidateRoleIds = RoleConstants.RoleIdsFor(role);
        var dbPerms = await _unitOfWork.Context.RolePermissions
            .Where(rp => candidateRoleIds.Contains(rp.RoleId))
            .Select(rp => rp.PermissionId)
            .Distinct()
            .ToListAsync();

        if (dbPerms.Count > 0 || await _unitOfWork.Context.Roles.AnyAsync(r => candidateRoleIds.Contains(r.Id)))
        {
            return dbPerms;
        }

        var fallbackRole = GetFallbackRoles().FirstOrDefault(r =>
            RoleConstants.Normalize(r.Id) == normalized);
        return fallbackRole?.Permissions ?? new List<string>();
    }

    public async Task<RoleDto> SaveRoleAsync(string? id, SaveRoleRequest request)
    {
        Role? role = null;
        if (!string.IsNullOrEmpty(id))
        {
            role = await _unitOfWork.Context.Roles
                .Include(r => r.RolePermissions)
                .FirstOrDefaultAsync(r => r.Id == id);
        }

        if (role != null)
        {
            role.Name = request.Name;
            role.Description = request.Description;

            var requestedPermissions = request.Permissions.ToHashSet();
            var superAdminOnlyPerms = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "usr_role", "sys_log", "sys_ai"
            };
            var isModRole = RoleConstants.Normalize(role.Id) == RoleConstants.Mod;
            var requestedPermissions = request.Permissions
                .Where(p => !isModRole || !superAdminOnlyPerms.Contains(p))
                .ToHashSet();
            var existingPermissions = role.RolePermissions.Select(p => p.PermissionId).ToHashSet();
            _unitOfWork.Context.RolePermissions.RemoveRange(
                role.RolePermissions.Where(p => !requestedPermissions.Contains(p.PermissionId)));

            foreach (var permId in requestedPermissions.Except(existingPermissions))
            {
                _unitOfWork.Context.RolePermissions.Add(new RolePermission
                {
                    RoleId = role.Id,
                    PermissionId = permId
                });
            }

            var finalPermissions = requestedPermissions.ToList();
            await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
            {
                Action = "Cập nhật vai trò",
                Target = role.Name,
                Details = $"Cập nhật phân quyền cho nhóm: {role.Name} ({request.Permissions.Count} quyền)",
                Details = $"Cập nhật phân quyền cho nhóm: {role.Name} ({finalPermissions.Count} quyền)",
                LogType = "role_management",
                CreatedAt = DateTime.UtcNow
            });

            await _unitOfWork.CommitAsync();

            return new RoleDto
            {
                Id = role.Id,
                Name = role.Name,
                Description = role.Description ?? string.Empty,
                UserCount = 0,
                Permissions = request.Permissions,
                Permissions = finalPermissions,
                IsSystem = role.IsSystem,
                Theme = role.Theme,
                Icon = role.Icon
            };
        }

        // Create new role
        var newRoleId = $"role-{Guid.NewGuid():N}"[..10];
        role = new Role
        {
            Id = newRoleId,
            Name = request.Name,
            Description = request.Description,
            IsSystem = false,
            Theme = "secondary",
            Icon = "shield_person",
            CreatedAt = DateTime.UtcNow
        };

        await _unitOfWork.Context.Roles.AddAsync(role);

        foreach (var permId in request.Permissions)
        {
            _unitOfWork.Context.RolePermissions.Add(new RolePermission
            {
                RoleId = newRoleId,
                PermissionId = permId
            });
        }

        // Audit Log
        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            Action = "Tạo mới vai trò",
            Target = role.Name,
            Details = $"Tạo nhóm vai trò mới với {request.Permissions.Count} quyền",
            LogType = "role_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();

        return new RoleDto
        {
            Id = role.Id,
            Name = role.Name,
            Description = role.Description ?? string.Empty,
            UserCount = 0,
            Permissions = request.Permissions,
            IsSystem = false,
            Theme = role.Theme,
            Icon = role.Icon
        };
    }

    public async Task<bool> DeleteRoleAsync(string id)
    {
        var role = await _unitOfWork.Context.Roles
            .Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == id);
        if (role == null)
        {
            return false;
        }

        if (role.IsSystem)
        {
            throw new InvalidOperationException("Không thể xóa nhóm vai trò mặc định của hệ thống.");
        }

        if (role.RolePermissions.Count > 0)
        {
            _unitOfWork.Context.RolePermissions.RemoveRange(role.RolePermissions);
        }

        _unitOfWork.Context.Roles.Remove(role);
        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            Action = "Xóa vai trò",
            Target = role.Name,
            Details = $"Đã xóa nhóm vai trò {role.Name} ({role.Id})",
            LogType = "role_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    private static List<PermissionDto> GetFallbackPermissions() => new()
    {
        new() { Id = "usr_read", Label = "Xem danh sách user", Group = "Người dùng" },
        new() { Id = "usr_write", Label = "Chỉnh sửa / Khóa", Group = "Người dùng" },
        new() { Id = "usr_role", Label = "Thay đổi quyền", Group = "Người dùng" },
        new() { Id = "nutri_read", Label = "Xem danh mục", Group = "Nguồn Dinh dưỡng" },
        new() { Id = "nutri_write", Label = "Thêm/Sửa danh mục", Group = "Nguồn Dinh dưỡng" },
        new() { Id = "content_approve", Label = "Duyệt bài / Công thức", Group = "Nội dung" },
        new() { Id = "content_delete", Label = "Gỡ bài vi phạm", Group = "Nội dung" },
        new() { Id = "ops_manage", Label = "Vận hành Challenge / Scanner", Group = "Vận hành" },
        new() { Id = "sys_log", Label = "Xem Log hoạt động", Group = "Hệ thống" },
        new() { Id = "sys_ai", Label = "Cấu hình AI", Group = "Hệ thống" }
    };

    private static List<RoleDto> GetFallbackRoles() => new()
    {
        new() { Id = "role-1", Name = "Super Admin", Description = "Quyền quản trị cao nhất, toàn quyền truy cập.", UserCount = 1, Permissions = GetFallbackPermissions().Select(p => p.Id).ToList(), IsSystem = true, Theme = "error", Icon = "admin_panel_settings" },
        new() { Id = "role-2", Name = "Điều phối viên (Mod)", Description = "Quản lý nguồn gốc thực phẩm và vận hành nội dung.", UserCount = 1, Permissions = new List<string> { "usr_read", "usr_write", "nutri_read", "nutri_write", "content_approve", "content_delete", "ops_manage" }, IsSystem = true, Theme = "primary", Icon = "local_hospital" },
        new() { Id = "role-4", Name = "Người dùng chuẩn", Description = "Xem công thức, tra cứu AI.", UserCount = 0, Permissions = new List<string>(), IsSystem = true, Theme = "surface", Icon = "person" }
    };
}

public interface ISystemLogService
{
    Task<List<SystemLogDto>> GetLogsAsync(string? logType = null, string? search = null, int limit = 50);
    Task<PagedResult<SystemLogDto>> GetLogsPagedAsync(string? logType = null, string? search = null, int page = 1, int pageSize = 10);
    Task<SystemLogDto> CreateLogAsync(CreateSystemLogRequest request, int? userId = null);
}

public class SystemLogService : ISystemLogService
{
    private readonly IUnitOfWork _unitOfWork;

    public SystemLogService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    private IQueryable<SystemLog> BuildFilteredLogQuery(string? logType, string? search)
    {
        var query = _unitOfWork.Context.SystemLogs
            .AsNoTracking()
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(logType) && logType != "ALL")
        {
            var lt = logType.Trim().ToLower();
            query = query.Where(l => l.LogType.ToLower() == lt);
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(l => l.Action.ToLower().Contains(s)
                || (l.Target != null && l.Target.ToLower().Contains(s))
                || (l.Details != null && l.Details.ToLower().Contains(s))
                || (l.User != null && (l.User.DisplayName.ToLower().Contains(s) || l.User.Email.ToLower().Contains(s))));
        }

        return query;
    }

    private IQueryable<SystemLog> BuildLogQuery(string? logType, string? search) =>
        BuildFilteredLogQuery(logType, search)
            .Include(l => l.User)
            .OrderByDescending(l => l.CreatedAt)
            .ThenByDescending(l => l.Id);

    private static SystemLogDto MapToDto(SystemLog l) => new()
    {
        Id = l.Id,
        UserName = l.User?.DisplayName ?? "Hệ thống",
        UserEmail = l.User?.Email,
        Action = l.Action,
        Target = l.Target,
        Details = l.Details,
        LogType = l.LogType,
        CreatedAt = l.CreatedAt.AddHours(7).ToString("yyyy-MM-dd HH:mm:ss"),
        TimeAgo = FormatTimeAgo(l.CreatedAt)
    };

    public async Task<List<SystemLogDto>> GetLogsAsync(string? logType = null, string? search = null, int limit = 50)
    {
        var logs = await BuildLogQuery(logType, search).Take(Math.Clamp(limit, 1, 500)).ToListAsync();
        return logs.Select(MapToDto).ToList();
    }

    public async Task<PagedResult<SystemLogDto>> GetLogsPagedAsync(string? logType = null, string? search = null, int page = 1, int pageSize = 10)
    {
        var p = Math.Max(1, page);
        var ps = Math.Clamp(pageSize, 1, 100);
        var totalCount = await BuildFilteredLogQuery(logType, search).CountAsync();
        var logs = await BuildLogQuery(logType, search).Skip((p - 1) * ps).Take(ps).ToListAsync();

        return new PagedResult<SystemLogDto>
        {
            Items = logs.Select(MapToDto).ToList(),
            TotalCount = totalCount,
            Page = p,
            PageSize = ps,
        };
    }

    public async Task<SystemLogDto> CreateLogAsync(CreateSystemLogRequest request, int? userId = null)
    {
        var log = new SystemLog
        {
            UserId = userId,
            Action = request.Action,
            Target = request.Target,
            Details = request.Details,
            LogType = request.LogType ?? "system",
            CreatedAt = DateTime.UtcNow
        };
        await _unitOfWork.Context.SystemLogs.AddAsync(log);
        await _unitOfWork.CommitAsync();

        return new SystemLogDto
        {
            Id = log.Id,
            UserName = "Hệ thống",
            Action = log.Action,
            Target = log.Target,
            Details = log.Details,
            LogType = log.LogType,
            CreatedAt = log.CreatedAt.ToString("yyyy-MM-dd HH:mm:ss"),
            TimeAgo = "Vừa xong"
        };
    }

    private static string FormatTimeAgo(DateTime dt)
    {
        var span = DateTime.UtcNow - dt;
        if (span.TotalMinutes < 1) return "Vừa xong";
        if (span.TotalMinutes < 60) return $"{(int)span.TotalMinutes} phút trước";
        if (span.TotalHours < 24) return $"{(int)span.TotalHours} giờ trước";
        return $"{(int)span.TotalDays} ngày trước";
    }
}
