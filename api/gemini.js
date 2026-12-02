// Trạm trung chuyển Gemini API, chạy trên Vercel (serverless function, vùng mặc định iad1 - Washington, Mỹ).
//
// Vì sao cần: Google chặn Gemini API khi gọi từ IP đi ra của Render Singapore
// (74.220.52.0/24, 74.220.60.0/24 - "singapore-egress.render.com"): lỗi 400 FAILED_PRECONDITION
// "User location is not supported for the API use". BE (GeminiProvider) tự chuyển sang gọi qua đây
// khi gặp lỗi đó, nên không phải đổi region hay tạo lại service Render.
//
// Chỉ cho phép đúng các đường dẫn Gemini mà BE dùng. API key do BE gửi trong header x-goog-api-key,
// trạm này không lưu key nào.
// URL: /api/gemini/v1beta/models/{model}:generateContent  (rewrite trong vercel.json → /api/gemini?path=...)

const ALLOWED = /^v1beta\/models(?:\/[A-Za-z0-9._-]+:(?:generateContent|countTokens))?$/;
const UPSTREAM = "https://generativelanguage.googleapis.com/";

module.exports = async (req, res) => {
  const path = String(req.query.path || "").replace(/^\/+/, "");
  if (!ALLOWED.test(path)) {
    res.status(404).json({ error: { code: 404, message: "Not found" } });
    return;
  }
  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ error: { code: 405, message: "Method not allowed" } });
    return;
  }
  const key = req.headers["x-goog-api-key"];
  if (!key) {
    res.status(401).json({ error: { code: 401, message: "Missing x-goog-api-key" } });
    return;
  }

  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(req.query)) {
    if (name === "path" || name === "key") continue;
    params.append(name, Array.isArray(value) ? value[0] : String(value));
  }
  const query = params.toString();
  const url = UPSTREAM + path + (query ? `?${query}` : "");
  const body = req.method === "POST"
    ? (typeof req.body === "string" ? req.body : JSON.stringify(req.body ?? {}))
    : undefined;

  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers: { "content-type": "application/json", "x-goog-api-key": String(key) },
      body,
      // Vercel Hobby giới hạn 60 giây/lần chạy → dừng trước để trả lỗi rõ ràng.
      signal: AbortSignal.timeout(58000),
    });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader("content-type", upstream.headers.get("content-type") || "application/json");
    res.setHeader("cache-control", "no-store");
    res.send(text);
  } catch (error) {
    const timeout = error && (error.name === "TimeoutError" || error.name === "AbortError");
    res.status(timeout ? 504 : 502).json({
      error: { code: timeout ? 504 : 502, message: timeout ? "Gemini proxy timeout" : "Gemini proxy error" },
    });
  }
};
