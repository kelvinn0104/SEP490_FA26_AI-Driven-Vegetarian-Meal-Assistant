import { allowedIngredient } from '../../styles/content.mjs';

export function photoError(photo) {
  if (!photo?.uri || photo.fileSize === 0 || (photo.mimeType && !/^image\/(jpeg|png|webp|heic|heif)$/i.test(photo.mimeType))) {
    return 'Chọn ảnh định dạng JPG, PNG, WebP hoặc HEIC.';
  }
  return photo.fileSize > 8 * 1024 * 1024 ? 'Ảnh tối đa 8 MB. Hãy chọn ảnh nhỏ hơn.' : '';
}

export function scanChoices(result) {
  const seen = new Set();
  return (Array.isArray(result?.detectedItems) ? result.detectedItems : []).filter(item => {
    if (!item || !allowedIngredient(item) || !(item.ingredientId > 0) ||
      !(item.nameVi || item.name)?.trim() || seen.has(item.ingredientId)) return false;
    seen.add(item.ingredientId);
    return true;
  });
}

export function youtubeId(text) {
  return String(text || '').match(/(?:^|[\s(<])(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s#]*?&)?v=|shorts\/|embed\/|live\/|v\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i)?.[1];
}

export function videoUrl(id, seconds) {
  if (!/^[\w-]{11}$/.test(id || '')) return '';
  const at = Number.isInteger(seconds) && seconds > 0 ? '&t=' + seconds + 's' : '';
  return 'https://www.youtube.com/watch?v=' + id + at;
}

export function clock(seconds) {
  if (!Number.isInteger(seconds) || seconds < 0) return '';
  const two = n => String(n).padStart(2, '0');
  return (seconds >= 3600 ? Math.floor(seconds / 3600) + ':' + two(Math.floor(seconds / 60) % 60)
    : Math.floor(seconds / 60)) + ':' + two(seconds % 60);
}

export function chatError(error) {
  if (!error) return '';
  if (error.status === 429 && error.data?.errors?.includes?.('SCAN_DAILY_LIMIT'))
    return 'Bạn đã hết lượt quét ảnh hôm nay. Bạn có thể nhập tên nguyên liệu hoặc quét lại vào ngày mai.';
  if (error.status === 429 && error.data?.errors?.includes?.('CHAT_DAILY_LIMIT'))
    return 'Bạn đã hết lượt hỏi hôm nay. Bạn có thể tiếp tục vào ngày mai.';
  if (error.status === 429) return error.retryAfterSeconds > 0
    ? 'Thử lại sau ' + Math.ceil(error.retryAfterSeconds) + ' giây.' : 'Bạn gửi hơi nhanh. Thử lại sau ít phút.';
  if (error.status === 413) return 'Ảnh quá lớn. Hãy chọn ảnh dưới 8 MB.';
  if (error.status === 401) return 'Vui lòng đăng nhập lại.';
  if (error.status === 404) return 'Nội dung này không còn khả dụng. Hãy mở cuộc trò chuyện mới.';
  return error.friendly || 'Chưa nhận được phản hồi. Kiểm tra kết nối rồi thử lại.';
}

// Read the visible answer, omitting links, table dividers and numbered citations.
export function spokenText(text) {
  return String(text || '').split('\n\n**Nguồn tham khảo:**')[0]
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+|\[\d+\]|[*_#~\x60]/g, ' ')
    .replace(/^[\s|:\-]+$/gm, '').replace(/^\s*\||\|\s*$/gm, '').replace(/\|/g, ', ')
    .replace(/\bkcal\b/gi, 'ki lô ca lo').replace(/(\d)\s*kg\b/gi, '$1 ki lô gam')
    .replace(/(\d)\s*mg\b/gi, '$1 mi li gam').replace(/(\d)\s*g\b/gi, '$1 gam')
    .replace(/\s*\n+\s*/g, '. ').replace(/\s+/g, ' ').trim();
}
