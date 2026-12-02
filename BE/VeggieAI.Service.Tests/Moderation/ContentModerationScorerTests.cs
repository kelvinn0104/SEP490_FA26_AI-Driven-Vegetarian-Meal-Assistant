using System.Net;
using System.Text;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using VeggieAI.Model.DTOs;
using VeggieAI.Service.Services.AI;
using VeggieAI.Service.Services.AI.Moderation;
using Xunit;

namespace VeggieAI.Service.Tests.Moderation;

public sealed class ContentModerationScorerTests
{
    [Theory]
    [InlineData(10, "safe", "approve")]
    [InlineData(20, "safe", "approve")]
    [InlineData(21, "warning", "review")]
    [InlineData(59, "warning", "review")]
    [InlineData(60, "danger", "reject")]
    [InlineData(100, "danger", "reject")]
    public async Task FastApiScore_IsMappedUsingConfiguredThresholds(int score, string risk, string action)
    {
        var json = $$"""{"riskLevel":"safe","score":{{score}},"confidence":0.92,"categories":[],"summary":"Kết quả thử nghiệm.","highlights":[],"suggestedAction":"approve","model":"test-model","provider":"gemini","latencyMs":30}""";
        var scorer = CreateScorer(new StubHandler(_ => new HttpResponseMessage(HttpStatusCode.OK)
        { Content = new StringContent(json, Encoding.UTF8, "application/json") }), Mock.Of<ILlmClient>());

        var result = await scorer.ScoreAsync(new ModerationScoreRequest { Title = "Bài thử nghiệm" });

        Assert.Equal(risk, result.RiskLevel);
        Assert.Equal(action, result.SuggestedAction);
    }

    [Fact]
    public async Task BothAiProvidersFail_ReturnsUnknownInsteadOfThrowing()
    {
        var llm = new Mock<ILlmClient>();
        llm.Setup(x => x.GenerateAsync(It.IsAny<LlmRequest>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Gemini unavailable"));
        var scorer = CreateScorer(new StubHandler(_ => throw new HttpRequestException("FastAPI unavailable")), llm.Object);

        var result = await scorer.ScoreAsync(new ModerationScoreRequest { Title = "Bài cần kiểm duyệt" });

        Assert.Equal("unknown", result.RiskLevel);
        Assert.Equal("review", result.SuggestedAction);
        Assert.Equal(0, result.Confidence);
    }

    private static ContentModerationScorer CreateScorer(HttpMessageHandler handler, ILlmClient llm)
    {
        var options = Options.Create(new ModerationAiOptions
        {
            BaseUrl = "http://moderation.test", ApiKey = "test-key",
            FastApiTimeoutSeconds = 2, FallbackTimeoutSeconds = 2,
            SafeMaxScore = 20, WarningMaxScore = 59
        });
        return new ContentModerationScorer(new HttpClient(handler), options, llm,
            NullLogger<ContentModerationScorer>.Instance, Mock.Of<Microsoft.Extensions.DependencyInjection.IServiceScopeFactory>());
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> response) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(response(request));
    }
}
