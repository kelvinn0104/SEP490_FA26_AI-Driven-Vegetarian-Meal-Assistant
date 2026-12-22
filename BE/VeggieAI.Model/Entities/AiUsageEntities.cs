using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace VeggieAI.Model.Entities;

/// <summary>
/// Số lượt dùng tính năng AI của một tài khoản trong một ngày (giờ Việt Nam).
/// Tách khỏi ChatMessage để xóa phiên chat không làm mới lại lượt dùng.
/// </summary>
[Table("AiDailyUsage", Schema = "veggieai")]
public class AiDailyUsage
{
    public int UserId { get; set; }
    public DateOnly UsageDate { get; set; }

    /// <summary>chat | youtube | scan | meal_plan</summary>
    [MaxLength(30)]
    public string Feature { get; set; } = string.Empty;

    public int Count { get; set; }

    public User? User { get; set; }
}
