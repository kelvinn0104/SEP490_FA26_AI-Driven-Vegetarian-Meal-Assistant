using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VeggieAI.Model.Entities;

[Table("Post", Schema = "veggieai")]
public class Post
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    [Required]
    public int UserId { get; set; }

    public int? RecipeId { get; set; }

    [Required]
    [MaxLength(10)]
    public string PostType { get; set; } = "blog"; // 'blog', 'video'

    [Required]
    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    public string? Content { get; set; }

    [MaxLength(500)]
    public string? MediaUrl { get; set; }

    public string? VideoSummary { get; set; }

    [Required]
    [MaxLength(20)]
    public string Status { get; set; } = "pending"; // 'pending', 'published', 'flagged', 'removed'

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Lần sửa gần nhất của tác giả (null = chưa sửa).</summary>
    public DateTime? UpdatedAt { get; set; }

    [ForeignKey(nameof(UserId))]
    public virtual User? User { get; set; }

    [ForeignKey(nameof(RecipeId))]
    public virtual Recipe? Recipe { get; set; }

    public virtual ICollection<Comment> Comments { get; set; } = new List<Comment>();
    public virtual ICollection<PostVote> Votes { get; set; } = new List<PostVote>();
    public virtual ICollection<ModerationLog> ModerationLogs { get; set; } = new List<ModerationLog>();

    /// <summary>Công thức AI đọc từ nội dung bài (không thuộc kho công thức của app).</summary>
    public virtual PostRecipe? ExtractedRecipe { get; set; }
}

/// <summary>
/// Công thức AI trích từ bài viết cộng đồng. Chỉ để người dùng tham khảo/lưu riêng,
/// không đưa vào bảng Recipe, không dùng cho lập thực đơn hay tính dinh dưỡng.
/// </summary>
[Table("PostRecipe", Schema = "veggieai")]
public class PostRecipe
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    [Required]
    public int PostId { get; set; }

    /// <summary>pending (đang đọc) | ready (có công thức) | none (bài không có công thức) | failed (AI lỗi, thử lại được)</summary>
    [Required]
    [MaxLength(10)]
    public string Status { get; set; } = "pending";

    [MaxLength(200)]
    public string? Title { get; set; }

    [MaxLength(500)]
    public string? Summary { get; set; }

    public int? Servings { get; set; }

    public int? CookMinutes { get; set; }

    /// <summary>JSON: [{ "name": "đậu hũ", "amount": "200 g" }]</summary>
    public string? IngredientsJson { get; set; }

    /// <summary>JSON: ["Bước 1...", "Bước 2..."]</summary>
    public string? StepsJson { get; set; }

    /// <summary>ai | rule (đọc theo tiêu đề "Nguyên liệu"/"Cách làm" khi AI không dùng được)</summary>
    [MaxLength(10)]
    public string? Source { get; set; }

    /// <summary>SHA-256 của tiêu đề + nội dung lúc trích, để bỏ qua kết quả cũ khi bài đã được sửa.</summary>
    [MaxLength(64)]
    public string? ContentHash { get; set; }

    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(PostId))]
    public virtual Post? Post { get; set; }

    public virtual ICollection<SavedPostRecipe> Saves { get; set; } = new List<SavedPostRecipe>();
}

/// <summary>Người dùng lưu/thích công thức từ bài cộng đồng vào "Món đã lưu" của mình.</summary>
[Table("SavedPostRecipe", Schema = "veggieai")]
public class SavedPostRecipe
{
    public int UserId { get; set; }
    public int PostRecipeId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(UserId))]
    public virtual User? User { get; set; }

    [ForeignKey(nameof(PostRecipeId))]
    public virtual PostRecipe? PostRecipe { get; set; }
}

[Table("Comment", Schema = "veggieai")]
public class Comment
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    [Required]
    public int PostId { get; set; }

    [Required]
    public int UserId { get; set; }

    [Required]
    public string Content { get; set; } = string.Empty;

    [Required]
    [MaxLength(20)]
    public string Status { get; set; } = "visible"; // 'visible', 'hidden', 'removed'

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>Lần sửa gần nhất (null = chưa sửa).</summary>
    public DateTime? UpdatedAt { get; set; }

    [ForeignKey(nameof(PostId))]
    public virtual Post? Post { get; set; }

    [ForeignKey(nameof(UserId))]
    public virtual User? User { get; set; }
}

[Table("PostVote", Schema = "veggieai")]
public class PostVote
{
    public int PostId { get; set; }
    public int UserId { get; set; }
    public short Value { get; set; } // -1 or 1
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(PostId))]
    public virtual Post? Post { get; set; }

    [ForeignKey(nameof(UserId))]
    public virtual User? User { get; set; }
}

[Table("Report", Schema = "veggieai")]
public class Report
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    [Required]
    public int ReporterId { get; set; }

    [Required]
    [MaxLength(10)]
    public string TargetType { get; set; } = "post"; // 'post', 'comment', 'recipe'

    [Required]
    public int TargetId { get; set; }

    [Required]
    [MaxLength(30)]
    public string Category { get; set; } = "spam"; // 'spam', 'offensive', 'inappropriate', 'nutrition_misinformation', 'other'

    public string? Reason { get; set; }

    [Required]
    [MaxLength(20)]
    public string Status { get; set; } = "open"; // 'open', 'resolved', 'dismissed'

    public int? HandledBy { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? HandledAt { get; set; }

    [ForeignKey(nameof(ReporterId))]
    public virtual User? Reporter { get; set; }

    [ForeignKey(nameof(HandledBy))]
    public virtual User? Handler { get; set; }
}

[Table("ModerationLog", Schema = "veggieai")]
public class ModerationLog
{
    [Key]
    [DatabaseGenerated(DatabaseGeneratedOption.Identity)]
    public int Id { get; set; }

    [Required]
    public int PostId { get; set; }

    public int? ReviewedBy { get; set; } // NULL = AI only

    [MaxLength(50)]
    public string? AiLabel { get; set; }

    [Column(TypeName = "numeric(4,3)")]
    public decimal? AiConfidence { get; set; }

    [Required]
    [MaxLength(10)]
    public string RiskLevel { get; set; } = "low"; // 'low', 'medium', 'high'

    [Required]
    [MaxLength(20)]
    public string Decision { get; set; } = "pending"; // 'pending', 'approved', 'rejected'

    public string? Reason { get; set; }
    public DateTime ReviewedAt { get; set; } = DateTime.UtcNow;

    [ForeignKey(nameof(PostId))]
    public virtual Post? Post { get; set; }

    [ForeignKey(nameof(ReviewedBy))]
    public virtual User? Reviewer { get; set; }
}
