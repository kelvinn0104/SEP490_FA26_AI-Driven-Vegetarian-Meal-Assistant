using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using VeggieAI.Model.Constants;
using VeggieAI.Model.DTOs;
using VeggieAI.Service.Services;

namespace VeggieAI.API.Controllers;

/// <summary>Cấu hình hệ thống (bảng SystemSetting). Chỉ SuperAdmin.</summary>
[Route("api/system-settings")]
[Authorize(Policy = RoleConstants.SuperAdminOnlyPolicy)]
public class SystemSettingsController : ApiControllerBase
{
    private readonly ISystemSettingService _settingService;

    public SystemSettingsController(ISystemSettingService settingService)
    {
        _settingService = settingService;
    }

    /// <summary>Danh sách cấu hình, lọc theo key/value/description.</summary>
    [HttpGet]
    public async Task<ActionResult<ApiResponse<List<SystemSettingDto>>>> GetSettings([FromQuery] string? search, CancellationToken ct)
    {
        var result = await _settingService.GetSettingsAsync(search, ct);
        return Ok(ApiResponse<List<SystemSettingDto>>.Ok(result));
    }

    /// <summary>Tạo mới hoặc cập nhật theo key.</summary>
    [HttpPost]
    public async Task<ActionResult<ApiResponse<SystemSettingDto>>> SaveSetting([FromBody] SaveSystemSettingRequest request, CancellationToken ct)
    {
        var result = await _settingService.SaveSettingAsync(request, GetRequiredUserId(), ct);
        return Ok(ApiResponse<SystemSettingDto>.Ok(result, "Lưu cấu hình hệ thống thành công"));
    }

    [HttpDelete("{key}")]
    public async Task<ActionResult<ApiResponse<bool>>> DeleteSetting(string key, CancellationToken ct)
    {
        await _settingService.DeleteSettingAsync(key, GetRequiredUserId(), ct);
        return Ok(ApiResponse<bool>.Ok(true, "Đã xóa cấu hình hệ thống"));
    }
}
