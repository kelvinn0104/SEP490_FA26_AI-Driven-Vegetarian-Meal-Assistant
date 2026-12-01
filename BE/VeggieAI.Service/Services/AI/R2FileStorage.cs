using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using VeggieAI.Model.DTOs;

namespace VeggieAI.Service.Services.AI;

/// <summary>
/// Lưu file lên Cloudflare R2 (object storage tương thích S3, không tính phí băng thông tải ra).
/// Gọi thẳng S3 API bằng HttpClient + chữ ký AWS Signature V4, không cần NuGet package.
/// Cấu hình (biến môi trường trên Render):
///   Storage__Provider=r2
///   Storage__R2__AccountId        — Account ID trên dashboard Cloudflare
///   Storage__R2__AccessKeyId      — từ R2 API token (quyền Object Read &amp; Write cho bucket)
///   Storage__R2__SecretAccessKey
///   Storage__R2__Bucket           — tên bucket, ví dụ veggieai-media
///   Storage__R2__PublicBaseUrl    — URL công khai của bucket: https://pub-xxxx.r2.dev hoặc custom domain
///   Storage__R2__Prefix           — (tùy chọn) thư mục gốc trong bucket, mặc định "veggieai"
///   Storage__R2__Endpoint         — (tùy chọn) đổi endpoint S3, mặc định https://{AccountId}.r2.cloudflarestorage.com
/// </summary>
public class R2FileStorage : IFileStorage
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromMinutes(3) };

    private readonly string _accountId;
    private readonly string _accessKeyId;
    private readonly string _secretAccessKey;
    private readonly string _bucket;
    private readonly string _publicBaseUrl;
    private readonly string _prefix;
    private readonly string _endpoint;
    private readonly ILogger<R2FileStorage> _log;

    public R2FileStorage(IConfiguration config, ILogger<R2FileStorage> log)
    {
        _accountId = (config["Storage:R2:AccountId"] ?? "").Trim();
        _accessKeyId = (config["Storage:R2:AccessKeyId"] ?? "").Trim();
        _secretAccessKey = (config["Storage:R2:SecretAccessKey"] ?? "").Trim();
        _bucket = (config["Storage:R2:Bucket"] ?? "").Trim();
        _publicBaseUrl = (config["Storage:R2:PublicBaseUrl"] ?? "").Trim().TrimEnd('/');
        _prefix = StorageFiles.SafeFolder(config["Storage:R2:Prefix"] ?? "veggieai");
        var endpoint = (config["Storage:R2:Endpoint"] ?? "").Trim().TrimEnd('/');
        _endpoint = endpoint.Length > 0 ? endpoint : $"https://{_accountId}.r2.cloudflarestorage.com";
        _log = log;
        if (!IsConfigured(config))
            throw new InvalidOperationException(
                "Thiếu cấu hình Storage:R2 (AccountId, AccessKeyId, SecretAccessKey, Bucket, PublicBaseUrl https).");
    }

    public static bool IsConfigured(IConfiguration config) =>
        !string.IsNullOrWhiteSpace(config["Storage:R2:AccountId"]) &&
        !string.IsNullOrWhiteSpace(config["Storage:R2:AccessKeyId"]) &&
        !string.IsNullOrWhiteSpace(config["Storage:R2:SecretAccessKey"]) &&
        !string.IsNullOrWhiteSpace(config["Storage:R2:Bucket"]) &&
        Uri.TryCreate(config["Storage:R2:PublicBaseUrl"]?.Trim(), UriKind.Absolute, out var u) && u.Scheme == Uri.UriSchemeHttps;

    public bool IsDurable => true;

    public async Task<string> SaveAsync(Stream content, string originalFileName, string folder, CancellationToken ct = default)
    {
        var ext = StorageFiles.SafeExtension(originalFileName);
        var key = $"{_prefix}/{StorageFiles.SafeFolder(folder)}/{DateTime.UtcNow:yyyyMM}/{Guid.NewGuid():N}{ext}";

        // Chữ ký V4 cần SHA-256 của body → đọc vào bộ nhớ (file đã bị giới hạn ≤ 55 MB ở controller).
        byte[] body;
        if (content is MemoryStream ms && ms.TryGetBuffer(out var seg) && ms.Position == 0)
            body = seg.Count == seg.Array!.Length && seg.Offset == 0 ? seg.Array : seg.ToArray();
        else
        {
            using var buffer = new MemoryStream();
            await content.CopyToAsync(buffer, ct);
            body = buffer.ToArray();
        }

        using var request = new HttpRequestMessage(HttpMethod.Put, $"{_endpoint}/{_bucket}/{EncodeKey(key)}")
        {
            Content = new ByteArrayContent(body),
        };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(ContentTypeOf(ext));
        // Tên file là GUID nên nội dung không bao giờ đổi → cho trình duyệt/CDN cache lâu.
        request.Headers.TryAddWithoutValidation("Cache-Control", "public, max-age=31536000, immutable");
        Sign(request, body, DateTime.UtcNow, ContentTypeOf(ext));

        using var res = await Http.SendAsync(request, ct);
        if (!res.IsSuccessStatusCode)
        {
            var text = await res.Content.ReadAsStringAsync(ct);
            _log.LogError("R2 upload lỗi {Status}: {Body}", (int)res.StatusCode, text.Length > 500 ? text[..500] : text);
            throw new AppException("Không lưu được file, vui lòng thử lại sau.", 502, "STORAGE_UNAVAILABLE");
        }
        return $"{_publicBaseUrl}/{EncodeKey(key)}";
    }

    public async Task DeleteAsync(string? url, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(url) || !url.StartsWith(_publicBaseUrl + "/", StringComparison.Ordinal)) return;
        var key = Uri.UnescapeDataString(url[(_publicBaseUrl.Length + 1)..].Split('?', '#')[0]);
        // Chỉ xóa object do app tạo (nằm trong Prefix), không cho URL lạ xóa file khác trong bucket.
        if (!key.StartsWith(_prefix + "/", StringComparison.Ordinal) || key.Contains("..", StringComparison.Ordinal)) return;
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Delete, $"{_endpoint}/{_bucket}/{EncodeKey(key)}");
            Sign(request, [], DateTime.UtcNow, null);
            using var res = await Http.SendAsync(request, ct);
            if (!res.IsSuccessStatusCode && res.StatusCode != System.Net.HttpStatusCode.NotFound)
                _log.LogWarning("R2 xóa {Key} lỗi {Status}", key, (int)res.StatusCode);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _log.LogWarning(ex, "Không xóa được file {Url} trên R2", url);
        }
    }

    private void Sign(HttpRequestMessage request, byte[] body, DateTime utcNow, string? contentType)
    {
        var payloadHash = Hex(SHA256.HashData(body));
        var amzDate = utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var headers = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["host"] = request.RequestUri!.IsDefaultPort ? request.RequestUri.Host : request.RequestUri.Authority,
            ["x-amz-content-sha256"] = payloadHash,
            ["x-amz-date"] = amzDate,
        };
        if (contentType is not null) headers["content-type"] = contentType;
        // Cache-Control không ký: HttpClient có thể chuẩn hóa lại giá trị khi gửi, ký vào sẽ lệch chữ ký.

        var authorization = SigV4.Authorization(request.Method.Method, request.RequestUri.AbsolutePath, "",
            headers, payloadHash, utcNow, "auto", "s3", _accessKeyId, _secretAccessKey);
        request.Headers.TryAddWithoutValidation("x-amz-content-sha256", payloadHash);
        request.Headers.TryAddWithoutValidation("x-amz-date", amzDate);
        request.Headers.TryAddWithoutValidation("Authorization", authorization);
    }

    /// <summary>Mã hóa từng đoạn của key theo quy tắc URI của S3 (giữ dấu /).</summary>
    private static string EncodeKey(string key) => string.Join('/', key.Split('/').Select(SigV4.UriEncode));

    private static string Hex(byte[] bytes) => Convert.ToHexString(bytes).ToLowerInvariant();

    private static string ContentTypeOf(string ext) => ext switch
    {
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".gif" => "image/gif",
        ".heic" => "image/heic",
        ".heif" => "image/heif",
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".mov" => "video/quicktime",
        _ => "image/jpeg",
    };
}

/// <summary>AWS Signature Version 4 (dùng cho S3 / Cloudflare R2). Tách riêng để kiểm thử bằng bộ test vector của AWS.</summary>
public static class SigV4
{
    public static string Authorization(string method, string canonicalUri, string canonicalQuery,
        IReadOnlyDictionary<string, string> headers, string payloadHash, DateTime utcNow,
        string region, string service, string accessKeyId, string secretAccessKey)
    {
        var date = utcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var amzDate = utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var sorted = headers.Select(h => (Name: h.Key.ToLowerInvariant(), Value: h.Value.Trim()))
            .OrderBy(h => h.Name, StringComparer.Ordinal).ToList();
        var canonicalHeaders = string.Concat(sorted.Select(h => $"{h.Name}:{h.Value}\n"));
        var signedHeaders = string.Join(';', sorted.Select(h => h.Name));
        var canonicalRequest = $"{method}\n{canonicalUri}\n{canonicalQuery}\n{canonicalHeaders}\n{signedHeaders}\n{payloadHash}";

        var scope = $"{date}/{region}/{service}/aws4_request";
        var stringToSign = $"AWS4-HMAC-SHA256\n{amzDate}\n{scope}\n{Hex(SHA256.HashData(Encoding.UTF8.GetBytes(canonicalRequest)))}";

        var kDate = Hmac(Encoding.UTF8.GetBytes("AWS4" + secretAccessKey), date);
        var kRegion = Hmac(kDate, region);
        var kService = Hmac(kRegion, service);
        var kSigning = Hmac(kService, "aws4_request");
        var signature = Hex(Hmac(kSigning, stringToSign));
        return $"AWS4-HMAC-SHA256 Credential={accessKeyId}/{scope}, SignedHeaders={signedHeaders}, Signature={signature}";
    }

    /// <summary>URI-encode theo chuẩn AWS: giữ A-Z a-z 0-9 - _ . ~, còn lại %XX (UTF-8, chữ hoa).</summary>
    public static string UriEncode(string segment)
    {
        var sb = new StringBuilder();
        foreach (var b in Encoding.UTF8.GetBytes(segment))
        {
            var c = (char)b;
            if (c is >= 'A' and <= 'Z' or >= 'a' and <= 'z' or >= '0' and <= '9' or '-' or '_' or '.' or '~') sb.Append(c);
            else sb.Append('%').Append(b.ToString("X2", CultureInfo.InvariantCulture));
        }
        return sb.ToString();
    }

    private static byte[] Hmac(byte[] key, string data) => HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(data));

    private static string Hex(byte[] bytes) => Convert.ToHexString(bytes).ToLowerInvariant();
}
