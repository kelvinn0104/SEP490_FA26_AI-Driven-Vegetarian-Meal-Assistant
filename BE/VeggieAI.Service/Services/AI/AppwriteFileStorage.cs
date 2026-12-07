using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using VeggieAI.Model.DTOs;

namespace VeggieAI.Service.Services.AI;

/// <summary>
/// Lưu file lên Appwrite Storage qua REST API, không cần NuGet package.
/// Cấu hình (appsettings.json hoặc biến môi trường trên Render):
///   Storage__Provider=appwrite
///   Storage__Appwrite__Endpoint    — mặc định https://cloud.appwrite.io/v1 (hoặc region endpoint như https://fra.cloud.appwrite.io/v1)
///   Storage__Appwrite__ProjectId   — Project ID trên Appwrite Console
///   Storage__Appwrite__BucketId    — Storage Bucket ID (cấp quyền Read cho Any hoặc bật SetPublicReadPermission)
///   Storage__Appwrite__ApiKey      — Server API Key có scope files.read và files.write
/// </summary>
public class AppwriteFileStorage : IFileStorage
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(3) };

    private readonly string _endpoint;
    private readonly string _projectId;
    private readonly string _bucketId;
    private readonly string _apiKey;
    private readonly bool _setPublicReadPermission;
    private readonly ILogger<AppwriteFileStorage> _log;

    public AppwriteFileStorage(IConfiguration config, ILogger<AppwriteFileStorage> log)
    {
        var rawEndpoint = (config["Storage:Appwrite:Endpoint"] ?? "https://cloud.appwrite.io/v1").Trim().TrimEnd('/');
        _endpoint = rawEndpoint.Length > 0 ? rawEndpoint : "https://cloud.appwrite.io/v1";
        _projectId = (config["Storage:Appwrite:ProjectId"] ?? "").Trim();
        _bucketId = (config["Storage:Appwrite:BucketId"] ?? "").Trim();
        _apiKey = (config["Storage:Appwrite:ApiKey"] ?? "").Trim();
        _setPublicReadPermission = bool.TryParse(config["Storage:Appwrite:SetPublicReadPermission"], out var pub) && pub;
        _log = log;

        if (!IsConfigured(config))
        {
            throw new InvalidOperationException(
                "Thiếu cấu hình Storage:Appwrite (Endpoint hợp lệ, ProjectId, BucketId, ApiKey).");
        }
    }

    public static bool IsConfigured(IConfiguration config)
    {
        var endpoint = (config["Storage:Appwrite:Endpoint"] ?? "https://cloud.appwrite.io/v1").Trim();
        return Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) &&
               (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) &&
               !string.IsNullOrWhiteSpace(config["Storage:Appwrite:ProjectId"]) &&
               !string.IsNullOrWhiteSpace(config["Storage:Appwrite:BucketId"]) &&
               !string.IsNullOrWhiteSpace(config["Storage:Appwrite:ApiKey"]);
    }

    public bool IsDurable => true;

    public async Task<string> SaveAsync(Stream content, string originalFileName, string folder, CancellationToken ct = default)
    {
        var ext = StorageFiles.SafeExtension(originalFileName);
        var safeFolder = StorageFiles.SafeFolder(folder);
        var fileId = Guid.NewGuid().ToString("N");
        var uploadName = $"{safeFolder}-{fileId}{ext}";

        byte[] bodyBytes;
        if (content is MemoryStream ms && ms.TryGetBuffer(out var seg) && ms.Position == 0)
        {
            bodyBytes = seg.Count == seg.Array!.Length && seg.Offset == 0 ? seg.Array : seg.ToArray();
        }
        else
        {
            using var buffer = new MemoryStream();
            await content.CopyToAsync(buffer, ct);
            bodyBytes = buffer.ToArray();
        }

        using var fileContent = new ByteArrayContent(bodyBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(ContentTypeOf(ext));

        using var form = new MultipartFormDataContent
        {
            { new StringContent(fileId), "fileId" },
            { fileContent, "file", uploadName },
        };

        if (_setPublicReadPermission)
        {
            form.Add(new StringContent("read(\"any\")"), "permissions[]");
        }

        var url = $"{_endpoint}/storage/buckets/{Uri.EscapeDataString(_bucketId)}/files";
        using var request = new HttpRequestMessage(HttpMethod.Post, url) { Content = form };
        request.Headers.TryAddWithoutValidation("X-Appwrite-Project", _projectId);
        request.Headers.TryAddWithoutValidation("X-Appwrite-Key", _apiKey);

        using var res = await Http.SendAsync(request, ct);
        var body = await res.Content.ReadAsStringAsync(ct);
        if (!res.IsSuccessStatusCode)
        {
            _log.LogError("Appwrite upload lỗi {Status}: {Body}", (int)res.StatusCode, body.Length > 500 ? body[..500] : body);
            throw new AppException("Không lưu được file lên Appwrite, vui lòng thử lại sau.", 502, "STORAGE_UNAVAILABLE");
        }

        var savedId = fileId;
        try
        {
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.TryGetProperty("$id", out var idEl) && !string.IsNullOrWhiteSpace(idEl.GetString()))
            {
                savedId = idEl.GetString()!;
            }
        }
        catch (JsonException) { }

        return $"{_endpoint}/storage/buckets/{Uri.EscapeDataString(_bucketId)}/files/{Uri.EscapeDataString(savedId)}/view?project={Uri.EscapeDataString(_projectId)}";
    }

    public async Task DeleteAsync(string? url, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(url)) return;
        var prefix = $"{_endpoint}/storage/buckets/{Uri.EscapeDataString(_bucketId)}/files/";
        if (!url.StartsWith(prefix, StringComparison.Ordinal)) return;

        var remainder = url[prefix.Length..];
        var slashIdx = remainder.IndexOf('/');
        var fileId = slashIdx >= 0 ? remainder[..slashIdx] : remainder.Split('?', '#')[0];
        if (string.IsNullOrWhiteSpace(fileId) || fileId.Contains("..", StringComparison.Ordinal)) return;

        try
        {
            var deleteUrl = $"{_endpoint}/storage/buckets/{Uri.EscapeDataString(_bucketId)}/files/{Uri.EscapeDataString(fileId)}";
            using var request = new HttpRequestMessage(HttpMethod.Delete, deleteUrl);
            request.Headers.TryAddWithoutValidation("X-Appwrite-Project", _projectId);
            request.Headers.TryAddWithoutValidation("X-Appwrite-Key", _apiKey);

            using var res = await Http.SendAsync(request, ct);
            if (!res.IsSuccessStatusCode && res.StatusCode != HttpStatusCode.NotFound)
            {
                _log.LogWarning("Appwrite xóa {FileId} lỗi {Status}", fileId, (int)res.StatusCode);
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _log.LogWarning(ex, "Không xóa được file {Url} trên Appwrite", url);
        }
    }

    private static string ContentTypeOf(string ext) => ext switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".heic" or ".heif" => "image/heic",
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".mov" => "video/quicktime",
        _ => "application/octet-stream"
    };
}
