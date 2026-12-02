namespace VeggieAI.Service.Services.AI.Moderation;

public sealed class ModerationIngredientInput
{
    public string Name { get; set; } = string.Empty;
    public string? Quantity { get; set; }
}

public sealed class ModerationScoreRequest
{
    public string PostType { get; set; } = "blog";
    public string Title { get; set; } = string.Empty;
    public string? Content { get; set; }
    public string? VideoSummary { get; set; }
    public List<ModerationIngredientInput> RecipeIngredients { get; set; } = new();
}

public sealed class ModerationHighlight
{
    public string Quote { get; set; } = string.Empty;
    public string Category { get; set; } = "other";
    public string Reason { get; set; } = string.Empty;
}

public sealed class ModerationScoreResult
{
    public string RiskLevel { get; set; } = "unknown";
    public int Score { get; set; }
    public decimal Confidence { get; set; }
    public List<string> Categories { get; set; } = new();
    public string Summary { get; set; } = "AI không khả dụng. Moderator cần tự đọc toàn bộ nội dung.";
    public List<ModerationHighlight> Highlights { get; set; } = new();
    public string SuggestedAction { get; set; } = "review";
    public string? Model { get; set; }
    public string? Provider { get; set; }
    public int? LatencyMs { get; set; }

    public static ModerationScoreResult Unknown(string? reason = null) => new()
    {
        RiskLevel = "unknown", Score = 0, Confidence = 0,
        Summary = string.IsNullOrWhiteSpace(reason)
            ? "AI không khả dụng hoặc hết thời gian chờ. Moderator cần tự đọc toàn bộ nội dung."
            : $"AI không khả dụng ({reason}). Moderator cần tự đọc toàn bộ nội dung."
    };
}

public sealed class ModerationAiOptions
{
    public const string Section = "ModerationAi";
    public string BaseUrl { get; set; } = "http://localhost:8001";
    public string ApiKey { get; set; } = string.Empty;
    public int FastApiTimeoutSeconds { get; set; } = 4;
    public int FallbackTimeoutSeconds { get; set; } = 5;
    public int SafeMaxScore { get; set; } = 20;
    public int WarningMaxScore { get; set; } = 59;
}

public interface IContentModerationScorer
{
    Task<ModerationScoreResult> ScoreAsync(ModerationScoreRequest request, int? userId = null, CancellationToken ct = default);
}
