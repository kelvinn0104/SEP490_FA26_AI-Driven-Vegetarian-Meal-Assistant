using System.ComponentModel.DataAnnotations;

namespace VeggieAI.Model.DTOs;

public class CategoryDto
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = "recipe";
    public int RecipeCount { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Icon { get; set; } = "restaurant";
    public string Description { get; set; } = string.Empty;
    public string AvgCalories { get; set; } = "180 - 280 kcal";
    public bool Featured { get; set; } = false;
    public List<string> DietCompatibility { get; set; } = new() { "Thuần chay" };
}

public class CreateCategoryRequest
{
    [Required(ErrorMessage = "Tên danh mục không được để trống")]
    public string Name { get; set; } = string.Empty;

    [Required]
    public string Type { get; set; } = "recipe"; // 'food_type', 'recipe'
}

public class UpdateCategoryRequest
{
    [Required(ErrorMessage = "Tên danh mục không được để trống")]
    public string Name { get; set; } = string.Empty;

    [Required]
    public string Type { get; set; } = "recipe";
}

public class RecipeIngredientDetailDto
{
    public int IngredientId { get; set; }
    public string IngredientName { get; set; } = string.Empty;
    public decimal QuantityG { get; set; }
    public decimal Kcal { get; set; }
    public decimal ProteinG { get; set; }
    public decimal? FiberG { get; set; }
}

public class RecipeDto
{
    public string Id { get; set; } = string.Empty;
    public int NumericId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string Author { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public int CategoryId { get; set; }
    public string PublishedAt { get; set; } = string.Empty;

    /// <summary>Lượt xem chi tiết thật (Recipe.ViewCount).</summary>
    public int Views { get; set; }
    public string Status { get; set; } = "published";
    public string? ImageUrl { get; set; }
    public int Servings { get; set; } = 1;
    public decimal KcalPerServing { get; set; }
    public decimal ProteinG { get; set; }
    public decimal CarbG { get; set; }
    public decimal FatG { get; set; }
    public decimal? FiberG { get; set; }
    public decimal IronMg { get; set; }
    public decimal B12Mcg { get; set; }
    public decimal CalciumMg { get; set; }
    public decimal ZincMg { get; set; }
    public string? Instructions { get; set; }

    /// <summary>Chỉ trả ở GET /api/recipes/{id} (null ở danh sách).</summary>
    public List<RecipeIngredientDto>? Ingredients { get; set; }

    /// <summary>
    /// Người đang đăng nhập đã lưu món này chưa. Có ở GET /api/Recipes/{id} khi gửi kèm token
    /// và luôn = true ở GET /api/Recipes/favorites; null khi là khách.
    /// </summary>
    public bool? IsFavorite { get; set; }
}

/// <summary>sort: newest (mặc định) | oldest | popular | protein | kcal_asc | kcal_desc | title.</summary>
public class RecipeQuery
{
    public string? Search { get; set; }
    public string? Status { get; set; }
    public int? CategoryId { get; set; }
    public string? Sort { get; set; }
}

public class RecipeIngredientDto
{
    public int IngredientId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string IngredientName { get => Name; set => Name = value; }
    public string? DataSource { get; set; }
    /// <summary>Khối lượng tính bằng gam cho một người.</summary>
    public decimal QuantityG { get; set; }
    public decimal Kcal { get; set; }
    public decimal ProteinG { get; set; }
    public decimal? FiberG { get; set; }
}

public class CreateRecipeRequest
{
    [Required(ErrorMessage = "Tiêu đề công thức không được để trống")]
    public string Title { get; set; } = string.Empty;

    [Required]
    public int CategoryId { get; set; }

    public string? ImageUrl { get; set; }

    [Required(ErrorMessage = "Hướng dẫn chế biến không được để trống")]
    public string Instructions { get; set; } = string.Empty;

    [Range(1, 1, ErrorMessage = "Công thức chỉ dành cho một người.")]
    public int Servings { get; set; } = 1;
    public string? Status { get; set; }
    public List<RecipeIngredientItemDto>? Ingredients { get; set; }
}

public class UpdateRecipeRequest
{
    [Required(ErrorMessage = "Tiêu đề công thức không được để trống")]
    public string Title { get; set; } = string.Empty;

    [Required]
    public int CategoryId { get; set; }

    public string? ImageUrl { get; set; }

    [Required(ErrorMessage = "Hướng dẫn chế biến không được để trống")]
    public string Instructions { get; set; } = string.Empty;

    [Range(1, 1, ErrorMessage = "Công thức chỉ dành cho một người.")]
    public int Servings { get; set; } = 1;
    public string Status { get; set; } = "published";
    public List<RecipeIngredientItemDto>? Ingredients { get; set; }
}

public class RecipeIngredientItemDto
{
    public int IngredientId { get; set; }
    public decimal QuantityG { get; set; }
}

public class UpdateRecipeStatusRequest
{
    [Required]
    public string Status { get; set; } = "published"; // 'draft', 'pending_verification', 'published', 'hidden'
}
