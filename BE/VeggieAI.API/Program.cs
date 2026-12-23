using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;
using VeggieAI.API;
using VeggieAI.API.Middlewares;
using VeggieAI.Model.Constants;
using VeggieAI.Repository.Data;
using VeggieAI.Repository.Repositories;
using VeggieAI.Service.Services;

var builder = WebApplication.CreateBuilder(args);

// 1. Controller & JSON Configuration
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = ReferenceHandler.IgnoreCycles;
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });

builder.Services.AddHttpClient();

// 2. Database Configuration (Intelligent PostgreSQL check with InMemory fallback)
var useInMemory = builder.Configuration.GetValue<bool>("ConnectionStrings:UseInMemoryDatabase");
var connStr = builder.Configuration.GetConnectionString("DefaultConnection");
if (string.IsNullOrWhiteSpace(connStr))
{
    connStr = Environment.GetEnvironmentVariable("VEGGIEAI_DB_CONNECTION")
              ?? Environment.GetEnvironmentVariable("DATABASE_URL");
}

if (!string.IsNullOrWhiteSpace(connStr) && !connStr.Contains("Password=", StringComparison.OrdinalIgnoreCase))
{
    var envDbPassword = builder.Configuration["Database:Password"]
                        ?? Environment.GetEnvironmentVariable("VEGGIEAI_DB_PASSWORD")
                        ?? Environment.GetEnvironmentVariable("PGPASSWORD");
    if (!string.IsNullOrWhiteSpace(envDbPassword))
    {
        connStr = $"{connStr.TrimEnd(';')};Password={envDbPassword}";
    }
}

bool canConnectToPostgres = false;
if (!useInMemory && !string.IsNullOrWhiteSpace(connStr))
{
    try
    {
        Console.WriteLine($"[PostgreSQL] Đang kiểm tra kết nối đến cơ sở dữ liệu...");
        using var testConn = new Npgsql.NpgsqlConnection(connStr);
        testConn.Open();
        canConnectToPostgres = true;
        Console.ForegroundColor = ConsoleColor.Green;
        Console.WriteLine($"[PostgreSQL THÀNH CÔNG] Đã kết nối thành công đến PostgreSQL!");
        Console.ResetColor();
    }
    catch (Exception ex)
    {
        if (!builder.Environment.IsDevelopment())
        {
            throw new InvalidOperationException($"Không thể kết nối đến PostgreSQL trong môi trường {builder.Environment.EnvironmentName}: {ex.Message}", ex);
        }

        canConnectToPostgres = false;
        Console.ForegroundColor = ConsoleColor.Yellow;
        Console.WriteLine($"[PostgreSQL CẢNH BÁO] Không thể kết nối đến PostgreSQL: {ex.Message}");
        Console.WriteLine($"[PostgreSQL CẢNH BÁO] Hệ thống đang tự động kích hoạt InMemory Database dự phòng (Development only).");
        Console.ResetColor();
    }
}

builder.Services.AddDbContext<VeggieAIDbContext>(options =>
{
    if (canConnectToPostgres && !string.IsNullOrWhiteSpace(connStr))
    {
        options.UseNpgsql(connStr);
    }
    else
    {
        options.UseInMemoryDatabase("VeggieAIDb");
    }
});

// 3. Dependency Injection (4-Layer Pattern)
// Repositories & Unit of Work
builder.Services.AddScoped<IUnitOfWork, UnitOfWork>();
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<IRecipeRepository, RecipeRepository>();
builder.Services.AddScoped<ICategoryRepository, CategoryRepository>();
builder.Services.AddScoped<IModerationRepository, ModerationRepository>();
builder.Services.AddScoped<IAiModelRepository, AiModelRepository>();

// Email OTP verification (bảng EmailOtp + SMTP/Brevo/Resend)
builder.Services.AddMemoryCache();
builder.Services.Configure<VeggieAI.Model.DTOs.EmailOptions>(
    builder.Configuration.GetSection(VeggieAI.Model.DTOs.EmailOptions.Section));
builder.Services.Configure<VeggieAI.Model.DTOs.OtpOptions>(
    builder.Configuration.GetSection(VeggieAI.Model.DTOs.OtpOptions.Section));
builder.Services.AddScoped<IOtpService, OtpService>();
builder.Services.AddSingleton<IEmailService, SmtpEmailService>();

// Business Services
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddScoped<ICategoryService, CategoryService>();
builder.Services.AddScoped<IRecipeService, RecipeService>();
builder.Services.AddScoped<IModerationService, ModerationService>();
builder.Services.AddScoped<IAiService, AiService>();
builder.Services.AddScoped<IDashboardService, DashboardService>();
builder.Services.AddScoped<IRoleService, RoleService>();
builder.Services.AddScoped<ISystemLogService, SystemLogService>();
builder.Services.AddScoped<ISystemSettingService, SystemSettingService>();
builder.Services.AddScoped<IIngredientService, IngredientService>();
builder.Services.AddScoped<IFeedbackService, FeedbackService>();
builder.Services.AddScoped<IVeganChallengeService, VeganChallengeService>();
builder.Services.AddScoped<INutritionAnalyticsService, NutritionAnalyticsService>();
builder.Services.AddScoped<IBroadcastNotificationService, BroadcastNotificationService>();
builder.Services.AddHostedService<VeggieAI.API.BackgroundJobs.ScheduledBroadcastWorker>();
builder.Services.AddScoped<IVeganProductService, VeganProductService>();
builder.Services.AddScoped<IHealthProfileService, HealthProfileService>();
builder.Services.AddScoped<IMealPlanService, MealPlanService>();
builder.Services.AddScoped<INutritionService, NutritionService>();
builder.Services.AddScoped<ICommunityService, CommunityService>();
builder.Services.AddScoped<VeggieAI.Service.Services.AI.ICommunityRecipeExtractor, VeggieAI.Service.Services.AI.CommunityRecipeExtractor>();
builder.Services.AddSingleton<VeggieAI.Service.Services.AI.IPostRecipeQueue, VeggieAI.Service.Services.AI.PostRecipeQueue>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<IVeganShopService, VeganShopService>();
builder.Services.AddScoped<IUploadService, UploadService>();
builder.Services.AddScoped<IIngredientCatalogService, IngredientCatalogService>();

// AI services (Gemini/OpenAI)
builder.Services.Configure<VeggieAI.Model.DTOs.AiOptions>(
    builder.Configuration.GetSection(VeggieAI.Model.DTOs.AiOptions.Section));
builder.Services.AddHttpClient<VeggieAI.Service.Services.AI.GeminiProvider>();
builder.Services.AddHttpClient<VeggieAI.Service.Services.AI.OpenAiProvider>();
builder.Services.AddScoped<VeggieAI.Service.Services.AI.ILlmClient, VeggieAI.Service.Services.AI.LlmClient>();
// Lưu file: Storage:Provider = appwrite | r2 (Cloudflare R2) | cloudinary — bền qua redeploy, nên dùng trên Render
//           | local (mặc định, ổ đĩa server — mất file khi Render redeploy/restart)
var storageProvider = (builder.Configuration["Storage:Provider"] ?? "local").Trim().ToLowerInvariant();
if (storageProvider == "appwrite" && VeggieAI.Service.Services.AI.AppwriteFileStorage.IsConfigured(builder.Configuration))
{
    builder.Services.AddSingleton<VeggieAI.Service.Services.AI.IFileStorage, VeggieAI.Service.Services.AI.AppwriteFileStorage>();
}
else if (storageProvider == "r2" && VeggieAI.Service.Services.AI.R2FileStorage.IsConfigured(builder.Configuration))
{
    builder.Services.AddSingleton<VeggieAI.Service.Services.AI.IFileStorage, VeggieAI.Service.Services.AI.R2FileStorage>();
}
else if (storageProvider == "cloudinary" && VeggieAI.Service.Services.AI.CloudinaryFileStorage.IsConfigured(builder.Configuration))
{
    builder.Services.AddSingleton<VeggieAI.Service.Services.AI.IFileStorage, VeggieAI.Service.Services.AI.CloudinaryFileStorage>();
}
else
{
    if (storageProvider == "appwrite")
        Console.WriteLine("[Storage CẢNH BÁO] Storage:Provider=appwrite nhưng thiếu Endpoint/ProjectId/BucketId/ApiKey → dùng ổ đĩa local.");
    if (storageProvider == "r2")
        Console.WriteLine("[Storage CẢNH BÁO] Storage:Provider=r2 nhưng thiếu AccountId/AccessKeyId/SecretAccessKey/Bucket/PublicBaseUrl (https) → dùng ổ đĩa local.");
    if (storageProvider == "cloudinary")
        Console.WriteLine("[Storage CẢNH BÁO] Storage:Provider=cloudinary nhưng thiếu CloudName/ApiKey/ApiSecret → dùng ổ đĩa local.");
    builder.Services.AddSingleton<VeggieAI.Service.Services.AI.IFileStorage, VeggieAI.Service.Services.AI.LocalFileStorage>();
}
builder.Services.AddScoped<VeggieAI.Service.Services.AI.IAiMealPlanner, VeggieAI.Service.Services.AI.AiMealPlanner>();
// Tóm tắt công thức từ link YouTube trong chat. YouTube:ApiKey (tùy chọn) để đọc mô tả + thời lượng video.
builder.Services.Configure<VeggieAI.Model.DTOs.YouTubeOptions>(
    builder.Configuration.GetSection(VeggieAI.Model.DTOs.YouTubeOptions.Section));
builder.Services.AddHttpClient<VeggieAI.Service.Services.AI.IYouTubeRecipeService, VeggieAI.Service.Services.AI.YouTubeRecipeService>(
    client => client.Timeout = TimeSpan.FromSeconds(20));
builder.Services.AddScoped<VeggieAI.Service.Services.AI.IAiUsageLimiter, VeggieAI.Service.Services.AI.AiUsageLimiter>();
builder.Services.AddScoped<VeggieAI.Service.Services.AI.IChatService, VeggieAI.Service.Services.AI.ChatService>();
builder.Services.AddScoped<VeggieAI.Service.Services.AI.IIngredientScanService, VeggieAI.Service.Services.AI.IngredientScanService>();

// 4. JWT Authentication & Authorization
// Khóa ký JWT chỉ lấy từ cấu hình/biến môi trường (Jwt__Key), không có giá trị mặc định trong code.
// - Production/Staging: thiếu hoặc quá ngắn → dừng app ngay (fail fast) thay vì chạy với khóa ai cũng biết.
// - Development: thiếu → sinh khóa ngẫu nhiên cho phiên chạy này (token mất hiệu lực sau mỗi lần restart).
const int MinJwtKeyLength = 32;
var jwtKey = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtKey) || jwtKey.Length < MinJwtKeyLength)
{
    if (!builder.Environment.IsDevelopment())
    {
        throw new InvalidOperationException(
            $"Thiếu cấu hình Jwt:Key (biến môi trường Jwt__Key) hoặc khóa ngắn hơn {MinJwtKeyLength} ký tự.");
    }

    jwtKey = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(64));
    builder.Configuration["Jwt:Key"] = jwtKey; // AuthService đọc cùng khóa này khi phát token
    Console.WriteLine("[JWT CẢNH BÁO] Chưa cấu hình Jwt__Key — dùng khóa ngẫu nhiên tạm thời cho môi trường Development.");
}
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"] ?? "VeggieAI",
        ValidAudience = builder.Configuration["Jwt:Audience"] ?? "VeggieAIClient",
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
        ClockSkew = TimeSpan.Zero
    };

    options.Events = new JwtBearerEvents
    {
        // Token hợp lệ về chữ ký vẫn bị từ chối nếu tài khoản đã đăng xuất / đổi mật khẩu / bị khóa (TokenVersion đổi)
        OnTokenValidated = async ctx =>
        {
            var principal = ctx.Principal;
            if (!int.TryParse(principal?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            {
                ctx.Fail("TOKEN_INVALID");
                return;
            }
            var tokenVersion = int.TryParse(principal!.FindFirstValue(AuthService.TokenVersionClaim), out var tv) ? tv : 0;

            var db = ctx.HttpContext.RequestServices.GetRequiredService<VeggieAIDbContext>();
            var user = await db.Users.AsNoTracking()
                .Where(u => u.Id == userId)
                .Select(u => new { u.Status, u.TokenVersion })
                .FirstOrDefaultAsync(ctx.HttpContext.RequestAborted);

            if (user is null || user.TokenVersion != tokenVersion)
            {
                ctx.HttpContext.Items["auth_error"] = "SESSION_REVOKED";
                ctx.Fail("SESSION_REVOKED");
            }
            else if (user.Status != AuthService.StatusActive)
            {
                ctx.HttpContext.Items["auth_error"] = "ACCOUNT_LOCKED";
                ctx.Fail("ACCOUNT_LOCKED");
            }
        },
        OnAuthenticationFailed = ctx =>
        {
            if (!ctx.HttpContext.Items.ContainsKey("auth_error"))
            {
                ctx.HttpContext.Items["auth_error"] = ctx.Exception is SecurityTokenExpiredException ? "TOKEN_EXPIRED" : "TOKEN_INVALID";
            }
            return Task.CompletedTask;
        },
        // 401 trả JSON ApiResponse thống nhất; errors[0] cho FE biết nên gọi /api/Auth/refresh (TOKEN_EXPIRED) hay đăng nhập lại
        OnChallenge = async ctx =>
        {
            ctx.HandleResponse();
            var code = ctx.HttpContext.Items["auth_error"] as string ?? "UNAUTHORIZED";
            var message = code switch
            {
                "TOKEN_EXPIRED" => "Phiên đăng nhập đã hết hạn.",
                "SESSION_REVOKED" => "Phiên đăng nhập đã bị thu hồi, vui lòng đăng nhập lại.",
                "ACCOUNT_LOCKED" => "Tài khoản đã bị khóa hoặc chưa kích hoạt.",
                "TOKEN_INVALID" => "Token không hợp lệ.",
                _ => "Bạn cần đăng nhập."
            };
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            ctx.Response.ContentType = "application/json";
            await ctx.Response.WriteAsync(JsonSerializer.Serialize(
                VeggieAI.Model.DTOs.ApiResponse<object>.Fail(message, new List<string> { code }),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase }));
        },
        OnForbidden = async ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            ctx.Response.ContentType = "application/json";
            await ctx.Response.WriteAsync(JsonSerializer.Serialize(
                VeggieAI.Model.DTOs.ApiResponse<object>.Fail("Bạn không có quyền thực hiện thao tác này.", new List<string> { "FORBIDDEN" }),
                new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase }));
        }
    };
});
builder.Services.AddScoped<IAuthorizationHandler, ModerationPermissionHandler>();
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(RoleConstants.SuperAdminOnlyPolicy, policy =>
        policy.RequireAuthenticatedUser()
              .RequireAssertion(ctx =>
                  RoleConstants.Normalize(ctx.User.FindFirstValue(ClaimTypes.Role)) == RoleConstants.SuperAdmin));

    options.AddPolicy(RoleConstants.ModOnlyPolicy, policy =>
        policy.RequireAuthenticatedUser()
              .RequireAssertion(ctx =>
                  RoleConstants.Normalize(ctx.User.FindFirstValue(ClaimTypes.Role)) == RoleConstants.Mod));

    options.AddPolicy(RoleConstants.StaffPolicy, policy =>
        policy.RequireAuthenticatedUser()
              .RequireAssertion(ctx =>
              {
                  var r = RoleConstants.Normalize(ctx.User.FindFirstValue(ClaimTypes.Role));
                  return r == RoleConstants.SuperAdmin || r == RoleConstants.Mod;
              }));

    options.AddPolicy(RoleConstants.AuthenticatedUserPolicy, policy =>
        policy.RequireAuthenticatedUser());
    options.AddPolicy(ModerationPermission.QueuePolicy, policy =>
        policy.RequireAuthenticatedUser().AddRequirements(new ModerationPermission(ApprovalRequired: false)));
    options.AddPolicy(ModerationPermission.ApprovalPolicy, policy =>
        policy.RequireAuthenticatedUser().AddRequirements(new ModerationPermission(ApprovalRequired: true)));
});

// 5. CORS Configuration
var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll", policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader()
              .WithExposedHeaders("Retry-After");
    });

    options.AddPolicy("ConfiguredCors", policy =>
    {
        if (configuredOrigins.Length > 0)
        {
            policy.WithOrigins(configuredOrigins)
                  .AllowAnyMethod()
                  .AllowAnyHeader()
                  .WithExposedHeaders("Retry-After")
                  .AllowCredentials();
        }
        else
        {
            policy.SetIsOriginAllowed(_ => true)
                  .AllowAnyMethod()
                  .AllowAnyHeader()
                  .WithExposedHeaders("Retry-After")
                  .AllowCredentials();
        }
    });
});

// 6. Swagger / OpenAPI Documentation
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "VeggieAI RESTful API",
        Version = "v1",
        Description = "Nền tảng Quản trị & Trợ lý Chế độ ăn Thuần thực vật VeggieAI"
    });

    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Description = "JWT Authorization header using Bearer scheme. Ví dụ: 'Bearer {token}'",
        Name = "Authorization",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = "Bearer",
        BearerFormat = "JWT"
    });

    c.AddSecurityRequirement(doc => new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecuritySchemeReference("Bearer"),
            new List<string>()
        }
    });
});

var app = builder.Build();

// 7. Initialize Database & Seed
using (var scope = app.Services.CreateScope())
{
    var services = scope.ServiceProvider;
    var logger = services.GetRequiredService<ILogger<Program>>();
    try
    {
        var context = services.GetRequiredService<VeggieAIDbContext>();
        if (canConnectToPostgres)
        {
            context.Database.EnsureCreated();
            try
            {
                // Thêm cột/bảng mới cho DB đã tồn tại (TokenVersion, AvatarUrl, ViewCount, RefreshToken, EmailOtp...)
                DatabaseSchemaUpgrader.Upgrade(context);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Không nâng cấp được schema — hãy chạy database/migrations/20261106_api_audit_fixes.sql thủ công.");
            }
            try
            {
                // Cho phép trạng thái 'pending' (chờ xác thực email OTP) trên bảng User
                context.Database.ExecuteSqlRaw(@"
DO $$
BEGIN
    IF to_regclass('veggieai.""User""') IS NOT NULL THEN
        ALTER TABLE veggieai.""User"" DROP CONSTRAINT IF EXISTS ""User_Status_check"";
        ALTER TABLE veggieai.""User"" ADD CONSTRAINT ""User_Status_check""
            CHECK (""Status"" IN ('pending', 'active', 'locked'));
    END IF;
END $$;");
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Không cập nhật được CHECK constraint User.Status — hãy chạy database/migrations/20261024_user_pending_status.sql thủ công.");
            }
            await DatabaseSeeder.SeedAsync(context, app.Configuration["Seed:DefaultPassword"]);
            logger.LogInformation("PostgreSQL Database connected and initialized successfully.");
        }
        else
        {
            context.Database.EnsureCreated();
            await DatabaseSeeder.SeedAsync(context, app.Configuration["Seed:DefaultPassword"]);
            logger.LogInformation("VeggieAI API running with InMemory Database and preloaded seed data.");
        }
    }
    catch (Exception ex)
    {
        logger.LogError(ex, "An error occurred during database seeding.");
    }
}

// 8. Middleware Pipeline
app.UseMiddleware<ExceptionMiddleware>();

app.UseCors(app.Environment.IsDevelopment() ? "AllowAll" : "ConfiguredCors");

// Phục vụ ảnh upload (/uploads/...) — cùng thư mục gốc với LocalFileStorage (Storage:LocalRoot).
// Trước đây không có middleware này nên mọi ảnh upload đều trả 404.
var uploadsRoot = app.Configuration["Storage:LocalRoot"] ?? Path.Combine(AppContext.BaseDirectory, "wwwroot", "uploads");
Directory.CreateDirectory(uploadsRoot);
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new Microsoft.Extensions.FileProviders.PhysicalFileProvider(uploadsRoot),
    RequestPath = "/uploads"
});

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "VeggieAI API v1");
    c.RoutePrefix = string.Empty; // Serve Swagger at root "/"
});

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();
