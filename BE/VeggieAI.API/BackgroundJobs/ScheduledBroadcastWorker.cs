using VeggieAI.Service.Services;

namespace VeggieAI.API.BackgroundJobs;

/// <summary>
/// Job nền: định kỳ gửi các BroadcastNotification có Status = "scheduled" đã tới ScheduledAt.
/// Chỉ điều phối (tạo scope + gọi service); nghiệp vụ nằm trong <see cref="IBroadcastNotificationService.DispatchDueScheduledAsync"/>.
/// Cấu hình: Broadcasts__DispatchIntervalSeconds (mặc định 60, tối thiểu 10), Broadcasts__DispatchEnabled (mặc định true).
/// </summary>
public sealed class ScheduledBroadcastWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ScheduledBroadcastWorker> _log;
    private readonly TimeSpan _interval;
    private readonly bool _enabled;

    public ScheduledBroadcastWorker(IServiceScopeFactory scopeFactory, IConfiguration config, ILogger<ScheduledBroadcastWorker> log)
    {
        _scopeFactory = scopeFactory;
        _log = log;
        _interval = TimeSpan.FromSeconds(Math.Max(10, config.GetValue("Broadcasts:DispatchIntervalSeconds", 60)));
        _enabled = config.GetValue("Broadcasts:DispatchEnabled", true);
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_enabled)
        {
            _log.LogInformation("ScheduledBroadcastWorker bị tắt (Broadcasts:DispatchEnabled = false).");
            return;
        }

        // Chờ một nhịp cho app khởi động xong (seed, migrate) rồi mới quét
        try { await Task.Delay(TimeSpan.FromSeconds(15), stoppingToken); }
        catch (OperationCanceledException) { return; }

        using var timer = new PeriodicTimer(_interval);
        do
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var service = scope.ServiceProvider.GetRequiredService<IBroadcastNotificationService>();
                var sent = await service.DispatchDueScheduledAsync(DateTime.UtcNow, ct: stoppingToken);
                if (sent > 0) _log.LogInformation("Đã gửi {Count} thông báo hẹn giờ.", sent);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                // Không để job chết vì lỗi tạm thời (mất kết nối DB...); lượt sau thử lại.
                _log.LogError(ex, "ScheduledBroadcastWorker lỗi trong lượt quét.");
            }
        }
        while (await WaitNextAsync(timer, stoppingToken));
    }

    private static async Task<bool> WaitNextAsync(PeriodicTimer timer, CancellationToken ct)
    {
        try { return await timer.WaitForNextTickAsync(ct); }
        catch (OperationCanceledException) { return false; }
    }
}
