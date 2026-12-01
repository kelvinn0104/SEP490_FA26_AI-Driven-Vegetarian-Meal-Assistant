import {
  API_BASE_URL,
  getAuthToken,
  setAuthToken,
  setStoredUser,
  unwrap,
} from "../api/client";
import { request } from "./api";

/**
 * Gửi tin nhắn chat qua endpoint SSE `/chat/sessions/{id}/messages/stream` để nhận từng bước AI đang làm.
 * BE gửi: `event: step` (ChatProgressDto) nhiều lần → `event: done` (ChatReplyDto) hoặc `event: error`.
 * Nếu BE chưa có endpoint stream (bản deploy cũ → 404/405),
 * tự gửi lại bằng POST `/chat/sessions/{id}/messages` như trước.
 */
export async function sendChatMessage(sessionId, content, { onStep, signal } = {}) {
  try {
    return await streamChat(sessionId, content, onStep, signal);
  } catch (error) {
    if (!error?.streamUnsupported) throw error;
    return request(`/chat/sessions/${sessionId}/messages`, { content }, undefined, signal);
  }
}

async function streamChat(sessionId, content, onStep, signal) {
  const controller = new AbortController();
  let timeout;
  let reader;
  const arm = () => {
    clearTimeout(timeout);
    // Hết 90s không có sự kiện mới → hủy (cùng giới hạn với request thường).
    timeout = setTimeout(() => controller.abort(), 90000);
  };
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  arm();
  const token = getAuthToken();
  try {
    const response = await fetch(
      `${API_BASE_URL.replace(/\/$/, "")}/chat/sessions/${sessionId}/messages/stream`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ content }),
        signal: controller.signal,
      },
    );
    const type = response.headers.get("content-type") || "";
    if (!response.ok) throw await httpError(response, type, token);
    if (!type.includes("text/event-stream") || !response.body) {
      if (type.includes("json")) {
        const reply = unwrap(await response.json());
        if (reply?.aiMessage) return reply;
      }
      throw new Error("Máy chủ chưa xác nhận được câu trả lời.");
    }

    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (!done) arm();
      buffer += decoder.decode(value, { stream: !done });
      buffer = buffer.replace(/\r\n/g, "\n").replace(done ? /\r/g : /\r(?!$)/g, "\n");
      let cut;
      while ((cut = buffer.indexOf("\n\n")) >= 0) {
        const raw = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        const event = parseEvent(raw);
        if (!event) continue;
        if (event.name === "step") onStep?.(event.data);
        else if (event.name === "done") return unwrap(event.data);
        else if (event.name === "error") {
          const error = new Error(
            event.data?.message || "Trợ lý đang gặp sự cố. Bạn có thể thử lại sau.",
          );
          error.status = event.data?.status;
          error.data = event.data;
          throw error;
        }
      }
      if (done) break;
    }
    throw new Error("Kết nối bị ngắt trước khi trợ lý trả lời xong. Bạn có thể thử lại.");
  } finally {
    reader?.cancel().catch(() => {});
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

function parseEvent(raw) {
  let name = "message";
  const data = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) name = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
  }
  if (!data.length) return null;
  try {
    return { name, data: JSON.parse(data.join("\n")) };
  } catch {
    return null;
  }
}

async function httpError(response, type, token) {
  const data = type.includes("json") ? await response.json().catch(() => null) : null;
  const error = new Error(
    data?.detail ||
      data?.message ||
      (data?.errors && typeof data.errors === "object" && !Array.isArray(data.errors)
        ? Object.values(data.errors).flat().join("\n")
        : null) ||
      data?.title ||
      "Dịch vụ tạm thời không khả dụng.",
  );
  error.status = response.status;
  error.data = data;
  // 404/405 không kèm ApiResponse của VeggieAI = BE cũ chưa có route stream → dùng endpoint cũ.
  error.streamUnsupported =
    (response.status === 404 || response.status === 405) && data?.success !== false;
  const retry = Number(response.headers.get("Retry-After"));
  if (Number.isFinite(retry) && retry > 0) error.retryAfterSeconds = retry;
  if (response.status === 401 && token) {
    setAuthToken(null);
    setStoredUser(null);
    window.dispatchEvent(new Event("veggie:session-expired"));
  }
  return error;
}
