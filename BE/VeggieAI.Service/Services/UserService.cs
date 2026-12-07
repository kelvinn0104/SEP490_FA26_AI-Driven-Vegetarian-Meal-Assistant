using Microsoft.EntityFrameworkCore;
using VeggieAI.Model.Constants;
using VeggieAI.Model.DTOs;
using VeggieAI.Model.Entities;
using VeggieAI.Repository.Repositories;

namespace VeggieAI.Service.Services;

public interface IUserService
{
    Task<List<UserDto>> GetUsersAsync(string? search = null, string? diet = null, string? role = null, string? status = null);
    Task<List<UserDto>> GetUsersAsync(int actorId, string actorRole, string? search = null, string? diet = null, string? role = null, string? status = null);
    Task<UserDto?> GetUserByIdAsync(string id, int actorId = 0, string? actorRole = null);
    Task<UserDto> CreateUserAsync(CreateUserRequest request, int actorId = 0, string? actorRole = null);
    Task<UserDto?> UpdateUserAsync(string id, UpdateUserRequest request, int actorId = 0, string? actorRole = null);
    Task<bool> LockUserAsync(string id, int actorId = 0, string? actorRole = null, string? reason = null);
    Task<bool> UnlockUserAsync(string id, int actorId = 0, string? actorRole = null);
    Task<bool> UpdateUserRoleAsync(string id, string role, int actorId = 0, string? actorRole = null);
    Task<bool> DeleteUserAsync(string id, int actorId = 0, string? actorRole = null);
}

public class UserService : IUserService
{
    private readonly IUnitOfWork _unitOfWork;

    public UserService(IUnitOfWork unitOfWork)
    {
        _unitOfWork = unitOfWork;
    }

    private async Task<bool> HasModPermissionAsync(string permissionId)
    {
        var modRoleIds = RoleConstants.RoleIdsFor(RoleConstants.Mod);
        return await _unitOfWork.Context.RolePermissions
            .AnyAsync(rp => modRoleIds.Contains(rp.RoleId) && rp.PermissionId == permissionId);
    }

    public Task<List<UserDto>> GetUsersAsync(string? search = null, string? diet = null, string? role = null, string? status = null)
    {
        return GetUsersAsync(0, RoleConstants.SuperAdmin, search, diet, role, status);
    }

    public async Task<List<UserDto>> GetUsersAsync(int actorId, string actorRole, string? search = null, string? diet = null, string? role = null, string? status = null)
    {
        var normalizedActor = RoleConstants.Normalize(actorRole);
        if (normalizedActor == RoleConstants.Mod)
        {
            if (!await HasModPermissionAsync("usr_read"))
            {
                throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền xem danh sách tài khoản (usr_read).");
            }
        }
        else if (normalizedActor != RoleConstants.SuperAdmin && actorId != 0)
        {
            throw new ForbiddenAccessException();
        }

        string? normalizedFilterRole = null;
        if (!string.IsNullOrWhiteSpace(role) && role != "all")
        {
            normalizedFilterRole = RoleConstants.Normalize(role);
        }

        var users = await _unitOfWork.Users.GetFilteredUsersAsync(search, normalizedFilterRole, status);

        // Mod only views standard User accounts (cannot inspect/manage SuperAdmin or Mod)
        if (normalizedActor == RoleConstants.Mod)
        {
            users = users.Where(u => RoleConstants.Normalize(u.Role) == RoleConstants.User).ToList();
        }

        var aiLogCounts = await _unitOfWork.Context.AiModelLogs
            .Where(l => l.UserId != null)
            .GroupBy(l => l.UserId!.Value)
            .Select(g => new { UserId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.UserId, x => x.Count);

        var dtos = users.Select(u =>
        {
            var aiCount = aiLogCounts.TryGetValue(u.Id, out var c) ? c : 0;
            return AuthService.MapUserToDto(u, null, aiCount);
        }).ToList();

        if (!string.IsNullOrWhiteSpace(diet) && diet != "all")
        {
            var targetDiet = diet == "ovo-lacto" ? "lacto-ovo" : diet;
            dtos = dtos.Where(u => u.DietType.Equals(targetDiet, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        return dtos;
    }

    public async Task<UserDto?> GetUserByIdAsync(string id, int actorId = 0, string? actorRole = null)
    {
        var intId = ParseUserId(id);
        var user = await _unitOfWork.Users.GetUserWithDetailsAsync(intId);
        if (user == null) return null;

        if (!string.IsNullOrWhiteSpace(actorRole))
        {
            var normalizedActor = RoleConstants.Normalize(actorRole);
            if (normalizedActor == RoleConstants.Mod)
            {
                if (!await HasModPermissionAsync("usr_read") || RoleConstants.Normalize(user.Role) != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod chỉ được xem thông tin tài khoản người dùng thông thường khi được cấp quyền.");
                }
            }
        }

        var aiCount = await _unitOfWork.Context.AiModelLogs.CountAsync(l => l.UserId == user.Id);
        return AuthService.MapUserToDto(user, null, aiCount);
    }

    public async Task<UserDto> CreateUserAsync(CreateUserRequest request, int actorId = 0, string? actorRole = null)
    {
        var normalizedActor = !string.IsNullOrWhiteSpace(actorRole) ? RoleConstants.Normalize(actorRole) : RoleConstants.SuperAdmin;
        var targetRole = RoleConstants.Normalize(request.Role);

        if (actorId != 0 && normalizedActor != RoleConstants.SuperAdmin)
        {
            if (normalizedActor == RoleConstants.Mod)
            {
                if (targetRole != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod chỉ được phép tạo tài khoản người dùng chuẩn (User).");
                }
                if (!await HasModPermissionAsync("usr_write"))
                {
                    throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền thêm tài khoản người dùng (usr_write).");
                }
            }
            else
            {
                throw new ForbiddenAccessException("Bạn không có quyền tạo tài khoản mới.");
            }
        }

        var existing = await _unitOfWork.Users.GetByEmailAsync(request.Email);
        if (existing != null)
        {
            throw new InvalidOperationException("Email này đã được sử dụng trên hệ thống.");
        }

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 6)
        {
            throw new ArgumentException("Mật khẩu khởi tạo phải có tối thiểu 6 ký tự.");
        }

        var user = new User
        {
            Email = request.Email.Trim().ToLowerInvariant(),
            DisplayName = request.Name.Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            Role = targetRole,
            Status = "active",
            CreatedAt = DateTime.UtcNow
        };

        await _unitOfWork.Users.AddAsync(user);
        await _unitOfWork.CommitAsync();

        var hp = new HealthProfile
        {
            UserId = user.Id,
            Gender = "female",
            DateOfBirth = new DateOnly(2000, 1, 1),
            HeightCm = 165m,
            WeightKg = 55m,
            ActivityLevel = "moderate",
            HealthGoal = MapDietTypeToHealthGoal(request.DietType)
        };
        await _unitOfWork.Context.HealthProfiles.AddAsync(hp);

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = actorId > 0 ? actorId : null,
            Action = targetRole == RoleConstants.Mod ? "Tạo tài khoản Mod" : "Tạo tài khoản mới",
            Target = user.Email,
            Details = $"[{normalizedActor}] Tạo tài khoản {user.Email} với vai trò {targetRole}",
            LogType = "user_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();

        user.HealthProfile = hp;
        return AuthService.MapUserToDto(user, null, 0);
    }

    public async Task<UserDto?> UpdateUserAsync(string id, UpdateUserRequest request, int actorId = 0, string? actorRole = null)
    {
        var intId = ParseUserId(id);
        var user = await _unitOfWork.Users.GetUserWithDetailsAsync(intId);
        if (user == null) return null;

        var targetRole = RoleConstants.Normalize(user.Role);
        var actorLabel = !string.IsNullOrWhiteSpace(actorRole) ? RoleConstants.Normalize(actorRole) : RoleConstants.SuperAdmin;

        if (actorId > 0 && !string.IsNullOrWhiteSpace(actorRole))
        {
            if (actorLabel == RoleConstants.Mod)
            {
                if (targetRole != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod không có quyền chỉnh sửa tài khoản quản trị hoặc Mod khác.");
                }
                if (!string.IsNullOrWhiteSpace(request.Role) && RoleConstants.Normalize(request.Role) != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod không có quyền thay đổi vai trò tài khoản.");
                }
                if (!await HasModPermissionAsync("usr_write"))
                {
                    throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền chỉnh sửa tài khoản (usr_write).");
                }
            }
            else if (actorLabel != RoleConstants.SuperAdmin)
            {
                throw new ForbiddenAccessException("Bạn không có quyền chỉnh sửa tài khoản.");
            }
        }

        var changes = new List<string>();

        if (!string.IsNullOrWhiteSpace(request.Name))
        {
            var trimmedName = request.Name.Trim();
            if (trimmedName.Length < 2)
            {
                throw new ArgumentException("Tên người dùng phải có tối thiểu 2 ký tự.");
            }
            if (!string.Equals(user.DisplayName, trimmedName, StringComparison.Ordinal))
            {
                changes.Add($"Tên: \"{user.DisplayName}\" → \"{trimmedName}\"");
                user.DisplayName = trimmedName;
            }
        }

        if (!string.IsNullOrWhiteSpace(request.DietType))
        {
            var nextGoal = MapDietTypeToHealthGoal(request.DietType);
            if (user.HealthProfile == null)
            {
                user.HealthProfile = new HealthProfile
                {
                    UserId = user.Id,
                    Gender = "female",
                    DateOfBirth = new DateOnly(2000, 1, 1),
                    HeightCm = 165m,
                    WeightKg = 55m,
                    ActivityLevel = "moderate",
                    HealthGoal = nextGoal
                };
                await _unitOfWork.Context.HealthProfiles.AddAsync(user.HealthProfile);
                changes.Add($"Chế độ ăn: {request.DietType.Trim()}");
            }
            else if (!string.Equals(user.HealthProfile.HealthGoal, nextGoal, StringComparison.OrdinalIgnoreCase))
            {
                user.HealthProfile.HealthGoal = nextGoal;
                _unitOfWork.Context.HealthProfiles.Update(user.HealthProfile);
                changes.Add($"Chế độ ăn: {request.DietType.Trim()}");
            }
        }

        if (!string.IsNullOrWhiteSpace(request.Role) && actorLabel == RoleConstants.SuperAdmin)
        {
            var normalizedNextRole = RoleConstants.Normalize(request.Role);
            if (normalizedNextRole != targetRole)
            {
                if (targetRole == RoleConstants.SuperAdmin)
                {
                    var superAdminCount = await _unitOfWork.Context.Users
                        .CountAsync(u => u.Role == RoleConstants.SuperAdmin && u.Status == "active");
                    if (superAdminCount <= 1)
                    {
                        throw new InvalidOperationException("Hệ thống phải có ít nhất 1 tài khoản SuperAdmin hoạt động.");
                    }
                }
                changes.Add($"Vai trò: {targetRole} → {normalizedNextRole}");
                user.Role = normalizedNextRole;
                user.TokenVersion++;
            }
        }

        _unitOfWork.Users.Update(user);

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = actorId > 0 ? actorId : null,
            Action = "Cập nhật tài khoản",
            Target = user.Email,
            Details = changes.Count > 0
                ? $"[{actorLabel}] Cập nhật {user.Email}: {string.Join("; ", changes)}"
                : $"[{actorLabel}] Cập nhật thông tin tài khoản {user.Email}",
            LogType = "user_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();

        var aiCount = await _unitOfWork.Context.AiModelLogs.CountAsync(l => l.UserId == user.Id);
        return AuthService.MapUserToDto(user, null, aiCount);
    }

    private static string MapDietTypeToHealthGoal(string? dietType) => dietType?.Trim().ToLowerInvariant() switch
    {
        "vegan" => "loss",
        "lacto-ovo" or "ovo-lacto" => "gain",
        _ => "maintain"
    };

    public async Task<bool> LockUserAsync(string id, int actorId = 0, string? actorRole = null, string? reason = null)
    {
        var intId = ParseUserId(id);
        if (actorId > 0 && intId == actorId)
        {
            throw new InvalidOperationException("Không thể tự khóa tài khoản đang đăng nhập của chính bạn.");
        }

        var user = await _unitOfWork.Users.GetByIdAsync(intId);
        if (user == null) return false;

        var targetRole = RoleConstants.Normalize(user.Role);
        if (!string.IsNullOrWhiteSpace(actorRole))
        {
            var normalizedActor = RoleConstants.Normalize(actorRole);
            if (targetRole == RoleConstants.SuperAdmin)
            {
                throw new ForbiddenAccessException("Không được phép khóa tài khoản SuperAdmin.");
            }

            if (normalizedActor == RoleConstants.Mod)
            {
                if (targetRole != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod không có quyền khóa tài khoản quản trị hoặc Mod khác.");
                }
                if (!await HasModPermissionAsync("usr_write"))
                {
                    throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền khóa tài khoản (usr_write).");
                }
            }
        }

        user.Status = "locked";
        user.TokenVersion++;
        _unitOfWork.Users.Update(user);

        var actorLabel = !string.IsNullOrWhiteSpace(actorRole) ? RoleConstants.Normalize(actorRole) : RoleConstants.SuperAdmin;
        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = actorId > 0 ? actorId : null,
            Action = "Khóa tài khoản",
            Target = user.Email,
            Details = string.IsNullOrWhiteSpace(reason)
                ? $"[{actorLabel}] Khóa tài khoản {user.Email} ({targetRole})"
                : $"[{actorLabel}] Khóa tài khoản {user.Email} ({targetRole}) - Lý do: {reason}",
            LogType = "user_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<bool> UnlockUserAsync(string id, int actorId = 0, string? actorRole = null)
    {
        var intId = ParseUserId(id);
        var user = await _unitOfWork.Users.GetByIdAsync(intId);
        if (user == null) return false;

        var targetRole = RoleConstants.Normalize(user.Role);
        if (!string.IsNullOrWhiteSpace(actorRole))
        {
            var normalizedActor = RoleConstants.Normalize(actorRole);
            if (normalizedActor == RoleConstants.Mod)
            {
                if (targetRole != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod không có quyền mở khóa tài khoản quản trị hoặc Mod khác.");
                }
                if (!await HasModPermissionAsync("usr_write"))
                {
                    throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền thao tác tài khoản (usr_write).");
                }
            }
        }

        user.Status = "active";
        _unitOfWork.Users.Update(user);

        var actorLabel = !string.IsNullOrWhiteSpace(actorRole) ? RoleConstants.Normalize(actorRole) : RoleConstants.SuperAdmin;
        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = actorId > 0 ? actorId : null,
            Action = "Mở khóa tài khoản",
            Target = user.Email,
            Details = $"[{actorLabel}] Mở khóa tài khoản {user.Email} ({targetRole})",
            LogType = "user_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<bool> UpdateUserRoleAsync(string id, string role, int actorId = 0, string? actorRole = null)
    {
        var intId = ParseUserId(id);
        var user = await _unitOfWork.Users.GetByIdAsync(intId);
        if (user == null) return false;

        if (actorId > 0 && !string.IsNullOrWhiteSpace(actorRole))
        {
            var normalizedActor = RoleConstants.Normalize(actorRole);
            if (normalizedActor != RoleConstants.SuperAdmin)
            {
                throw new ForbiddenAccessException("Chỉ SuperAdmin mới có quyền phân quyền hoặc thay đổi vai trò tài khoản.");
            }
        }

        var normalizedTargetRole = RoleConstants.Normalize(role);
        if (RoleConstants.Normalize(user.Role) == RoleConstants.SuperAdmin && normalizedTargetRole != RoleConstants.SuperAdmin)
        {
            var superAdminCount = await _unitOfWork.Context.Users
                .CountAsync(u => u.Role == RoleConstants.SuperAdmin && u.Status == "active");
            if (superAdminCount <= 1)
            {
                throw new InvalidOperationException("Hệ thống phải có ít nhất 1 tài khoản SuperAdmin hoạt động.");
            }
        }

        var oldRole = user.Role;
        user.Role = normalizedTargetRole;
        user.TokenVersion++;
        _unitOfWork.Users.Update(user);

        if (actorId > 0)
        {
            await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
            {
                UserId = actorId,
                Action = "Cập nhật vai trò",
                Target = user.Email,
                Details = $"Đổi vai trò {user.Email} từ {oldRole} sang {normalizedTargetRole}",
                LogType = "user_management",
                CreatedAt = DateTime.UtcNow
            });
        }

        await _unitOfWork.CommitAsync();
        return true;
    }

    public async Task<bool> DeleteUserAsync(string id, int actorId = 0, string? actorRole = null)
    {
        var intId = ParseUserId(id);
        if (actorId > 0 && intId == actorId)
        {
            throw new InvalidOperationException("Không thể tự xóa tài khoản của chính bạn.");
        }

        var user = await _unitOfWork.Users.GetByIdAsync(intId);
        if (user == null) return false;

        var targetRole = RoleConstants.Normalize(user.Role);
        if (targetRole == RoleConstants.SuperAdmin)
        {
            throw new ForbiddenAccessException("Không được phép xóa tài khoản SuperAdmin.");
        }

        var actorLabel = !string.IsNullOrWhiteSpace(actorRole) ? RoleConstants.Normalize(actorRole) : RoleConstants.SuperAdmin;
        if (actorId > 0 && !string.IsNullOrWhiteSpace(actorRole))
        {
            if (actorLabel == RoleConstants.Mod)
            {
                if (targetRole != RoleConstants.User)
                {
                    throw new ForbiddenAccessException("Mod không có quyền xóa tài khoản quản trị hoặc Mod khác.");
                }
                if (!await HasModPermissionAsync("usr_write"))
                {
                    throw new ForbiddenAccessException("Tài khoản Mod chưa được cấp quyền xóa tài khoản người dùng (usr_write).");
                }
            }
            else if (actorLabel != RoleConstants.SuperAdmin)
            {
                throw new ForbiddenAccessException("Bạn không có quyền xóa tài khoản khỏi hệ thống.");
            }
        }

        var email = user.Email;
        user.TokenVersion++;
        _unitOfWork.Users.Delete(user);

        await _unitOfWork.Context.SystemLogs.AddAsync(new SystemLog
        {
            UserId = actorId > 0 ? actorId : null,
            Action = "Xóa tài khoản",
            Target = email,
            Details = $"[{actorLabel}] Xóa tài khoản {email} ({targetRole})",
            LogType = "user_management",
            CreatedAt = DateTime.UtcNow
        });

        await _unitOfWork.CommitAsync();
        return true;
    }

    private static int ParseUserId(string id)
    {
        if (int.TryParse(id, out var num)) return num;
        if (id.StartsWith("usr-", StringComparison.OrdinalIgnoreCase) && int.TryParse(id[4..], out var parsedNum))
        {
            return parsedNum;
        }
        return 0;
    }
}
