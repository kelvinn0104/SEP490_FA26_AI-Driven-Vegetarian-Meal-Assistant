using VeggieAI.API;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VeggieAI.Model.Constants;
using VeggieAI.Model.DTOs;
using VeggieAI.Service.Services;

namespace VeggieAI.API.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = ModerationPermission.QueuePolicy)]
public class ModerationController : ControllerBase
{
    private readonly IModerationService _moderationService;

    public ModerationController(IModerationService moderationService)
    {
        _moderationService = moderationService;
    }

    [HttpGet("pending")]
    public async Task<ActionResult<ApiResponse<List<ModerationItemDto>>>> GetPending([FromQuery] string? type)
    {
        var result = await _moderationService.GetPendingItemsAsync(type);
        return Ok(ApiResponse<List<ModerationItemDto>>.Ok(result));
    }

    [HttpGet("history")]
    public async Task<ActionResult<ApiResponse<List<ModerationItemDto>>>> GetHistory([FromQuery] int limit = 30)
    {
        var result = await _moderationService.GetModerationHistoryAsync(Math.Clamp(limit, 1, 100));
        return Ok(ApiResponse<List<ModerationItemDto>>.Ok(result));
    }

    [HttpGet("count")]
    public async Task<ActionResult<ApiResponse<int>>> GetPendingCount()
    {
        var count = await _moderationService.GetPendingCountAsync();
        return Ok(ApiResponse<int>.Ok(count));
    }

    [HttpPost("{id}/approve")]
    [Authorize(Policy = ModerationPermission.ApprovalPolicy)]
    public async Task<ActionResult<ApiResponse<bool>>> Approve(string id, [FromBody] ModerationActionRequest? request)
    {
        var reviewerId = GetCurrentUserId();
        var actionRequest = request ?? new ModerationActionRequest { Decision = "approved" };
        actionRequest.Decision = "approved";

        var ok = await _moderationService.ModerateAsync(id, actionRequest, reviewerId);
        if (!ok) return NotFound(ApiResponse<bool>.Fail("Không tìm thấy nội dung cần duyệt"));
        return Ok(ApiResponse<bool>.Ok(true, "Đã phê duyệt và xuất bản nội dung thành công!"));
    }

    [HttpPost("{id}/reject")]
    public async Task<ActionResult<ApiResponse<bool>>> Reject(string id, [FromBody] ModerationActionRequest? request)
    {
        var reviewerId = GetCurrentUserId();
        var actionRequest = request ?? new ModerationActionRequest { Decision = "rejected" };
        actionRequest.Decision = "rejected";

        var ok = await _moderationService.ModerateAsync(id, actionRequest, reviewerId);
        if (!ok) return NotFound(ApiResponse<bool>.Fail("Không tìm thấy nội dung"));
        return Ok(ApiResponse<bool>.Ok(true, "Đã từ chối xuất bản nội dung vi phạm!"));
    }

    [HttpPost("{id}/revision")]
    [Authorize(Policy = ModerationPermission.ApprovalPolicy)]
    public async Task<ActionResult<ApiResponse<bool>>> RequestRevision(string id, [FromBody] ModerationActionRequest? request)
    {
        var reviewerId = GetCurrentUserId();
        var actionRequest = request ?? new ModerationActionRequest { Decision = "revision" };
        actionRequest.Decision = "revision";

        var ok = await _moderationService.ModerateAsync(id, actionRequest, reviewerId);
        if (!ok) return NotFound(ApiResponse<bool>.Fail("Không tìm thấy nội dung"));
        return Ok(ApiResponse<bool>.Ok(true, "Đã gửi yêu cầu chỉnh sửa cho tác giả!"));
    }

    /// <summary>Báo cáo vi phạm từ người dùng. status: open (mặc định) | resolved | dismissed | all.</summary>
    [HttpGet("reports")]
    public async Task<ActionResult<ApiResponse<PagedResult<StaffReportDto>>>> GetReports(
        [FromQuery] string? status, [FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct)
    {
        var result = await _moderationService.GetReportsAsync(status, this.Paging(page, pageSize), ct);
        return Ok(ApiResponse<PagedResult<StaffReportDto>>.Ok(result));
    }

    /// <summary>Xử lý báo cáo: { status: resolved|dismissed, removeContent?, note? }. Người báo cáo nhận thông báo kết quả.</summary>
    [HttpPost("reports/{reportId:int}/handle")]
    public async Task<ActionResult<ApiResponse<StaffReportDto>>> HandleReport(int reportId, [FromBody] HandleReportRequest request, CancellationToken ct)
    {
        var result = await _moderationService.HandleReportAsync(reportId, request, GetCurrentUserId(), ct);
        return Ok(ApiResponse<StaffReportDto>.Ok(result, "Đã xử lý báo cáo"));
    }

    private int GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(idStr, out var id) ? id : 0;
    }
}

[ApiController]
[Route("api/[controller]")]
// Không đặt [Authorize(Roles = Staff)] ở cấp class: attribute cấp class cộng dồn (AND) với cấp action,
// khiến /health và /recipe/parse-macros bị chặn với khách và user thường → FE coi như BE mất kết nối.
public class AiController : ControllerBase
{
    private readonly IAiService _aiService;

    public AiController(IAiService aiService)
    {
        _aiService = aiService;
    }

    /// <summary>Health check công khai — FE gọi khi khởi động để biết BE còn sống (không cần đăng nhập).</summary>
    /// <summary>
    /// Kiểm tra sống: trạng thái API, loại DB, AI đã cấu hình chưa, nơi lưu file và thời gian chạy thật của tiến trình.
    /// (Bỏ các số liệu cố định uptime 99.98% / GPU 58°C trước đây — không phản ánh hệ thống thật.)
    /// </summary>
    [HttpGet("health")]
    [HttpGet("~/api/health")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<object>>> GetHealth(
        [FromServices] VeggieAI.Repository.Data.VeggieAIDbContext db,
        [FromServices] VeggieAI.Service.Services.AI.ILlmClient llm,
        [FromServices] VeggieAI.Service.Services.AI.IFileStorage storage,
        CancellationToken ct)
    {
        // Cho biết BE đang chạy Postgres thật hay InMemory dự phòng (InMemory = dữ liệu mất sau mỗi lần restart)
        var provider = db.Database.ProviderName ?? "unknown";
        var database = provider.Contains("InMemory", StringComparison.OrdinalIgnoreCase) ? "inmemory" : "postgresql";
        bool dbOk;
        try { dbOk = await db.Database.CanConnectAsync(ct); }
        catch { dbOk = false; }

        var started = System.Diagnostics.Process.GetCurrentProcess().StartTime.ToUniversalTime();
        var canConfigureModels = User.Identity?.IsAuthenticated == true
            && AppRoles.IsAdmin(User.FindFirstValue(ClaimTypes.Role));
        return Ok(ApiResponse<object>.Ok(new
        {
            status = dbOk ? "healthy" : "degraded",
            database,
            databaseReachable = dbOk,
            aiConfigured = llm.IsConfigured,
            durableFileStorage = storage.IsDurable,
            canConfigureModels,
            startedAt = started,
            uptimeSeconds = (long)(DateTime.UtcNow - started).TotalSeconds,
        }, dbOk ? "API đang hoạt động" : "API chạy nhưng không kết nối được cơ sở dữ liệu"));
    }

    [HttpGet("models")]
    [Authorize(Roles = AppRoles.Staff)]
    public async Task<ActionResult<ApiResponse<List<AiModelDto>>>> GetModels()
    {
        var result = await _aiService.GetModelsAsync();
        return Ok(ApiResponse<List<AiModelDto>>.Ok(result));
    }

    [HttpPut("models/{id}/status")]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<AiModelDto>>> UpdateModelStatus(int id, [FromBody] UpdateAiModelStatusRequest request)
    {
        var model = await _aiService.UpdateModelStatusAsync(id, request.Status);
        if (model == null) return NotFound(ApiResponse<AiModelDto>.Fail("Không tìm thấy mô hình"));
        return Ok(ApiResponse<AiModelDto>.Ok(model, "Cập nhật trạng thái mô hình thành công"));
    }

    [HttpGet("telemetry")]
    [Authorize(Roles = AppRoles.Staff)]
    public async Task<ActionResult<ApiResponse<List<AiTelemetryLogDto>>>> GetTelemetry([FromQuery] int limit = 20)
    {
        var result = await _aiService.GetTelemetryLogsAsync(limit);
        return Ok(ApiResponse<List<AiTelemetryLogDto>>.Ok(result));
    }

    [HttpGet("summary")]
    [Authorize(Roles = AppRoles.Staff)]
    public async Task<ActionResult<ApiResponse<AiMonitoringSummaryDto>>> GetMonitoringSummary()
    {
        var result = await _aiService.GetMonitoringSummaryAsync();
        return Ok(ApiResponse<AiMonitoringSummaryDto>.Ok(result));
    }

    /// <summary>Mọi người dùng đã đăng nhập đều dùng được (trang Tạo bài viết của user gọi endpoint này).</summary>
    [HttpPost("recipe/parse-macros")]
    [Authorize]
    public async Task<ActionResult<ApiResponse<NutritionAnalysisResponse>>> ParseMacros([FromBody] NutritionAnalysisRequest request)
    {
        int? userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var uid) ? uid : null;
        var result = await _aiService.ParseNutritionAsync(request.RecipeText, userId);
        return Ok(ApiResponse<NutritionAnalysisResponse>.Ok(result, "Phân tích dinh dưỡng AI hoàn tất"));
    }
}

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = AppRoles.Staff)]
public class DashboardController : ControllerBase
{
    private readonly IDashboardService _dashboardService;

    public DashboardController(IDashboardService dashboardService)
    {
        _dashboardService = dashboardService;
    }

    [HttpGet("stats")]
    public async Task<ActionResult<ApiResponse<DashboardOverviewDto>>> GetStats()
    {
        var result = await _dashboardService.GetOverviewStatsAsync();
        return Ok(ApiResponse<DashboardOverviewDto>.Ok(result));
    }

    [HttpGet("diet-distribution")]
    public async Task<ActionResult<ApiResponse<List<DietDistributionItemDto>>>> GetDietDistribution()
    {
        var result = await _dashboardService.GetDietDistributionAsync();
        return Ok(ApiResponse<List<DietDistributionItemDto>>.Ok(result));
    }

    /// <summary>Số liệu theo ngày cho biểu đồ; days: 1–90 (mặc định 7).</summary>
    [HttpGet("charts")]
    public async Task<ActionResult<ApiResponse<List<WeeklyChartDayDto>>>> GetCharts([FromQuery] int days = 7)
    {
        var result = await _dashboardService.GetWeeklyChartDataAsync(days);
        return Ok(ApiResponse<List<WeeklyChartDayDto>>.Ok(result));
    }

    [HttpGet("activities")]
    public async Task<ActionResult<ApiResponse<List<ActivityItemDto>>>> GetActivities()
    {
        var result = await _dashboardService.GetRecentActivitiesAsync();
        return Ok(ApiResponse<List<ActivityItemDto>>.Ok(result));
    }
}

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class RolesController : ControllerBase
{
    private readonly IRoleService _roleService;

    public RolesController(IRoleService roleService)
    {
        _roleService = roleService;
    }

    [HttpGet("my-permissions")]
    [Authorize(Policy = RoleConstants.AuthenticatedUserPolicy)]
    public async Task<ActionResult<ApiResponse<object>>> GetMyPermissions()
    {
        var rawRole = User.FindFirstValue(ClaimTypes.Role) ?? RoleConstants.User;
        var role = RoleConstants.Normalize(rawRole);
        var permissions = await _roleService.GetPermissionsByRoleAsync(role);
        return Ok(ApiResponse<object>.Ok(new { role, permissions }));
    }

    [HttpGet]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<List<RoleDto>>>> GetRoles()
    {
        var result = await _roleService.GetRolesAsync();
        return Ok(ApiResponse<List<RoleDto>>.Ok(result));
    }

    [HttpGet("permissions")]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<List<PermissionDto>>>> GetPermissions()
    {
        var result = await _roleService.GetAllPermissionsAsync();
        return Ok(ApiResponse<List<PermissionDto>>.Ok(result));
    }

    [HttpPost]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<RoleDto>>> CreateRole([FromBody] SaveRoleRequest request)
    {
        var result = await _roleService.SaveRoleAsync(null, request);
        return Ok(ApiResponse<RoleDto>.Ok(result, "Tạo vai trò thành công"));
    }

    [HttpPut("{id}")]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<RoleDto>>> UpdateRole(string id, [FromBody] SaveRoleRequest request)
    {
        var result = await _roleService.SaveRoleAsync(id, request);
        return Ok(ApiResponse<RoleDto>.Ok(result, "Cập nhật vai trò thành công"));
    }

    [HttpDelete("{id}")]
    [Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
    public async Task<ActionResult<ApiResponse<object>>> DeleteRole(string id)
    {
        try
        {
            var deleted = await _roleService.DeleteRoleAsync(id);
            if (!deleted)
                return NotFound(ApiResponse<object>.Fail("Không tìm thấy vai trò cần xóa"));

            return Ok(ApiResponse<object>.Ok(new { id }, "Xóa vai trò thành công"));
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(ApiResponse<object>.Fail(ex.Message));
        }
    }
}
