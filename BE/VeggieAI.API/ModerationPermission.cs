using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using VeggieAI.Model.Constants;
using VeggieAI.Service.Services;

namespace VeggieAI.API;

public sealed record ModerationPermission(bool ApprovalRequired) : IAuthorizationRequirement
{
    public const string QueuePolicy = "ModerationQueue";
    public const string ApprovalPolicy = "ModerationApproval";
}

public sealed class ModerationPermissionHandler(IRoleService roles) : AuthorizationHandler<ModerationPermission>
{
    protected override async Task HandleRequirementAsync(
        AuthorizationHandlerContext context, ModerationPermission requirement)
    {
        if (context.User.Identity?.IsAuthenticated != true) return;

        var role = RoleConstants.Normalize(context.User.FindFirstValue(ClaimTypes.Role));
        if (role == RoleConstants.SuperAdmin)
        {
            context.Succeed(requirement);
            return;
        }

        if (role != RoleConstants.Mod) return;

        var permissions = await roles.GetPermissionsByRoleAsync(role);
        if (permissions.Contains("content_approve") ||
            (!requirement.ApprovalRequired && permissions.Contains("content_delete")))
        {
            context.Succeed(requirement);
        }
    }
}
