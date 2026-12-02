using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Data;

namespace VeggieAI.Service.Services.AI;

/// <summary>Nutrition chatbot with the user's profile and optional meal plan as context.</summary>
public interface IChatService
{
    Task<ChatSessionDto> CreateSessionAsync(int userId, CreateChatSessionRequest req, CancellationToken ct = default);
    Task<IReadOnlyList<ChatSessionDto>> GetSessionsAsync(int userId, CancellationToken ct = default);
    Task<IReadOnlyList<ChatMessageDto>> GetMessagesAsync(int userId, int sessionId, CancellationToken ct = default);
    /// <param name="onProgress">Tùy chọn: nhận từng bước xử lý (dùng cho endpoint SSE hiển thị tiến độ).</param>
    Task<ChatReplyDto> SendAsync(int userId, int sessionId, string content, CancellationToken ct = default,
        Func<ChatProgressDto, Task>? onProgress = null);
    Task DeleteSessionAsync(int userId, int sessionId, CancellationToken ct = default);
}

public class ChatService : IChatService
{
    private const int HistoryMessages = 12;

    public const string Disclaimer =
        "⚠️ Lưu ý: thông tin trên chỉ mang tính tham khảo về dinh dưỡng, không thay thế chẩn đoán hay điều trị của bác sĩ. " +
        "Nếu bạn có bệnh lý, đang mang thai/cho con bú hoặc đang dùng thuốc, hãy hỏi bác sĩ hoặc chuyên gia dinh dưỡng.";

    private static readonly string[] MedicalKeywords =
    {
        "bệnh", "benh", "thuốc", "thuoc", "tiểu đường", "tieu duong", "huyết áp", "huyet ap", "mỡ máu", "mo mau", "gout",
        "mang thai", "bà bầu", "ba bau", "cho con bú", "ung thư", "ung thu", "thiếu máu", "thieu mau", "dạ dày", "da day",
        "đau", "dau bung", "triệu chứng", "trieu chung", "chẩn đoán", "chan doan", "điều trị", "dieu tri", "dị ứng", "di ung",
        "suy thận", "suy than", "tim mạch", "tim mach", "cholesterol", "đường huyết", "duong huyet", "diabetes", "medication",
    };

    private static bool IsMedicalTopic(string text) =>
        MedicalKeywords.Any(k => text.Contains(k, StringComparison.OrdinalIgnoreCase));
    private readonly VeggieAIDbContext _db;
    private readonly ILlmClient _llm;
    private readonly INutritionService _nutrition;
    private readonly IYouTubeRecipeService _videos;

    public ChatService(VeggieAIDbContext db, ILlmClient llm, INutritionService nutrition, IYouTubeRecipeService videos)
    {
        _db = db;
        _llm = llm;
        _nutrition = nutrition;
        _videos = videos;
    }

    /// <summary>Báo một bước xử lý; label để trống = nhãn mặc định của bước.</summary>
    private delegate Task Reporter(string step, string status, string? detail, string? label = null);

    public async Task<ChatSessionDto> CreateSessionAsync(int userId, CreateChatSessionRequest req, CancellationToken ct = default)
    {
        if (req.PlanId is not null && !await _db.MealPlans.AnyAsync(p => p.Id == req.PlanId && p.UserId == userId, ct))
            throw AppException.NotFound("Thực đơn");

        var s = new ChatSession { UserId = userId, PlanId = req.PlanId };
        _db.ChatSessions.Add(s);
        await _db.SaveChangesAsync(ct);
        return new ChatSessionDto(s.Id, s.PlanId, s.CreatedAt, null, 0);
    }

    public async Task<IReadOnlyList<ChatSessionDto>> GetSessionsAsync(int userId, CancellationToken ct = default)
    {
        return await _db.ChatSessions.AsNoTracking()
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.CreatedAt)
            .Select(s => new ChatSessionDto(
                s.Id,
                s.PlanId,
                s.CreatedAt,
                s.Messages.OrderByDescending(m => m.CreatedAt)
                    .Select(m => m.Content.Length > 120 ? m.Content.Substring(0, 120) : m.Content)
                    .FirstOrDefault(),
                s.Messages.Count))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<ChatMessageDto>> GetMessagesAsync(int userId, int sessionId, CancellationToken ct = default)
    {
        await EnsureOwnedAsync(userId, sessionId, ct);
        var messages = await _db.ChatMessages.AsNoTracking()
            .Where(m => m.SessionId == sessionId)
            .OrderBy(m => m.CreatedAt)
            .ThenBy(m => m.Id)
            .Select(m => new { m.Id, m.Sender, m.Content, m.CreatedAt, m.CitationsJson })
            .ToListAsync(ct);
        var rows = messages.Select(m => (m, Citations: m.CitationsJson is null ? null : JsonSerializer.Deserialize<List<ChatCitationDto>>(m.CitationsJson))).ToList();
        // Tin nhắn tóm tắt video: gắn lại công thức (thẻ bảng nguyên liệu + các bước) từ bảng VideoRecipe.
        var videoIds = rows.SelectMany(r => r.Citations ?? []).Where(c => c.Type == "video").Select(c => c.Id).Distinct().ToList();
        var videos = await _videos.LoadAsync(userId, videoIds, ct);
        return rows.Select(r =>
        {
            var video = r.Citations?.FirstOrDefault(x => x.Type == "video") is { } cite && videos.TryGetValue(cite.Id, out var v)
                && v.Status == VideoRecipeStatuses.Ready ? v : null;
            return new ChatMessageDto(r.m.Id, r.m.Sender, r.m.Content, r.m.CreatedAt, r.Citations, video);
        }).ToList();
    }

    public const string StepContext = "context";
    public const string StepSearch = "search";
    public const string StepSelect = "select";
    public const string StepCompose = "compose";
    public const string StepCheck = "check";

    private static readonly Dictionary<string, string> StepLabels = new()
    {
        [StepContext] = "Đọc ngữ cảnh cuộc trò chuyện",
        [StepSearch] = "Tra dữ liệu VeggieAI",
        [StepSelect] = "AI chọn nguồn phù hợp",
        [StepCompose] = "Soạn câu trả lời từ dữ liệu đã duyệt",
        [StepCheck] = "Kiểm tra an toàn & lưu tin nhắn",
    };

    public async Task<ChatReplyDto> SendAsync(int userId, int sessionId, string content, CancellationToken ct = default,
        Func<ChatProgressDto, Task>? onProgress = null)
    {
        string? current = null;
        string? currentLabel = null;
        async Task Report(string step, string status, string? detail = null, string? label = null)
        {
            current = step;
            currentLabel = label ?? StepLabels[step];
            if (onProgress is not null)
                await onProgress(new ChatProgressDto(step, status, currentLabel, detail));
        }

        try
        {
            return await SendCoreAsync(userId, sessionId, content, Report, ct);
        }
        catch (Exception) when (onProgress is not null && current is not null && !ct.IsCancellationRequested)
        {
            // Đánh dấu bước đang chạy bị lỗi để UI dừng spinner đúng chỗ; lỗi vẫn được ném lên controller.
            try { await onProgress(new ChatProgressDto(current, "error", currentLabel ?? StepLabels[current])); } catch { /* client đã ngắt */ }
            throw;
        }
    }

    private async Task<ChatReplyDto> SendCoreAsync(int userId, int sessionId, string content,
        Reporter report, CancellationToken ct)
    {
        var text = content.Trim();
        if (text.Length == 0) throw new AppException("Nội dung tin nhắn không được để trống.");

        // Kiểm tra quyền trước bước đầu tiên → lỗi 404/403 vẫn trả JSON bình thường thay vì sự kiện SSE.
        var session = await EnsureOwnedAsync(userId, sessionId, ct);
        await report(StepContext, "running", null);
        var history = await _db.ChatMessages.AsNoTracking()
            .Where(m => m.SessionId == sessionId)
            .OrderByDescending(m => m.CreatedAt)
            .ThenByDescending(m => m.Id)
            .Take(HistoryMessages)
            .ToListAsync(ct);
        history.Reverse();
        await report(StepContext, "done", (history.Count == 0 ? "Cuộc trò chuyện mới" : $"{history.Count} tin nhắn trước")
            + (session.PlanId is null ? "" : " · kèm thực đơn của bạn"));

        // Tin nhắn có link YouTube → tóm tắt công thức từ video (bảng nguyên liệu + cách làm).
        if (YouTubeLinks.FindVideoId(text) is { } videoId)
            return await SendVideoAsync(userId, sessionId, text, videoId, report, ct);

        await report(StepSearch, "running", null);
        var question = ChatKnowledge.Fold(text).Trim().TrimEnd('?', '.', '!').TrimEnd();
        var searchDetail = "Đã tra dữ liệu tài khoản";
        var contextAnswer = await TryAnswerNutritionAsync(userId, question, ct);
        if (contextAnswer is null && await TryAnswerProfileAsync(userId, question, ct) is { } profileAnswer)
        {
            contextAnswer = (profileAnswer.Text, profileAnswer.Citations);
            searchDetail = profileAnswer.Detail;
        }
        contextAnswer ??= await TryAnswerPlanAsync(userId, session.PlanId, question, ct)
            ?? await TryAnswerRecipeFollowupAsync(userId, question, history.LastOrDefault(m => m.Sender == "ai"), ct);
        var hits = contextAnswer is null
            ? await ChatKnowledge.RetrieveAsync(_db, userId, text, session.PlanId, ct)
            : new List<KnowledgeHit>();
        if (contextAnswer is not null)
        {
            await report(StepSearch, "done", searchDetail);
        }
        else
        {
            var allergenCount = (await _db.AllergenIngredientIdsAsync(userId, ct)).Count;
            await report(StepSearch, "done", (hits.Count == 0 ? "Chưa thấy mục liên quan" : $"Tìm thấy {hits.Count} mục liên quan")
                + (allergenCount > 0 ? " · đã loại món có nguyên liệu bạn dị ứng" : ""));
        }

        List<KnowledgeHit> selected;
        if (hits.Count == 0)
        {
            selected = [];
            await report(StepSelect, "skipped", contextAnswer is null ? "Không có nguồn để chọn" : "Dùng dữ liệu tài khoản trực tiếp");
        }
        else
        {
            await report(StepSelect, "running", _llm.IsConfigured ? null : "Chọn theo độ khớp tên món");
            selected = await SelectSourcesAsync(userId, text, history, hits, ct);
            await report(StepSelect, "done", selected.Count == 0
                ? "Không có mục đủ khớp"
                : string.Join(", ", selected.Select(hit => hit.Title).Take(3)));
        }

        await report(StepCompose, "running", null);
        var answer = contextAnswer?.Text ?? await RenderVerifiedAnswerAsync(selected, userId, ct);
        var citations = contextAnswer?.Citations ?? ChatKnowledge.ToCitations(selected);
        await report(StepCompose, "done", contextAnswer is not null ? "Đã đối chiếu với dữ liệu đã lưu"
            : selected.Count == 0 ? "Chưa có nguồn phù hợp để trích" : $"Dựa trên {selected.Count} nguồn trong kho");

        return await SaveReplyAsync(sessionId, text, answer, citations, report, ct);
    }

    private async Task<ChatReplyDto> SaveReplyAsync(int sessionId, string text, string answer, List<ChatCitationDto> citations,
        Reporter report, CancellationToken ct, VideoRecipeDto? video = null)
    {
        await report(StepCheck, "running", null);
        var userMsg = new ChatMessage { SessionId = sessionId, Sender = "user", Content = text };
        _db.ChatMessages.Add(userMsg);

        // SDD 3.19 (LI-01): câu hỏi liên quan y tế → luôn kèm khuyến cáo không thay thế tư vấn y khoa
        var medical = IsMedicalTopic(text);
        if (medical && !answer.Contains(Disclaimer, StringComparison.Ordinal))
            answer += "\n\n" + Disclaimer;

        answer += ChatKnowledge.ToFooter(citations);
        var aiMsg = new ChatMessage
        {
            SessionId = sessionId,
            Sender = "ai",
            Content = answer,
            CitationsJson = citations.Count > 0 ? JsonSerializer.Serialize(citations) : null
        };
        _db.ChatMessages.Add(aiMsg);
        await _db.SaveChangesAsync(ct);
        await report(StepCheck, "done", medical ? "Đã kèm lưu ý tham khảo ý kiến bác sĩ" : null);

        return new ChatReplyDto(
            new ChatMessageDto(userMsg.Id, userMsg.Sender, userMsg.Content, userMsg.CreatedAt),
            new ChatMessageDto(aiMsg.Id, aiMsg.Sender, aiMsg.Content, aiMsg.CreatedAt, citations, video), citations);
    }

    // ---------------- Link YouTube: tóm tắt công thức từ video ----------------

    private const string VideoInfoLabel = "Đọc thông tin video YouTube";
    private const string VideoWatchLabel = "Gemini xem video & nghe lời thoại";
    private const string VideoComposeLabel = "Lập bảng nguyên liệu & cách làm";

    private async Task<ChatReplyDto> SendVideoAsync(int userId, int sessionId, string text, string videoId,
        Reporter report, CancellationToken ct)
    {
        await report(StepSearch, "running", null, VideoInfoLabel);
        var analyzed = await _videos.FindAnalyzedAsync(videoId, ct);
        var info = analyzed is not null ? YouTubeVideoInfo.FromRow(analyzed) : await _videos.GetInfoAsync(videoId, ct);
        if (!info.Found)
        {
            await report(StepSearch, "done", "Không mở được video", VideoInfoLabel);
            await report(StepSelect, "skipped", null, VideoWatchLabel);
            await report(StepCompose, "skipped", null, VideoComposeLabel);
            return await SaveReplyAsync(sessionId, text,
                "Veggie không mở được video này — có thể video đã bị xóa, đang để riêng tư hoặc link chưa đúng. " +
                "Bạn kiểm tra lại link (video phải ở chế độ công khai) rồi gửi lại nhé.", [], report, ct);
        }
        await report(StepSearch, "done", YouTubeLinks.Describe(info), VideoInfoLabel);

        VideoRecipe row;
        if (analyzed is not null)
        {
            row = analyzed;
            await report(StepSelect, "skipped", "Video này đã được phân tích trước đó · dùng lại kết quả", VideoWatchLabel);
        }
        else
        {
            await report(StepSelect, "running", _llm.IsConfigured ? "Có thể mất 20–60 giây với video dài" : null, VideoWatchLabel);
            // Không gắn với kết nối của người dùng: lỡ đóng trang thì kết quả vẫn được lưu cho lần hỏi sau.
            using var work = new CancellationTokenSource(TimeSpan.FromSeconds(170));
            row = await _videos.SummarizeAsync(userId, info, work.Token);
            var count = row.Status == VideoRecipeStatuses.Ready
                ? $"Tách được nguyên liệu và các bước" + (row.Source is "description" or "rule" ? " (từ phần mô tả video)" : "")
                : row.Status == VideoRecipeStatuses.None ? "Video không hướng dẫn nấu một món cụ thể" : "Chưa đọc được video";
            await report(StepSelect, "done", count, VideoWatchLabel);
        }

        await report(StepCompose, "running", null, VideoComposeLabel);
        var dto = await _videos.ToDtoAsync(userId, row, ct);
        var answer = _videos.RenderAnswer(dto);
        var nonVegetarian = dto.Ingredients.Count(i => i.Vegetarian == false);
        var composeDetail = dto.Status != VideoRecipeStatuses.Ready ? null
            : $"{dto.Ingredients.Count} nguyên liệu · {dto.Steps.Count} bước · "
              + (nonVegetarian > 0 ? $"{nonVegetarian} nguyên liệu không chay, đã gợi ý thay thế" : "toàn bộ nguyên liệu đều chay")
              + (dto.AllergyWarnings.Count > 0 ? " · có cảnh báo dị ứng" : "");
        await report(StepCompose, "done", composeDetail, VideoComposeLabel);

        var citations = new List<ChatCitationDto>
        {
            new(1, "video", row.Id, string.IsNullOrWhiteSpace(dto.VideoTitle) ? "Video YouTube" : dto.VideoTitle!),
        };
        return await SaveReplyAsync(sessionId, text, answer, citations, report, ct,
            dto.Status == VideoRecipeStatuses.Ready ? dto : null);
    }

    private async Task<(string Text, List<ChatCitationDto> Citations)?> TryAnswerRecipeFollowupAsync(
        int userId, string question, ChatMessage? previous, CancellationToken ct)
    {
        var match = Regex.Match(question,
            @"^(?:cach nau )?mon (?:thu|so) (1|2|3|4|5|6|nhat|hai|ba|tu|nam|sau)(?: nau (?:sao|the nao|nhu the nao))?$");
        if (!match.Success) return null;

        var number = match.Groups[1].Value switch
        {
            "nhat" => 1, "hai" => 2, "ba" => 3, "tu" => 4, "nam" => 5, "sau" => 6,
            var digit => int.Parse(digit, CultureInfo.InvariantCulture)
        };
        var recipe = previous?.CitationsJson is { } json
            ? JsonSerializer.Deserialize<List<ChatCitationDto>>(json)?.Where(c => c.Type == "recipe").ElementAtOrDefault(number - 1)
            : null;
        if (recipe is null) return ("Veggie chưa xác định được món đó. Bạn gửi tên món nhé.", []);
        var selected = new List<KnowledgeHit> { new("recipe", recipe.Id, recipe.Title, "", 0) };
        var answer = await RenderVerifiedAnswerAsync(selected, userId, ct);
        return (answer, ChatKnowledge.ToCitations(selected));
    }

    private async Task<(string Text, List<ChatCitationDto> Citations)?> TryAnswerNutritionAsync(
        int userId, string question, CancellationToken ct)
    {
        var offset = question switch
        {
            "hom nay toi da an the nao" or "nhat ky dinh duong hom nay" or "tong ket dinh duong hom nay"
                or "hom nay toi da an bao nhieu calo" or "hom nay toi da an bao nhieu dam" => 0,
            "nhat ky dinh duong hom qua" or "hom qua toi da an the nao" => -1,
            _ => (int?)null
        };
        if (offset is null) return null;
        var result = await _nutrition.GetDailyAsync(userId, AiMappers.TodayVn().AddDays(offset.Value), ct);
        var sources = new List<ChatCitationDto> { new(1, "nutrition", 0, "Nhật ký dinh dưỡng", result.Date) };
        if (result.Logs.Count == 0)
            return ($"Bạn chưa ghi bữa ăn nào ngày {result.Date:dd/MM/yyyy}. Mở nhật ký để thêm bữa đã ăn.", sources);

        var culture = CultureInfo.GetCultureInfo("vi-VN");
        string Number(decimal value) => value.ToString("0.#", culture);
        string Line(string name, decimal consumed, decimal target, string unit) =>
            $"- **{name}:** {Number(consumed)} {unit}" + (target > 0 ? $" / mục tiêu {Number(target)} {unit}" : "");
        var text = $"Theo nhật ký ngày **{result.Date:dd/MM/yyyy}**, bạn đã ghi **{result.Logs.Count} lượt ăn**.\n\n"
            + Line("Năng lượng", result.Consumed.Kcal, result.Target.Kcal, "kcal") + "\n"
            + Line("Đạm", result.Consumed.ProteinG, result.Target.ProteinG, "g");
        if (result.Target.Kcal <= 0 || result.Target.ProteinG <= 0)
            text += "\n\nCác mục chưa có mục tiêu chỉ hiện số đã ghi. Bạn có thể đặt mục tiêu trong hồ sơ.";
        return (text, sources);
    }

    // ---------------- Câu hỏi cá nhân: dùng hồ sơ sức khỏe + món đã lưu ----------------

    private sealed record NutrientInfo(string Label, string Unit, string[] Words, Func<NutrientAmountsDto, decimal> Pick);

    private static readonly NutrientInfo[] PersonalNutrients =
    {
        new("Năng lượng", "kcal", ["calo", "calories", "calorie", "kcal", "nang luong"], n => n.Kcal),
        new("Đạm (protein)", "g", ["protein", "dam", "chat dam"], n => n.ProteinG),
        new("Tinh bột (carb)", "g", ["carb", "carbs", "tinh bot", "carbohydrate"], n => n.CarbG),
        new("Chất béo", "g", ["chat beo", "fat", "lipid"], n => n.FatG),
        new("Sắt", "mg", ["sat", "iron"], n => n.IronMg),
        new("Vitamin B12", "mcg", ["b12", "vitamin b12"], n => n.B12Mcg),
        new("Canxi", "mg", ["canxi", "calcium"], n => n.CalciumMg),
        new("Kẽm", "mg", ["kem", "zinc"], n => n.ZincMg),
    };

    private static bool HasPhrase(string folded, string phrase) =>
        Regex.IsMatch(folded, $@"(^|[^a-z0-9]){Regex.Escape(phrase)}($|[^a-z0-9])");

    private static bool HasAny(string folded, params string[] phrases) => phrases.Any(p => HasPhrase(folded, p));

    /// <summary>
    /// "Tôi cần bao nhiêu gram protein 1 ngày?", "mục tiêu dinh dưỡng của tôi", "món đã lưu nào nhiều đạm"...
    /// Trả lời bằng số liệu thật trong hồ sơ sức khỏe, nhật ký hôm nay và món người dùng đã lưu (không để AI tự đoán số).
    /// </summary>
    private async Task<(string Text, List<ChatCitationDto> Citations, string Detail)?> TryAnswerProfileAsync(
        int userId, string folded, CancellationToken ct)
    {
        var personal = HasAny(folded, "toi", "minh", "tui", "ban than");
        var perDay = HasAny(folded, "moi ngay", "1 ngay", "mot ngay", "hang ngay", "trong ngay", "ngay");
        var asksAmount = HasAny(folded, "bao nhieu", "muc tieu", "nhu cau", "can nap", "nen nap", "nen an", "du chua", "bao nhieu la du");
        var nutrients = PersonalNutrients.Where(n => HasAny(folded, n.Words)).ToList();
        var askSaved = HasAny(folded, "mon da luu", "mon toi da luu", "mon toi luu", "mon minh da luu", "mon yeu thich",
            "bo suu tap", "mon da thich", "mon toi thich");
        var askProfile = HasAny(folded, "ho so suc khoe", "ho so cua toi", "bmi", "tdee", "bmr", "muc tieu dinh duong",
            "chi so co the");

        // Câu hỏi về lượng chất trong một món/nguyên liệu (không mang tính cá nhân) để RAG xử lý.
        var aboutNeeds = nutrients.Count > 0 && asksAmount && (personal || perDay);
        var aboutDailyTotal = nutrients.Count == 0 && asksAmount && personal && perDay && HasAny(folded, "an", "nap");
        if (!aboutNeeds && !aboutDailyTotal && !askSaved && !askProfile) return null;

        var culture = CultureInfo.GetCultureInfo("vi-VN");
        string Num(decimal value) => value.ToString(value >= 100 ? "#,##0" : "0.#", culture);

        var citations = new List<ChatCitationDto>();
        void Cite(string type, int id, string title, DateOnly? date = null) =>
            citations.Add(new(citations.Count + 1, type, id, title, date));

        var profile = await _db.HealthProfiles.AsNoTracking().FirstOrDefaultAsync(p => p.UserId == userId, ct);
        var allergens = await _db.AllergenIngredientIdsAsync(userId, ct);
        var savedIds = await _db.Favorites.AsNoTracking().Where(f => f.UserId == userId)
            .OrderByDescending(f => f.CreatedAt).Select(f => f.RecipeId).ToListAsync(ct);
        var savedRecipes = (await _db.Recipes.AsNoTracking().EligibleForPlan(allergens)
                .Where(r => savedIds.Contains(r.Id))
                .Select(r => new
                {
                    r.Id, r.Title,
                    Per = new NutrientAmountsDto(r.KcalPerServing, r.ProteinG, r.CarbG, r.FatG,
                        r.IronMg, r.B12Mcg, r.CalciumMg, r.ZincMg)
                }).ToListAsync(ct))
            .OrderBy(r => savedIds.IndexOf(r.Id)).ToList();
        var detail = (profile is null ? "Chưa có hồ sơ sức khỏe" : "Đã đọc hồ sơ sức khỏe")
            + (savedIds.Count == 0 ? " · chưa lưu món nào" : $" · {savedIds.Count} món đã lưu");

        var lines = new List<string>();
        if (profile is null && !askSaved)
        {
            var rule = await _db.GoalStandards.AsNoTracking().FirstOrDefaultAsync(g => g.HealthGoal == "maintain", ct);
            lines.Add("Bạn chưa có **hồ sơ sức khỏe**, nên Veggie chưa tính được nhu cầu riêng của bạn. " +
                      "Mở **Hồ sơ sức khỏe** và nhập giới tính, ngày sinh, chiều cao, cân nặng, mức vận động, mục tiêu — " +
                      "hệ thống sẽ tự tính năng lượng, đạm và vi chất mỗi ngày.");
            if (nutrients.Any(n => n.Words.Contains("protein")) && rule is not null)
                lines.Add($"Để ước lượng trước: với mục tiêu giữ cân, VeggieAI dùng mức **{Num(rule.ProteinGPerKg)} g đạm cho mỗi kg cân nặng** mỗi ngày " +
                          $"(ví dụ 60 kg ≈ {Num(rule.ProteinGPerKg * 60)} g).");
            return (string.Join("\n\n", lines), citations, detail);
        }

        NutrientAmountsDto? target = null;
        if (profile is not null)
        {
            target = profile.DailyKcalTarget is > 0m && profile.ProteinTargetG is > 0m
                ? profile.Targets().Rounded()
                : (await NutritionTargetsResolver.ResolveAsync(_db, profile.Gender, profile.DateOfBirth, profile.HeightCm,
                    profile.WeightKg, profile.ActivityLevel, profile.HealthGoal, ct)).ToAmounts().Rounded();
            var age = NutritionCalculator.AgeAt(profile.DateOfBirth, AiMappers.TodayVn());
            var gender = profile.Gender == "male" ? "Nam" : "Nữ";
            var activity = profile.ActivityLevel switch
            {
                "sedentary" => "ít vận động", "light" => "vận động nhẹ", "moderate" => "vận động vừa",
                "active" => "vận động nhiều", "very_active" => "vận động rất nhiều", var other => other
            };
            var goal = profile.HealthGoal switch
            {
                "loss" => "giảm cân", "gain" => "tăng cân", "maintain" => "giữ cân", var other => other
            };
            Cite("profile", profile.Id, "Hồ sơ sức khỏe");
            if (!askSaved || nutrients.Count > 0 || askProfile)
                lines.Add($"Theo hồ sơ sức khỏe của bạn ({gender} · {age} tuổi · {Num(profile.HeightCm)} cm · " +
                          $"{Num(profile.WeightKg)} kg · {activity} · mục tiêu {goal}):");
        }

        var shown = nutrients.Count > 0 ? nutrients
            : askSaved && !askProfile && !aboutDailyTotal ? new List<NutrientInfo>()
            : PersonalNutrients.ToList();
        if (target is not null && shown.Count > 0)
        {
            var today = await _nutrition.GetDailyAsync(userId, AiMappers.TodayVn(), ct);
            var block = new List<string>();
            foreach (var n in shown)
            {
                var goalValue = n.Pick(target);
                if (goalValue <= 0) continue;
                var line = $"- **{n.Label}:** {Num(goalValue)} {n.Unit} mỗi ngày";
                if (n.Unit == "g" && n.Words.Contains("protein") && profile!.WeightKg > 0)
                    line += $" (≈ {Num(goalValue / profile.WeightKg)} g cho mỗi kg cân nặng)";
                if (today.Logs.Count > 0)
                {
                    var eaten = n.Pick(today.Consumed);
                    line += eaten >= goalValue
                        ? $" · hôm nay đã ghi {Num(eaten)} {n.Unit}, đã đạt mục tiêu"
                        : $" · hôm nay đã ghi {Num(eaten)} {n.Unit}, còn khoảng {Num(goalValue - eaten)} {n.Unit}";
                }
                block.Add(line);
            }
            if (askProfile && profile is not null && nutrients.Count == 0)
            {
                var bmi = profile.Bmi ?? (profile.HeightCm > 0 ? profile.WeightKg / (profile.HeightCm / 100m * (profile.HeightCm / 100m)) : 0);
                if (bmi > 0)
                {
                    var category = NutritionTargetsResolver.BmiCategory(bmi) switch
                    {
                        "underweight" => "thiếu cân", "normal" => "bình thường", "overweight" => "thừa cân", _ => "béo phì"
                    };
                    block.Insert(0, $"- **BMI:** {Num(Math.Round(bmi, 1))} ({category}, theo ngưỡng châu Á)" +
                                    (profile.Tdee is > 0m ? $" · TDEE ≈ {Num(profile.Tdee.Value)} kcal" : ""));
                }
                var allergyNames = await _db.UserAllergies.AsNoTracking().Where(a => a.UserId == userId)
                    .Select(a => a.Allergy!.Name).ToListAsync(ct);
                if (allergyNames.Count > 0) block.Add($"- **Dị ứng đã khai báo:** {string.Join(", ", allergyNames)}");
            }
            lines.Add(string.Join("\n", block));
            if (today.Logs.Count > 0) Cite("nutrition", 0, "Nhật ký dinh dưỡng", today.Date);
        }

        // Món đã lưu: xếp theo chất được hỏi (trừ năng lượng giữ thứ tự lưu gần nhất).
        var focus = nutrients.FirstOrDefault(n => n.Unit != "kcal") ?? nutrients.FirstOrDefault();
        if (askSaved || aboutNeeds)
        {
            var ranked = focus is null || focus.Unit == "kcal"
                ? savedRecipes
                : savedRecipes.Where(r => focus.Pick(r.Per) > 0).OrderByDescending(r => focus.Pick(r.Per)).ToList();
            var take = askSaved ? 6 : 3;
            if (ranked.Count > 0)
            {
                lines.Add(askSaved
                    ? (focus is null || focus.Unit == "kcal" ? "**Món bạn đã lưu:**" : $"**Món đã lưu nhiều {focus.Label.ToLower(culture)} nhất:**")
                    : $"**Món bạn đã lưu giúp bổ sung {focus!.Label.ToLower(culture)}:**");
                var items = new List<string>();
                foreach (var r in ranked.Take(take))
                {
                    var item = $"- {r.Title} · {Num(r.Per.Kcal)} kcal · {Num(r.Per.ProteinG)} g đạm mỗi phần";
                    if (focus is not null && focus.Unit != "kcal" && !focus.Words.Contains("protein"))
                        item += $" · {Num(focus.Pick(r.Per))} {focus.Unit} {focus.Label.ToLower(culture)}";
                    if (focus is not null && target is not null && focus.Pick(target) > 0)
                        item += $" (≈ {Num(focus.Pick(r.Per) / focus.Pick(target) * 100)}% mục tiêu ngày)";
                    items.Add(item);
                    if (citations.Count < 6) Cite("recipe", r.Id, r.Title);
                }
                lines.Add(string.Join("\n", items));
            }
            else if (savedIds.Count > 0)
                lines.Add(focus is not null && focus.Unit != "kcal"
                    ? $"Các món bạn đã lưu chưa có {focus.Label.ToLower(culture)} đáng kể, hoặc chứa nguyên liệu bạn dị ứng / không còn trong kho."
                    : "Các món bạn đã lưu hiện chứa nguyên liệu bạn dị ứng hoặc không còn trong kho đã duyệt.");
            else
                lines.Add("Bạn chưa lưu món nào. Vào **Kho món** và bấm lưu những món bạn thích, Veggie sẽ dùng chúng để gợi ý.");
            if (savedRecipes.Count < savedIds.Count && ranked.Count > 0)
                lines.Add($"_Veggie đã bỏ qua {savedIds.Count - savedRecipes.Count} món đã lưu vì chứa nguyên liệu bạn dị ứng hoặc không còn trong kho._");
        }

        if (profile is null)
            lines.Add("Bạn chưa có hồ sơ sức khỏe. Cập nhật **Hồ sơ sức khỏe** để Veggie so các món với nhu cầu mỗi ngày của bạn.");
        return (string.Join("\n\n", lines.Where(l => l.Length > 0)), citations, detail);
    }

    private async Task<(string Text, List<ChatCitationDto> Citations)?> TryAnswerPlanAsync(
        int userId, int? planId, string folded, CancellationToken ct)
    {
        var today = AiMappers.TodayVn();
        var mealQuestion = Regex.Match(folded, @"^(sang|trua|toi) (nay|mai) (?:an gi|co mon gi) trong thuc don$");
        var scheduledDate = Regex.Match(folded, @"^(?:thuc don ngay|bua (sang|trua|toi|phu) ngay) (\d{2}/\d{2}/\d{4})(?: trong thuc don)? co mon gi$");
        var mealType = (scheduledDate.Success ? scheduledDate.Groups[1].Value : mealQuestion.Groups[1].Value) switch
        {
            "sang" => "breakfast", "trua" => "lunch", "toi" => "dinner", "phu" => "snack", _ => null
        };
        DateOnly? date = folded switch
        {
            "thuc don hom nay" or "thuc don hom nay co mon gi" or "hom nay toi an gi trong thuc don" => today,
            "thuc don ngay mai" or "thuc don ngay mai co mon gi" => today.AddDays(1),
            _ when mealQuestion.Success => mealQuestion.Groups[2].Value == "mai" ? today.AddDays(1) : today,
            _ => null
        };
        if (scheduledDate.Success)
        {
            if (!DateOnly.TryParseExact(scheduledDate.Groups[2].Value, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
                return ("Ngày này chưa hợp lệ. Bạn chọn lại ngày trong thực đơn nhé.", []);
            date = parsed;
        }
        if (date is null && folded is not ("tom tat thuc don" or "tom tat thuc don da gan" or "tom tat thuc don cua toi"))
            return null;

        var referenceDate = date ?? today;
        var plans = _db.MealPlans.AsNoTracking().Where(p => p.UserId == userId);
        var plan = await (planId is int id ? plans.Where(p => p.Id == id)
                : plans.Where(p => p.Status == "active" && p.StartDate <= referenceDate && p.EndDate >= referenceDate))
            .OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
            .Select(p => new { p.Id, p.StartDate, p.EndDate }).FirstOrDefaultAsync(ct);
        if (plan is null) return ("Bạn chưa có thực đơn cho thời gian này. Mở Thực đơn để tạo hoặc chọn một thực đơn đã lưu.", []);

        var catalog = _db.Recipes.AsNoTracking().FromApprovedCatalog();
        var from = date ?? plan.StartDate;
        var to = date ?? plan.EndDate;
        var items = await _db.MealPlanItems.AsNoTracking()
            .Where(i => i.PlanId == plan.Id && i.PlanDate >= from && i.PlanDate <= to)
            .Where(i => mealType == null || i.MealType == mealType)
            .OrderBy(i => i.PlanDate).ThenBy(i => i.Id)
            .Select(i => new
            {
                i.PlanDate, i.MealType, i.RecipeId, i.Servings,
                Title = catalog.Where(r => r.Id == i.RecipeId).Select(r => r.Title).FirstOrDefault()
            }).ToListAsync(ct);
        if (items.Count == 0) return (mealType is null ? "Thực đơn này chưa có món cho thời gian bạn hỏi."
            : "Thực đơn chưa có món cho bữa bạn hỏi.", []);

        var text = new List<string>();
        var citations = new List<ChatCitationDto>();
        string[] meals = ["breakfast", "lunch", "dinner", "snack"];
        foreach (var day in items.GroupBy(i => i.PlanDate))
        {
            text.Add($"**{day.Key:dd/MM/yyyy}**");
            foreach (var i in day.OrderBy(i => Array.IndexOf(meals, i.MealType)))
            {
                var label = i.MealType switch
                {
                    "breakfast" => "Sáng", "lunch" => "Trưa", "dinner" => "Tối", _ => "Bữa phụ"
                };
                if (i.Title is null)
                {
                    text.Add($"- **{label}:** Công thức hiện không có trong kho công khai.");
                    continue;
                }
                text.Add($"- **{label}:** {i.Title} · {i.Servings:0.##} khẩu phần");
                if (citations.Count < 6 && !citations.Any(c => c.Id == i.RecipeId))
                    citations.Add(new(citations.Count + 1, "recipe", i.RecipeId, i.Title));
            }
            text.Add("");
        }
        return (string.Join("\n", text).TrimEnd(), citations);
    }

    public async Task DeleteSessionAsync(int userId, int sessionId, CancellationToken ct = default)
    {
        var s = await EnsureOwnedAsync(userId, sessionId, ct);
        _db.ChatSessions.Remove(s);
        await _db.SaveChangesAsync(ct);
    }

    private async Task<ChatSession> EnsureOwnedAsync(int userId, int sessionId, CancellationToken ct) =>
        await _db.ChatSessions.FirstOrDefaultAsync(s => s.Id == sessionId && s.UserId == userId, ct)
        ?? throw AppException.NotFound("Phiên chat");

    private async Task<List<KnowledgeHit>> SelectSourcesAsync(int userId, string text,
        IReadOnlyList<ChatMessage> history, List<KnowledgeHit> hits, CancellationToken ct)
    {
        if (hits.Count == 0) return [];
        var folded = ChatKnowledge.Fold(text);
        // Câu gợi ý mở (kể cả tin nhắn kèm kết quả quét ảnh): nếu AI không chọn được hoặc lỗi,
        // vẫn trả các công thức khớp nguyên liệu nhất thay vì báo "chưa tìm thấy".
        var openSuggestion = ChatKnowledge.WantsIdeas(folded);
        var fallback = hits.Where(hit => hit.Type == "recipe").Take(3).ToList();
        var exact = hits.Where(hit => folded.Contains(ChatKnowledge.Fold(hit.Title), StringComparison.Ordinal)).ToList();
        if (exact.Any(hit => hit.Type == "recipe"))
            return exact.Where(hit => hit.Type == "recipe").Take(3).ToList();
        var namedRecipe = !folded.Contains("goi y") && (folded.Contains("cach nau") || folded.Contains("cach lam") ||
            folded.Contains("cong thuc") || (folded.StartsWith("nau ") && folded.Contains("nhu the nao")));
        if (namedRecipe)
            hits = hits.Where(hit => hit.Type == "recipe" && ChatKnowledge.MatchesNamedRecipe(text, hit.Title)).ToList();
        if (namedRecipe && hits.Count == 0) return [];
        if (_llm.IsConfigured)
        {
            var request = new LlmRequest
            {
                Task = AiModelTypes.Chatbot,
                UserId = userId,
                Temperature = 0.1,
                MaxOutputTokens = 300,
                JsonOutput = true,
                SystemPrompt = """
                    Chọn tối đa 3 mục trong danh sách VeggieAI để trả lời câu hỏi, chỉ trả JSON {"sources":[1,2]}.
                    Các số là chỉ mục của danh sách. Với yêu cầu công thức hoặc cách nấu một món cụ thể,
                    chỉ chọn đúng món đó, trả {"sources":[]} nếu tên món không khớp.
                    Với gợi ý mở, chọn công thức phù hợp nhất với nguyên liệu hoặc tiêu chí được hỏi.
                    Với câu hỏi về dinh dưỡng nguyên liệu, chỉ chọn dữ liệu nguyên liệu phù hợp.
                    Không chọn mục chỉ trùng vài từ nhưng sai món. Không viết câu trả lời, không thêm mục ngoài danh sách.
                    """ + "\n" + ChatKnowledge.ToPromptBlock(hits),
            };
            request.Messages.AddRange(history.TakeLast(4).Select(m => m.Sender == "ai" ? LlmMessage.Assistant(m.Content) : LlmMessage.User(m.Content)));
            request.Messages.Add(LlmMessage.User(text));
            try
            {
                var raw = (await _llm.GenerateAsync(request, ct)).Text;
                var first = raw.IndexOf('{');
                var last = raw.LastIndexOf('}');
                if (first >= 0 && last >= first)
                {
                    using var json = JsonDocument.Parse(raw[first..(last + 1)]);
                    if (json.RootElement.TryGetProperty("sources", out var sources) && sources.ValueKind == JsonValueKind.Array)
                    {
                        var picked = sources.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.Number && x.TryGetInt32(out _))
                            .Select(x => x.GetInt32()).Where(index => index >= 1 && index <= hits.Count).Distinct().Take(3)
                            .Select(index => hits[index - 1]).ToList();
                        if (picked.Count > 0 || namedRecipe || !openSuggestion) return picked;
                    }
                }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested &&
                ex is AppException or HttpRequestException or TaskCanceledException or JsonException)
            {
                // Khi AI bận, chỉ trả nguồn khớp đầy đủ tên.
            }
        }

        if (namedRecipe) return hits.Take(3).ToList();
        if (exact.Count > 0) return exact.Take(3).ToList();
        return openSuggestion ? fallback : new List<KnowledgeHit>();
    }

    private async Task<string> RenderVerifiedAnswerAsync(List<KnowledgeHit> selected, int userId, CancellationToken ct)
    {
        var ids = selected.Where(x => x.Type == "recipe").Select(x => x.Id).ToList();
        var allergens = await _db.AllergenIngredientIdsAsync(userId, ct);
        var recipes = await _db.Recipes.AsNoTracking().EligibleForPlan(allergens).Where(r => ids.Contains(r.Id))
            .Select(r => new
            {
                r.Id, r.Title, r.Servings, r.KcalPerServing, r.ProteinG, r.Instructions,
                Ingredients = r.RecipeIngredients.OrderByDescending(i => i.QuantityG)
                    .Select(i => new { i.Ingredient!.Name, i.QuantityG }).ToList(),
            }).ToDictionaryAsync(r => r.Id, ct);
        selected.RemoveAll(hit => hit.Type == "recipe" && !recipes.ContainsKey(hit.Id));
        if (selected.Count == 0)
            return "Chưa tìm thấy công thức phù hợp trong kho đã duyệt. Bạn có thể thử tên món khác hoặc nêu nguyên liệu đang có.";

        var paragraphs = new List<string>();
        foreach (var hit in selected)
        {
            if (hit.Type != "recipe")
            {
                paragraphs.Add(hit.Snippet);
                continue;
            }
            var recipe = recipes[hit.Id];
            var paragraph = $"**{recipe.Title}** · {recipe.KcalPerServing:0.#} kcal · {recipe.ProteinG:0.#} g đạm mỗi phần";
            if (recipes.Count == 1)
            {
                var ingredients = string.Join(", ", recipe.Ingredients.Select(i => $"{i.Name} ({i.QuantityG:0.#} g)"));
                paragraph += $"\n\n**Nguyên liệu cho {recipe.Servings} phần:** {ingredients}\n\n{recipe.Instructions}";
            }
            paragraphs.Add(paragraph);
        }
        return string.Join("\n\n", paragraphs);
    }
}
