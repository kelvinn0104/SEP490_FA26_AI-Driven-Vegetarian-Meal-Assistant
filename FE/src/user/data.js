import { displayMessage } from "../api/feedback.js";

export function listOf(value) {
  return Array.isArray(value)
    ? value
    : Array.isArray(value?.items)
      ? value.items
      : [];
}
export function publishedRecipes(value) {
  return listOf(value).filter((recipe) => recipe?.id && recipe.title &&
    (!recipe.status || String(recipe.status).toLowerCase() === "published") && !isTestContent(recipe));
}
export function amount(value, factor = 1) {
  return value == null || value === "" || !Number.isFinite(Number(value))
    ? "—"
    : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(
        Number(value) * factor,
      );
}
export function safeImage(value) {
  if (!value) return undefined;
  try {
    const apiOrigin = new URL(
      import.meta.env?.VITE_API_URL || "https://veggieai-api.onrender.com",
      globalThis.location?.origin,
    ).origin;
    const url = new URL(value, apiOrigin);
    return ["https:", "http:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
export function userError(error) {
  if (error?.status === 404 || error?.status === 405)
    return "Nội dung này không còn hoặc chưa sẵn sàng.";
  if (error?.name === "AbortError") return "Kết nối bị gián đoạn. Hãy kiểm tra lại trước khi tiếp tục.";
  if (error instanceof TypeError) return "Không thể kết nối. Kiểm tra mạng rồi thử lại.";
  return displayMessage(error?.message, "Chưa thể hoàn tất thao tác. Vui lòng thử lại sau.");
}
export function validatePhoto(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    return "Chọn ảnh JPG, PNG hoặc WebP.";
  if (file.size > 8 * 1024 * 1024) return "Ảnh tối đa 8 MB.";
  return "";
}
export function statusLabel(value) {
  return (
    {
      draft: "Bản nháp",
      active: "Đang dùng",
      completed: "Đã hoàn thành",
      cancelled: "Đã hủy",
      pending: "Chờ duyệt",
      pending_verification: "Chờ duyệt",
      published: "Đã đăng",
      flagged: "Đang xem xét",
      removed: "Đã gỡ",
      hidden: "Đã ẩn",
    }[value] || "Chưa rõ trạng thái"
  );
}
export function categoryLabel(value) {
  return (
    {
      Dessert: "Món tráng miệng",
      Soup: "Súp",
      "Main dish": "Món chính",
      Breakfast: "Bữa sáng",
    }[value] || value
  );
}
export function isTestContent(item) {
  return /\((?:dummy|demo|test)\)|\[(?:dummy|demo|test)\]|(?:^|[\/_-])dummy(?:[-_.\/]|$)/i.test(
    [item?.title, item?.mediaUrl].filter(Boolean).join(" "),
  );
}
/** Nhãn trạng thái bài viết: phân biệt "bị từ chối" / "cần chỉnh sửa" theo quyết định của người duyệt. */
export function postStatusLabel(post) {
  const decision = post?.moderation?.decision;
  if (post?.status === "removed" && decision === "rejected") return "Bị từ chối";
  if (post?.status === "pending" && decision === "revision")
    return "Cần chỉnh sửa";
  return statusLabel(post?.status);
}
export function isUnavailableChat(text) {
  if (typeof text !== "string" || !text.trim()) return true;
  if (/^\s*(?:<(!doctype|html)|(?:HTTP(?:\/\d(?:\.\d)?)?\s+)?5\d\d\s+(?:internal|bad gateway|service unavailable)|(?:System|Npgsql|Microsoft)\.[\w.]+Exception|(?:Gemini|OpenAI|API)\s+(?:error|exception)\b|failed to fetch|internal server error|SQLSTATE\b)|\b(?:stackTrace|traceId)"\s*:/i.test(text)) return true;
  return [
    "Xin lỗi, trợ lý AI đang bận. Bạn vui lòng thử lại sau ít phút.",
    "Trợ lý AI chưa được cấu hình (thiếu API key). Vui lòng liên hệ quản trị viên.",
    "...",
  ].includes(text?.trim());
}

export function vietnamDate(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function mealsForDate(plan, date, logs) {
  const recorded = new Set(
    (logs || [])
      .filter((log) => log.planItemId != null)
      .map((log) => String(log.planItemId)),
  );
  const order = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
  return (plan?.days?.find((day) => day.date === date)?.meals || [])
    .filter((meal) => !isTestContent({ title: meal.recipeTitle }))
    .map((meal) => ({ ...meal, recorded: recorded.has(String(meal.id)) }))
    .sort((a, b) => (order[a.mealType] ?? 4) - (order[b.mealType] ?? 4));
}

export function nutrientProgress(value, target) {
  if (
    value == null ||
    value === "" ||
    target == null ||
    target === "" ||
    !Number.isFinite(Number(value)) ||
    !Number.isFinite(Number(target)) ||
    Number(target) <= 0 ||
    Number(value) < 0
  )
    return null;
  return Math.max(0, Math.min(100, (Number(value) / Number(target)) * 100));
}

export const mealLabels = {
  breakfast: "Bữa sáng",
  lunch: "Bữa trưa",
  dinner: "Bữa tối",
  snack: "Bữa phụ",
};

/** Tách mục "Video tham khảo:" khỏi hướng dẫn nấu để hiển thị thẻ video bấm mở được thay vì URL thô. */
export function splitRecipeInstructions(raw = "") {
  const text = String(raw || "").trim();
  if (!text) return { steps: "", videos: [] };
  const idx = text.search(/\n?\s*Video tham khảo\s*:?/i);
  if (idx === -1) return { steps: text, videos: [] };
  const steps = text.slice(0, idx).trim();
  const tail = text.slice(idx);
  const videos = [];
  const seen = new Set();
  for (const line of tail.split(/\r?\n/)) {
    const match = line.match(/(https:\/\/(?:www\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})[^\s)]*)/i);
    if (!match) continue;
    const url = match[1].replace(/[.,;]+$/, "");
    const youtubeId = match[2];
    if (seen.has(youtubeId)) continue;
    seen.add(youtubeId);
    const label = line
      .slice(0, match.index)
      .replace(/^[\s\-*•]+/, "")
      .replace(/:\s*$/, "")
      .trim();
    videos.push({
      title: label || "Video hướng dẫn nấu món này",
      url,
      youtubeId,
    });
  }
  return { steps: steps || text, videos };
}
