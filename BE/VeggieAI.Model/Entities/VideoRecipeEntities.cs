using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VeggieAI.Model.Entities;

/// <summary>
/// Công thức AI tóm tắt từ một video YouTube (người dùng gửi link trong chat).
/// Lưu theo VideoId để lần sau hỏi lại cùng video thì trả ngay, không gọi AI lại.
/// Chỉ để tham khảo — không thuộc kho Recipe đã duyệt, không dùng lập thực đơn.
/// </summary>
[Table("VideoRecipe", Schema = "veggieai")]
public class VideoRecipe
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    /// <summary>Mã 11 ký tự của video YouTube.</summary>
    [Required]
    [MaxLength(20)]
    public string VideoId { get; set; } = string.Empty;

    /// <summary>ready (có công thức) | none (video không phải hướng dẫn nấu ăn) | failed (AI lỗi, hỏi lại sẽ thử lại)</summary>
    [Required]
    [MaxLength(10)]
    public string Status { get; set; } = "failed";

    [MaxLength(300)]
    public string? VideoTitle { get; set; }

    [MaxLength(200)]
    public string? ChannelTitle { get; set; }

    public int? DurationSeconds { get; set; }

    [MaxLength(200)]
    public string? Title { get; set; }

    [MaxLength(500)]
    public string? Summary { get; set; }

    public int? Servings { get; set; }

    public int? CookMinutes { get; set; }

    /// <summary>JSON: [{ "name": "đậu hũ", "amount": "200 g", "vegetarian": true, "substitute": null }]</summary>
    public string? IngredientsJson { get; set; }

    /// <summary>JSON: [{ "text": "Cắt đậu hũ…", "startSeconds": 95 }]</summary>
    public string? StepsJson { get; set; }

    /// <summary>JSON: ["Mẹo…"]</summary>
    public string? TipsJson { get; set; }

    [MaxLength(500)]
    public string? VegetarianNote { get; set; }

    /// <summary>video (Gemini xem video) | description (AI đọc phần mô tả) | rule (tách theo mục trong mô tả)</summary>
    [MaxLength(12)]
    public string? Source { get; set; }

    /// <summary>Lỗi kỹ thuật gần nhất (chỉ để quản trị xem, không trả cho người dùng).</summary>
    [MaxLength(500)]
    public string? Error { get; set; }

    public int? CreatedBy { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
