/**
 * VeggieAI API Client
 * Enterprise-grade HTTP Client connecting to ASP.NET Core Backend
 */

export const API_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
  'https://veggieai-api.onrender.com/api';

// Resolve image path to absolute backend URL
export const imgUrl = (path) => {
  if (!path) return undefined;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;

  const host = API_BASE_URL.startsWith('http')
    ? API_BASE_URL.replace(/\/api\/?$/, '')
    : (typeof window !== 'undefined' ? window.location.origin : '');

  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${host}${cleanPath}`;
};

/**
 * URL ảnh công thức: BE trả `/uploads/...` (file upload) hoặc URL tuyệt đối (seed).
 * Đường dẫn tương đối phải ghép với domain BE, không phải domain FE.
 */
export const recipeImageUrl = (path, fallback) => {
  if (!path) return fallback;
  const p = String(path).trim();
  if (!p) return fallback;
  if (p.startsWith('http://') || p.startsWith('https://') || p.startsWith('data:')) return p;
  if (p.startsWith('/') || p.startsWith('uploads/')) return imgUrl(p);
  return imgUrl(`/uploads/${p}`);
};

// Token storage (compliant with both 'token' and 'veggie_token')
export const getAuthToken = () => {
  return localStorage.getItem('token') || localStorage.getItem('veggie_token') || '';
};

export const setAuthToken = (token) => {
  if (token) {
    localStorage.setItem('token', token);
    localStorage.setItem('veggie_token', token);
  } else {
    localStorage.removeItem('token');
    localStorage.removeItem('veggie_token');
  }
};

export const getStoredUser = () => {
  try {
    const raw = localStorage.getItem('veggie_user') || localStorage.getItem('veggieai_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setStoredUser = (user) => {
  if (user) {
    const serialized = JSON.stringify(user);
    localStorage.setItem('veggie_user', serialized);
    localStorage.setItem('veggieai_user', serialized);
  } else {
    localStorage.removeItem('veggie_user');
    localStorage.removeItem('veggieai_user');
  }
};

export const clearAuthStorage = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('veggie_token');
  localStorage.removeItem('veggie_user');
  localStorage.removeItem('veggieai_user');
  localStorage.removeItem('veggieai_active_tab');
  localStorage.removeItem('veggie_user_profile');
  localStorage.removeItem('veggie_weekly_plan');
};

/**
 * Unwrap backend response helper.
 */
export function unwrap(res) {
  if (res === null || res === undefined) return null;
  if (typeof res === 'object') {
    if ('data' in res && ('success' in res || 'message' in res)) {
      return res.data;
    }
  }
  return res;
}

/**
 * Core API Request function with auto JWT, timeout, multipart handling & error normalization
 */
export async function apiRequest(endpoint, options = {}) {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${cleanEndpoint}`;
  const token = getAuthToken();

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  // Configure timeout controller (150 seconds default for AI operations & cold starts)
  const timeoutMs = options.timeout || 150000;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });

    clearTimeout(timeoutId);

    if (response.status === 204) {
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    const rawText = await response.text();
    let data = null;
    if (
      (contentType.includes('application/json') || contentType.includes('application/problem+json')) &&
      rawText.trim().length > 0
    ) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = rawText;
      }
    } else {
      data = rawText || null;
    }

    if (!response.ok) {
      const normalizedPath = cleanEndpoint.toLowerCase();
      const isAuthEndpoint =
        normalizedPath.startsWith('/auth/login') || normalizedPath.startsWith('/auth/refresh');

      if (response.status === 401 && token && !isAuthEndpoint) {
        clearAuthStorage();
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('veggie:session-expired'));
        }
      }

      // Format error message from ProblemDetails or ASP.NET ApiResponse
      let errorMessage = 'Lỗi máy chủ';
      let errorCode = undefined;

      if (data && typeof data === 'object') {
        errorCode = Array.isArray(data.errors)
          ? data.errors[0]
          : data.errorCode || data.code;

        if (data.detail) {
          errorMessage = data.detail;
        } else if (data.errors && !Array.isArray(data.errors) && typeof data.errors === 'object') {
          const fieldMsgs = Object.values(data.errors).flat().filter(Boolean).join('\n');
          errorMessage = fieldMsgs || data.message || data.title || errorMessage;
        } else if (data.message) {
          errorMessage = data.message;
        } else if (Array.isArray(data.errors) && data.errors.length > 0) {
          errorMessage = data.errors.filter(Boolean).join('\n');
        } else if (data.title) {
          errorMessage = data.title;
        }
      } else if (typeof data === 'string' && data.length > 0) {
        errorMessage = data;
      }

      const error = new Error(errorMessage);
      error.status = response.status;
      error.data = data;
      if (errorCode) error.code = errorCode;
      throw error;
    }

    return data;
  } catch (err) {
    clearTimeout(timeoutId);
    if (err.name === 'AbortError') {
      const timeoutSec = Math.round(timeoutMs / 1000);
      const timeoutErr = new Error(
        `Quá thời gian phản hồi từ máy chủ (${timeoutSec}s). Hệ thống AI đang xử lý khối lượng lớn hoặc máy chủ khởi động chậm, vui lòng thử lại.`
      );
      timeoutErr.status = 408;
      throw timeoutErr;
    }
    throw err;
  }
}

export default {
  API_BASE_URL,
  imgUrl,
  recipeImageUrl,
  getAuthToken,
  setAuthToken,
  getStoredUser,
  setStoredUser,
  clearAuthStorage,
  unwrap,
  apiRequest,
};
