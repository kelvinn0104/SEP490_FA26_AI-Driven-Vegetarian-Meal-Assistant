using VeggieAI.API;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VeggieAI.Model.DTOs;
using VeggieAI.Service.Services.AI;

namespace VeggieAI.API.Controllers.AI;

[ApiController]
public abstract class AiApiControllerBase : ControllerBase
{
    protected int UserId =>
        int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)
            ? id
            : throw AppException.Unauthorized("Bạn cần đăng nhập.");
}

/// <summary>🤖 Nhận diện nguyên liệu / món ăn từ ảnh → gợi ý công thức và thực đơn.</summary>
[Route("api/scans")]
[Authorize]
public class ScansController : AiApiControllerBase
{
    private readonly IIngredientScanService _svc;

    public ScansController(IIngredientScanService svc)
    {
        _svc = svc;
    }

    public class ScanUploadForm
    {
        /// <summary>Ảnh JPEG/PNG/WEBP/HEIC ≤ 8 MB</summary>
        public IFormFile Image { get; set; } = null!;
    }

    [HttpPost]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(10 * 1024 * 1024)]
    public async Task<ActionResult<ApiResponse<ScanResultDto>>> Scan([FromForm] ScanUploadForm form, CancellationToken ct)
    {
        if (form.Image is null || form.Image.Length == 0) throw new AppException("Vui lòng chọn ảnh.");
        if (form.Image.Length > 8 * 1024 * 1024) throw new AppException("Ảnh tối đa 8 MB.");
        await using var stream = form.Image.OpenReadStream();
        var result = await _svc.ScanAsync(UserId, stream, form.Image.FileName, form.Image.ContentType, ct);
        return Ok(ApiResponse<ScanResultDto>.Ok(result, "Nhận diện thành công"));
    }

    /// <summary>Người dùng sửa/xác nhận danh sách nguyên liệu (khi AI nhận sai hoặc không nhận được).</summary>
    [HttpPost("{id:int}/confirm")]
    public async Task<ActionResult<ApiResponse<ScanResultDto>>> Confirm(int id, [FromBody] ConfirmScanRequest req, CancellationToken ct)
    {
        var result = await _svc.ConfirmAsync(UserId, id, req.IngredientIds, ct);
        return Ok(ApiResponse<ScanResultDto>.Ok(result, "Cập nhật nguyên liệu thành công"));
    }

    [HttpGet("{id:int}")]
    public async Task<ActionResult<ApiResponse<ScanResultDto>>> Get(int id, CancellationToken ct)
    {
        var result = await _svc.GetAsync(UserId, id, ct);
        return Ok(ApiResponse<ScanResultDto>.Ok(result));
    }

    /// <summary>Lịch sử quét: ?page=1&amp;pageSize=20.</summary>
    [HttpGet]
    public async Task<ActionResult<ApiResponse<PagedResult<ScanSummaryDto>>>> History([FromQuery] int? page, [FromQuery] int? pageSize, CancellationToken ct)
    {
        var result = await _svc.GetHistoryAsync(UserId, this.Paging(page, pageSize), ct);
        return Ok(ApiResponse<PagedResult<ScanSummaryDto>>.Ok(result));
    }

    /// <summary>Xóa lượt quét của tôi và file ảnh đã lưu.</summary>
    [HttpDelete("{id:int}")]
    public async Task<ActionResult<ApiResponse<bool>>> Delete(int id, CancellationToken ct)
    {
        await _svc.DeleteAsync(UserId, id, ct);
        return Ok(ApiResponse<bool>.Ok(true, "Đã xóa lượt quét"));
    }

    /// <summary>
    /// GET /api/recipes/suggest?ingredientIds=1&amp;ingredientIds=2&amp;take=10 — gợi ý món theo nguyên liệu có sẵn.
    /// Đăng nhập → loại món chứa dị ứng của user. Route literal "suggest" được ưu tiên hơn GET /api/recipes/{id}.
    /// </summary>
    [HttpGet("~/api/recipes/suggest")]
    [AllowAnonymous]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<RecipeSuggestionDto>>>> SuggestRecipes(
        [FromQuery] List<int> ingredientIds, [FromQuery] int take = 10, CancellationToken ct = default)
    {
        int? userId = int.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
        var result = await _svc.SuggestRecipesAsync(userId, ingredientIds ?? new List<int>(), take, ct);
        return Ok(ApiResponse<IReadOnlyList<RecipeSuggestionDto>>.Ok(result));
    }
}

/// <summary>🤖 Chatbot dinh dưỡng thông minh.</summary>
[Route("api/chat/sessions")]
[Authorize]
public class ChatController : AiApiControllerBase
{
    // Giữ nguyên tiếng Việt trong luồng SSE (dễ đọc trên DevTools); dữ liệu chỉ được JSON.parse, không chèn vào HTML.
    private static readonly JsonSerializerOptions SseJson = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };
    private readonly IChatService _svc;
    private readonly ILogger<ChatController> _logger;

    public ChatController(IChatService svc, ILogger<ChatController> logger)
    {
        _svc = svc;
        _logger = logger;
    }

    [HttpPost]
    public async Task<ActionResult<ApiResponse<ChatSessionDto>>> Create([FromBody] CreateChatSessionRequest req, CancellationToken ct)
    {
        var result = await _svc.CreateSessionAsync(UserId, req, ct);
        return Ok(ApiResponse<ChatSessionDto>.Ok(result, "Tạo phiên chat thành công"));
    }

    [HttpGet]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ChatSessionDto>>>> List(CancellationToken ct)
    {
        var result = await _svc.GetSessionsAsync(UserId, ct);
        return Ok(ApiResponse<IReadOnlyList<ChatSessionDto>>.Ok(result));
    }

    [HttpGet("{id:int}/messages")]
    public async Task<ActionResult<ApiResponse<IReadOnlyList<ChatMessageDto>>>> Messages(int id, CancellationToken ct)
    {
        var result = await _svc.GetMessagesAsync(UserId, id, ct);
        return Ok(ApiResponse<IReadOnlyList<ChatMessageDto>>.Ok(result));
    }

    [HttpPost("{id:int}/messages")]
    public async Task<ActionResult<ApiResponse<ChatReplyDto>>> Send(int id, [FromBody] SendChatMessageRequest req, CancellationToken ct)
    {
        var result = await _svc.SendAsync(UserId, id, req.Content, ct);
        return Ok(ApiResponse<ChatReplyDto>.Ok(result));
    }

    /// <summary>
    /// Giống POST {id}/messages nhưng trả Server-Sent Events để FE hiện từng bước AI đang làm:
    /// <c>event: step</c> (ChatProgressDto) nhiều lần → <c>event: done</c> (ChatReplyDto) hoặc <c>event: error</c>
    /// ({ message, status, code }). Lỗi xảy ra trước bước đầu tiên (401, 404 phiên chat, 400) vẫn trả JSON như thường.
    /// </summary>
    [HttpPost("{id:int}/messages/stream")]
    [Produces("text/event-stream")]
    public async Task SendStream(int id, [FromBody] SendChatMessageRequest req, CancellationToken ct)
    {
        var userId = UserId;
        try
        {
            var result = await _svc.SendAsync(userId, id, req.Content, ct, step => WriteEventAsync("step", step, ct));
            await WriteEventAsync("done", result, ct);
        }
        catch (Exception ex) when (Response.HasStarted && !ct.IsCancellationRequested)
        {
            // Header SSE đã gửi → không thể đổi status code; báo lỗi bằng sự kiện "error".
            var app = ex as AppException;
            if (app is null) _logger.LogError(ex, "Chat stream lỗi (session {SessionId})", id);
            await WriteEventAsync("error", new
            {
                message = app?.Message ?? "Trợ lý đang gặp sự cố. Bạn có thể thử lại sau.",
                status = app?.StatusCode ?? 500,
                code = app?.ErrorCode,
            }, CancellationToken.None);
        }
    }

    private async Task WriteEventAsync(string name, object data, CancellationToken ct)
    {
        if (!Response.HasStarted)
        {
            Response.StatusCode = StatusCodes.Status200OK;
            Response.ContentType = "text/event-stream; charset=utf-8";
            Response.Headers.CacheControl = "no-cache, no-transform";
            Response.Headers["X-Accel-Buffering"] = "no"; // tắt buffer của reverse proxy (Render/Nginx)
            HttpContext.Features.Get<IHttpResponseBodyFeature>()?.DisableBuffering();
        }
        await Response.WriteAsync($"event: {name}\ndata: {JsonSerializer.Serialize(data, SseJson)}\n\n", ct);
        await Response.Body.FlushAsync(ct);
    }

    [HttpDelete("{id:int}")]
    public async Task<ActionResult<ApiResponse<string>>> Delete(int id, CancellationToken ct)
    {
        await _svc.DeleteSessionAsync(UserId, id, ct);
        return Ok(ApiResponse<string>.Ok("Deleted", "Đã xóa phiên chat"));
    }
}

/// <summary>🤖 AI lập thực đơn và đổi món thông minh.</summary>
[Route("api/meal-plans/ai")]
[Authorize]
public class AiMealPlanController : AiApiControllerBase
{
    private readonly IAiMealPlanner _planner;

    public AiMealPlanController(IAiMealPlanner planner)
    {
        _planner = planner;
    }

    [HttpPost("generate")]
    [HttpPost("~/api/meal-plans/generate")] // alias theo tài liệu FE guide
    public async Task<ActionResult<ApiResponse<GeneratedMealPlanDto>>> Generate([FromBody] GenerateMealPlanRequest req, CancellationToken ct)
    {
        var result = await _planner.GenerateAsync(UserId, req, ct);
        return Ok(ApiResponse<GeneratedMealPlanDto>.Ok(result, "Tạo thực đơn AI thành công"));
    }

    [HttpPost("{planId:int}/items/{itemId:int}/swap")]
    [HttpPost("~/api/meal-plans/{planId:int}/items/{itemId:int}/swap")] // alias theo tài liệu FE guide
    public async Task<ActionResult<ApiResponse<GeneratedMealPlanDto>>> Swap(int planId, int itemId, [FromBody] SwapMealRequest req, CancellationToken ct)
    {
        var result = await _planner.SwapItemAsync(UserId, planId, itemId, req, ct);
        return Ok(ApiResponse<GeneratedMealPlanDto>.Ok(result, "Đổi món thành công"));
    }
}
