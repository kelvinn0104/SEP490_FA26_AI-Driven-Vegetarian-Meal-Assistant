// Error details stay on the error object for control flow. Only reviewed copy reaches the UI.
const messages = {
  400: "Kiểm tra lại thông tin đã nhập rồi thử lại.",
  401: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  403: "Bạn không có quyền thực hiện thao tác này.",
  404: "Nội dung này không còn hoặc chưa sẵn sàng.",
  405: "Tính năng này hiện chưa sẵn sàng.",
  409: "Dữ liệu đã thay đổi. Tải lại để kiểm tra trước khi tiếp tục.",
  413: "Tệp quá lớn. Hãy chọn tệp nhỏ hơn.",
  415: "Định dạng tệp chưa được hỗ trợ. Hãy chọn tệp khác.",
  422: "Kiểm tra lại thông tin đã nhập rồi thử lại.",
  429: "Bạn thao tác quá nhanh. Vui lòng đợi một chút rồi thử lại.",
};

export function requestMessage(status, data, path = "", method = "GET") {
  const write = !/^(GET|HEAD)$/i.test(method);
  const login = /\/auth\/login\b/i.test(path);
  if (status === 408 || status === 504 || status >= 500 || !status) {
    if (write && !login)
      return "Chưa xác nhận được kết quả. Hãy kiểm tra lại trước khi gửi lần nữa.";
    if (!status) return "Không thể kết nối. Kiểm tra mạng rồi thử lại.";
    return "Tạm thời chưa thể kết nối với VeggieAI. Vui lòng thử lại sau ít phút.";
  }
  const text = typeof data?.message === "string" ? data.message : "";
  const code = data?.errorCode || data?.code || data?.errors?.[0];
  if (status === 401 && login) return "Email hoặc mật khẩu chưa đúng.";
  if (status === 401 && text === "Phiên đăng nhập đã hết hạn.") return text;
  if (status === 429 && /^Vui lòng chờ \d{1,6} giây\.$/.test(text)) return text;
  if (status === 429 && code === "CHAT_DAILY_LIMIT" && text) return text;
  if (status === 403 && (code === "EMAIL_NOT_VERIFIED" || /chưa xác thực/i.test(text)))
    return "Email chưa xác thực. Hãy nhập mã đã gửi đến email.";
  if (status === 403 && /bị khóa|đã khóa/i.test(text)) return "Tài khoản đã bị khóa. Hãy liên hệ quản trị viên.";
  if (status === 400 || status === 409 || status === 422) {
    if (/email/i.test(text) && /đã (được |tồn tại|sử dụng|đăng ký)/i.test(text))
      return "Email đã được sử dụng. Hãy đăng nhập hoặc chọn email khác.";
    if (/OTP|mã xác (nhận|thực)/i.test(text) || /verify-email|verify-code/i.test(path))
      return "Mã xác thực sai hoặc đã hết hạn. Kiểm tra mã mới nhất hoặc yêu cầu mã khác.";
    if (/dị ứng|RECIPE_NOT_ELIGIBLE/i.test(text + code))
      return "Món này chưa phù hợp với hồ sơ của bạn. Hãy kiểm tra dị ứng và chọn món khác.";
    if (/chưa đủ món/i.test(text)) return "Chưa đủ món phù hợp. Hãy chọn ít bữa hơn.";
    if (/hồ sơ sức khỏe/i.test(text)) return "Hãy hoàn thành hồ sơ sức khỏe trước khi tiếp tục.";
    if (/đã ghi/i.test(text)) return "Bữa ăn đã được ghi nhận. Hãy kiểm tra Nhật ký.";
    if (/trùng|đã tồn tại/i.test(text)) return "Thông tin này đã tồn tại. Hãy kiểm tra trước khi lưu.";
    if (/đang được sử dụng|tham chiếu/i.test(text)) return "Mục này đang được sử dụng. Hãy gỡ liên kết trước khi xóa.";
  }
  return messages[status] || "Chưa thể hoàn tất thao tác. Vui lòng thử lại sau.";
}

export function displayMessage(value, fallback) {
  if (typeof value !== "string" || !value.trim() || value.length > 480 ||
      /[{}]|<[!a-z/]|https?:\/\/|[a-z]:\\|(?:system|microsoft|npgsql|postgres|sqlstate|exception|stacktrace|traceid|apikey|access_token|bearer|localhost|undefined|networkerror|syntaxerror|fetch failed|failed to fetch|internal server|request failed|invalid json|bad gateway|status code|application\/json)|\b(?:api|http|sql|jwt|error)\b/i.test(value) ||
      !/[À-ỹ]/u.test(value)) return fallback;
  return value;
}
