import {
  API_BASE_URL,
  getAuthToken,
  setAuthToken,
  setStoredUser,
  unwrap,
} from "../api/client.js";
import { requestMessage } from "../api/feedback.js";

// User requests are isolated from the admin client. Mutations are never retried automatically.
export async function request(path, body, method, signal) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    path.includes("/generate") ? 300000 : 90000,
  );
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  const token = getAuthToken();
  const verb = method || (body === undefined ? "GET" : "POST");
  const multipart = body instanceof FormData;
  try {
    const response = await fetch(
      `${API_BASE_URL.replace(/\/$/, "")}/${path.replace(/^\//, "")}`,
      {
        method: verb,
        headers: {
          ...(body !== undefined && !multipart
            ? { "Content-Type": "application/json" }
            : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined
          ? {}
          : { body: multipart ? body : JSON.stringify(body) }),
        signal: controller.signal,
      },
    );
    if (response.status === 204) return null;
    const json = (response.headers.get("content-type") || "").includes("json");
    const data = json ? await response.json().catch(error => {
      if (error.name === "AbortError") throw error;
      return undefined;
    }) : undefined;
    if (!response.ok || data?.success === false) {
      const error = new Error(requestMessage(response.status, data, path, verb));
      error.status = response.status;
      error.data = data;
      const retryField = Array.isArray(data?.errors)
        ? data.errors.find(
            (v) => typeof v === "string" && v.startsWith("retryAfterSeconds="),
          )
        : null;
      const retry = Number(
        response.headers.get("Retry-After") || retryField?.split("=")[1],
      );
      if (Number.isFinite(retry) && retry > 0) error.retryAfterSeconds = retry;
      if (response.status === 401 && token && token === getAuthToken() && !/\/auth\/(login|refresh)\b/i.test(path)) {
        setAuthToken(null);
        setStoredUser(null);
        window.dispatchEvent(new Event("veggie:session-expired"));
      }
      throw error;
    }
    if (data === undefined) throw new Error(requestMessage(502, null, path, verb));
    return unwrap(data);
  } catch (error) {
    if (!signal?.aborted && (error.name === "AbortError" || error instanceof TypeError)) {
      const status = error.name === "AbortError" ? 408 : 0;
      throw Object.assign(new Error(requestMessage(status, null, path, verb)), { status });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
