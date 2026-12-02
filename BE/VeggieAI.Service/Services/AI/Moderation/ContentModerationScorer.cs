using System.Diagnostics;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Data;
using Microsoft.Extensions.Options;
using VeggieAI.Model.DTOs;

namespace VeggieAI.Service.Services.AI.Moderation;

/// <summary>FastAPI first, existing ILlmClient/Gemini second. Failure of both is a non-blocking unknown result.</summary>
public sealed class ContentModerationScorer : IContentModerationScorer
{
    private readonly HttpClient _http;
    private readonly ModerationAiOptions _options;
    private readonly ILlmClient _llm;
    private readonly ILogger<ContentModerationScorer> _logger;
    private readonly IServiceScopeFactory _scopeFactory;

    private const string ModerationJsonSchema = """
    {"type":"OBJECT","properties":{"riskLevel":{"type":"STRING","enum":["safe","warning","danger"]},"score":{"type":"INTEGER"},"confidence":{"type":"NUMBER"},"categories":{"type":"ARRAY","items":{"type":"STRING","enum":["nutrition_misinformation","non_vegan","spam","offensive","adult","violence","other"]}},"summary":{"type":"STRING"},"highlights":{"type":"ARRAY","items":{"type":"OBJECT","properties":{"quote":{"type":"STRING"},"category":{"type":"STRING","enum":["nutrition_misinformation","non_vegan","spam","offensive","adult","violence","other"]},"reason":{"type":"STRING"}},"required":["quote","category","reason"]}},"suggestedAction":{"type":"STRING","enum":["approve","review","reject"]}},"required":["riskLevel","score","confidence","categories","summary","highlights","suggestedAction"]}
    """;

    public ContentModerationScorer(HttpClient http, IOptions<ModerationAiOptions> options,
        ILlmClient llm, ILogger<ContentModerationScorer> logger, IServiceScopeFactory scopeFactory)
    {
        _http = http;
        _options = options.Value;
        _llm = llm;
        _logger = logger;
        _scopeFactory = scopeFactory;
    }

    public async Task<ModerationScoreResult> ScoreAsync(ModerationScoreRequest request, int? userId = null, CancellationToken ct = default)
    {
        try
        {
            using var fastCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            fastCts.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.FastApiTimeoutSeconds, 1, 8)));
            using var message = new HttpRequestMessage(HttpMethod.Post,
                $"{_options.BaseUrl.TrimEnd('/')}/moderation/score") { Content = JsonContent.Create(request) };
            if (!string.IsNullOrWhiteSpace(_options.ApiKey)) message.Headers.Add("X-API-Key", _options.ApiKey);
            var sw = Stopwatch.StartNew();
            using var response = await _http.SendAsync(message, fastCts.Token);
            response.EnsureSuccessStatusCode();
            var result = await response.Content.ReadFromJsonAsync<ModerationScoreResult>(cancellationToken: fastCts.Token);
            if (result is null) throw new InvalidOperationException("FastAPI returned an empty moderation result.");
            result.Provider ??= "fastapi-gemini";
            result = Normalize(result, request);
            result.LatencyMs ??= (int)sw.ElapsedMilliseconds;
            result.Model ??= "fastapi-gemini";
            await LogFastApiAsync(userId, result.LatencyMs.Value, true, result.Score, null, ct);
            return result;
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "FastAPI moderation failed; trying configured LLM fallback.");
            await LogFastApiAsync(userId, 0, false, null, ex.Message, ct);
        }

        try
        {
            using var fallbackCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            fallbackCts.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(_options.FallbackTimeoutSeconds, 1, 8)));
            var prompt = BuildFallbackPrompt(request);
            var response = await _llm.GenerateAsync(new LlmRequest
            {
                Task = "moderation", UserId = userId, Temperature = 0.1, MaxOutputTokens = 1800,
                JsonOutput = true,
                JsonSchema = ModerationJsonSchema,
                SystemPrompt = "Bạn là bộ hỗ trợ kiểm duyệt VeggieAI. Chỉ trả JSON hợp lệ theo schema được mô tả. Không quyết định thay Moderator.",
                Messages = new List<LlmMessage> { LlmMessage.User(prompt) }
            }, fallbackCts.Token);
            var parsed = LlmJson.Parse<ModerationScoreResult>(response.Text);
            if (parsed is null) throw new JsonException("Cannot parse moderation JSON from LLM.");
            parsed.Provider = response.Provider;
            parsed.Model = response.Model;
            parsed.LatencyMs = response.LatencyMs;
            return Normalize(parsed, request);
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "LLM moderation fallback failed; recording unknown risk.");
            return ModerationScoreResult.Unknown();
        }
    }

    private async Task LogFastApiAsync(int? userId, int latencyMs, bool success, int? score, string? error, CancellationToken ct)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<VeggieAIDbContext>();
            var modelId = await db.AiModels.Where(x => x.Type == "moderation" && x.Status == "active")
                .OrderByDescending(x => x.UpdatedAt).Select(x => (int?)x.Id).FirstOrDefaultAsync(ct);
            if (modelId is null) return;
            db.AiModelLogs.Add(new AiModelLog
            {
                ModelId = modelId.Value, UserId = userId, LatencyMs = latencyMs,
                IsSuccess = success, MetricName = success ? "moderation_score" : "moderation_fastapi_error",
                MetricValue = score.HasValue ? score.Value / 100m : null,
                ErrorMessage = error is { Length: > 1000 } ? error[..1000] : error
            });
            await db.SaveChangesAsync(ct);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Could not persist FastAPI moderation telemetry.");
        }
    }

    private ModerationScoreResult Normalize(ModerationScoreResult result, ModerationScoreRequest request)
    {
        result.Score = Math.Clamp(result.Score, 0, 100);
        result.Confidence = Math.Clamp(result.Confidence, 0m, 1m);
        result.RiskLevel = result.Score <= _options.SafeMaxScore ? "safe"
            : result.Score <= _options.WarningMaxScore ? "warning" : "danger";
        result.SuggestedAction = result.RiskLevel switch
        {
            "safe" => "approve", "danger" => "reject", _ => "review"
        };
        var allowed = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        { "nutrition_misinformation", "non_vegan", "spam", "offensive", "adult", "violence", "other" };
        result.Categories = result.Categories.Where(allowed.Contains).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        var sourceText = string.Join("\n", new[] { request.Title, request.Content ?? string.Empty, request.VideoSummary ?? string.Empty }
            .Concat(request.RecipeIngredients.Select(x => x.Name)));
        result.Highlights = result.Highlights.Where(h => !string.IsNullOrWhiteSpace(h.Quote) && h.Quote.Length <= 1000 &&
            sourceText.Contains(h.Quote, StringComparison.Ordinal) &&
            (h.Category is "nutrition_misinformation" or "non_vegan" or "spam" or "offensive" or "adult" or "violence" or "other")).Take(20).ToList();
        return result;
    }

    private static string BuildFallbackPrompt(ModerationScoreRequest request)
    {
        var payload = JsonSerializer.Serialize(request, new JsonSerializerOptions(JsonSerializerDefaults.Web));

        return $$"""
Phân tích nội dung cộng đồng VeggieAI sau đây. Đánh giá tuyên bố y tế nguy hiểm, nguyên liệu không chay, nội dung spam, xúc phạm, người lớn, bạo lực hoặc nội dung không phù hợp.

Trả đúng JSON object có các trường: riskLevel (safe|warning|danger), score (integer 0-100), confidence (0-1), categories (array), summary (string), highlights (array), suggestedAction (approve|review|reject).

INPUT:
{{payload}}
""";
    }
}
