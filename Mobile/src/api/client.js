import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const storage = Platform.OS === 'web'
  ? {
      getItemAsync: async key => globalThis.sessionStorage?.getItem(key) ?? null,
      setItemAsync: async (key, value) => { globalThis.sessionStorage?.setItem(key, value); },
      deleteItemAsync: async key => { globalThis.sessionStorage?.removeItem(key); },
    }
  : SecureStore;

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://veggieai-api.onrender.com/api').replace(/\/$/, '');
const SESSION_KEY = 'veggie_mobile_session';
const VERIFICATION_KEY = 'veggie_mobile_verification';
let session = null;
let sessionRevision = 0;
let onExpired = () => {};
let writes = Promise.resolve();
let verificationWrites = Promise.resolve();

export function setSessionExpiredHandler(handler) {
  onExpired = handler;
}

async function readStoredJson(key) {
  const value = await storage.getItemAsync(key);
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    await storage.deleteItemAsync(key).catch(() => {});
    return null;
  }
}

export async function restoreSession() {
  await writes;
  session = await readStoredJson(SESSION_KEY);
  if (!session) {
    // Migrate the original mobile app's stored session.
    const [token, user] = await Promise.all([
      storage.getItemAsync('veggie_token'), readStoredJson('veggie_user'),
    ]);
    if (token && user) {
      await saveSession({ token, user });
      await Promise.all(['veggie_token', 'veggie_user'].map(key => storage.deleteItemAsync(key)));
    }
  }
  return session;
}

export function saveSession(next) {
  const revision = ++sessionRevision;
  if (!next) session = null;
  const pending = writes.then(async () => {
    if (next) {
      await storage.setItemAsync(SESSION_KEY, JSON.stringify(next));
      if (sessionRevision === revision) session = next;
    } else {
      session = null;
      await Promise.all([SESSION_KEY, 'veggie_token', 'veggie_user'].map(key => storage.deleteItemAsync(key)));
    }
  });
  writes = pending.catch(() => {});
  return pending;
}

export async function restoreVerification() {
  await verificationWrites;
  return readStoredJson(VERIFICATION_KEY);
}

export function saveVerification(pending) {
  const write = verificationWrites.then(() => pending
    ? storage.setItemAsync(VERIFICATION_KEY, JSON.stringify(pending))
    : storage.deleteItemAsync(VERIFICATION_KEY));
  verificationWrites = write.catch(() => {});
  return write;
}

export function unwrap(value) {
  return value && typeof value === 'object' && 'data' in value ? value.data : value;
}

export function imgUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const path = value.trim();
  if (/^https?:\/\//i.test(path)) return path;
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return undefined;
  return API_BASE_URL.replace(/\/api$/i, '') + '/' + path.replace(/^\/+/, '');
}

function sendNativeForm(url, { method = 'POST', headers, body, signal }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('Yêu cầu đã hủy.'));
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open(method, url);
    Object.entries(headers).forEach(([key, value]) => xhr.setRequestHeader(key, value));
    xhr.onload = () => resolve({
      status: xhr.status,
      ok: xhr.status >= 200 && xhr.status < 300,
      headers: { get: name => xhr.getResponseHeader(name) },
      json: async () => JSON.parse(xhr.responseText),
    });
    xhr.onerror = () => reject(new TypeError('Không thể kết nối.'));
    xhr.onabort = () => reject(new Error('Yêu cầu đã hủy.'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    try {
      xhr.send(body);
    } catch (error) {
      signal.removeEventListener('abort', abort);
      reject(error);
    }
  });
}

export async function apiRequest(endpoint, options = {}) {
  const { timeout = 90000, signal, anonymous = false, ...request } = options;
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeout);
  const sentSession = anonymous ? null : session;
  try {
    const transportOptions = {
      ...request,
      headers: {
        ...(typeof request.body === 'string' && { 'Content-Type': 'application/json' }),
        ...(sentSession?.token && { Authorization: 'Bearer ' + sentSession.token }),
        ...request.headers,
      },
      signal: controller.signal,
    };
    // Expo SDK 58 fetch rejects React Native's URI-based FormData parts.
    const transport = Platform.OS !== 'web' && request.body instanceof FormData ? sendNativeForm : fetch;
    const response = await transport(API_BASE_URL + endpoint, transportOptions);
    if (response.status === 204) return null;
    if (response.status === 401 && sentSession?.token && session?.token === sentSession.token) {
      onExpired();
    }
    const data = response.headers.get('content-type')?.includes('json')
      ? await response.json().catch(() => null)
      : null;
    if (!response.ok || data?.success === false) {
      const fields = data?.errors && !Array.isArray(data.errors) ? Object.values(data.errors).flat() : [];
      const detail = data?.detail || fields.join('\n') || data?.message;
      const unsafe = typeof detail !== 'string' || !detail.trim() || detail.length > 450 ||
        /exception|stack trace|sqlstate|system\.|microsoft\.|^\s*<|^one or more validation|\/api\/|formdatapart|traceid/i.test(detail);
      const err = new Error(response.status >= 500 ? 'Dịch vụ đang gián đoạn. Bạn thử lại sau ít phút nhé.'
        : response.status === 401 && sentSession?.token ? 'Phiên đăng nhập đã hết hạn.'
        : !unsafe ? detail : 'Chưa thực hiện được thao tác này. Bạn thử lại nhé.');
      const retry = response.headers.get('Retry-After') || (Array.isArray(data?.errors) && data.errors.find(item => typeof item === 'string' && item.startsWith('retryAfterSeconds='))?.split('=')[1]);
      Object.assign(err, { status: response.status, data, retryAfterSeconds: Number(retry) || 0 });
      throw err;
    }
    if (data === null) throw new Error('Chưa đọc được kết quả. Bạn thử tải lại nhé.');
    return unwrap(data);
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new Error('Máy chủ phản hồi chậm. Bạn có thể thử lại.');
    if (error instanceof TypeError || (!error?.status && /^(fetch failed|network request failed|failed to fetch)\b/i.test(error?.message))) {
      throw new Error('Không thể kết nối. Kiểm tra mạng rồi thử lại.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function writeJson(endpoint, body, method = 'POST', options) {
  return apiRequest(endpoint, { ...options, method, body: JSON.stringify(body) });
}
