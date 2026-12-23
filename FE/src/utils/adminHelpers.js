import React from 'react';
import {
  LayoutGrid,
  Users,
  BadgeCheck,
  ShieldCheck,
  ShieldAlert,
  SlidersHorizontal,
  ScrollText,
  Cpu,
  Shapes,
  FlaskConical,
  BookOpen,
  ClipboardCheck,
  MessageSquareWarning,
  LineChart,
  Award,
  Trophy,
  ScanLine,
  Megaphone,
  Gift,
  Soup,
  Utensils,
  CakeSlice,
  Leaf,
  Flame,
  Coffee,
  Dumbbell,
  UserPlus,
  UserCheck,
  LogIn,
  Zap,
  CalendarClock,
  HeartPulse,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Flag,
  HelpCircle,
  UtensilsCrossed,
  Carrot,
  Apple,
  Salad,
  Sprout,
  Star,
} from 'lucide-react';

/**
 * Classname composition helper
 */
export function cn(...inputs) {
  return inputs
    .flat(Infinity)
    .filter((x) => typeof x === 'string' && x.trim().length > 0)
    .join(' ');
}

/**
 * Strip parenthetical role suffixes like "(Admin)", "(Mod)" and extract
 * Unicode-safe Vietnamese initials.
 * Examples:
 * - "Linh Nguyen (Admin)" -> "LN"
 * - "Trần Gia Bảo" -> "TB"
 * - "Dr. Thao Nutrition" -> "TN"
 * - "Admin" -> "AD"
 * - "" -> "VA"
 */
export function getAvatarInitials(name) {
  if (!name || typeof name !== 'string') return 'VA';
  // Remove any "(...)" role tags
  let stripped = name.replace(/\s*\([^)]*\)/g, ' ').trim();
  // Strip Vietnamese/medical/honorific title prefixes only when remaining words follow
  const prefixRegex = /^(?:pgs\.?\s*ts|ts|bs|ths|pgs|gs|dr|mr|mrs|ms|prof|chef)\.?\s+(?=\S)/iu;
  while (prefixRegex.test(stripped)) {
    stripped = stripped.replace(prefixRegex, '').trim();
  }

  if (!stripped) return 'VA';

  const words = stripped
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((w) => /[\p{L}\p{N}]/u.test(w));

  if (words.length === 0) return 'VA';
  if (words.length === 1) {
    const chars = Array.from(words[0]);
    return chars.slice(0, 2).join('').toLocaleUpperCase('vi-VN');
  }

  const firstChar = Array.from(words[0])[0] || '';
  const lastChar = Array.from(words[words.length - 1])[0] || '';
  return `${firstChar}${lastChar}`.toLocaleUpperCase('vi-VN') || 'VA';
}

/**
 * Returns true only when the user has a real custom uploaded/OAuth avatar,
 * never default generated ui-avatars.com or dicebear.com placeholders.
 */
export function isCustomAvatarUrl(user) {
  if (!user) return false;
  const avatar = user.avatar || user.avatarUrl || '';
  if (user.hasCustomAvatar === true) return Boolean(avatar);
  if (!avatar || typeof avatar !== 'string') return false;
  const lower = avatar.toLowerCase();
  if (lower.includes('ui-avatars.com') || lower.includes('dicebear.com')) {
    return false;
  }
  return true;
}

const VN_OFFSET_MS = 7 * 3600 * 1000;

function isValidUtcCalendarParts(y, m, d, hh = 0, min = 0, sec = 0) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  if (hh < 0 || hh > 23 || min < 0 || min > 59 || sec < 0 || sec > 59) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === m - 1 &&
    probe.getUTCDate() === d
  );
}

/**
 * Convert a BE UTC timestamp ("yyyy-MM-dd HH:mm", "yyyy-MM-dd HH:mm:ss", ISO)
 * or date-only string ("yyyy-MM-dd") to `YYYY-MM-DD` in Asia/Ho_Chi_Minh (UTC+7).
 */
export function toVnDateKey(rawTimestamp) {
  if (!rawTimestamp) return null;
  if (rawTimestamp instanceof Date) {
    if (Number.isNaN(rawTimestamp.getTime())) return null;
    const vn = new Date(rawTimestamp.getTime() + VN_OFFSET_MS);
    return vn.toISOString().slice(0, 10);
  }

  const str = String(rawTimestamp).trim();
  if (!str) return null;

  // Date-only (e.g. JoinedDate "2026-11-05") — validate bounds & keep exact calendar date
  const dateOnlyMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const [, yyyy, mm, dd] = dateOnlyMatch;
    if (!isValidUtcCalendarParts(Number(yyyy), Number(mm), Number(dd))) return null;
    return str;
  }

  // "dd/MM/yyyy" or "dd/MM/yyyy HH:mm"
  const vnSlashMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (vnSlashMatch) {
    const [, dd, mm, yyyy, hh, min, sec] = vnSlashMatch;
    const yNum = Number(yyyy);
    const mNum = Number(mm);
    const dNum = Number(dd);
    const hNum = Number(hh || 0);
    const minNum = Number(min || 0);
    const secNum = Number(sec || 0);
    if (!isValidUtcCalendarParts(yNum, mNum, dNum, hNum, minNum, secNum)) return null;
    if (!hh) return `${yyyy}-${mm}-${dd}`;
    const utcMs = Date.UTC(yNum, mNum - 1, dNum, hNum, minNum, secNum);
    const vn = new Date(utcMs + VN_OFFSET_MS);
    return vn.toISOString().slice(0, 10);
  }

  // "yyyy-MM-dd HH:mm" or "yyyy-MM-dd HH:mm:ss" (BE VN-time UTC+7 strings)
  const spaceVnMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/);
  if (spaceVnMatch) {
    const [, yyyy, mm, dd, hh, min, sec] = spaceVnMatch;
    if (!isValidUtcCalendarParts(Number(yyyy), Number(mm), Number(dd), Number(hh), Number(min), Number(sec || 0))) {
      return null;
    }
    return `${yyyy}-${mm}-${dd}`;
  }

  // "yyyy-MM-ddTHH:mm" or "yyyy-MM-ddTHH:mm:ss" (BE ISO UTC strings without Z)
  const isoUtcMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/);
  if (isoUtcMatch) {
    const [, yyyy, mm, dd, hh, min, sec] = isoUtcMatch;
    const yNum = Number(yyyy);
    const mNum = Number(mm);
    const dNum = Number(dd);
    const hNum = Number(hh);
    const minNum = Number(min);
    const secNum = Number(sec || 0);
    if (!isValidUtcCalendarParts(yNum, mNum, dNum, hNum, minNum, secNum)) return null;
    const utcMs = Date.UTC(yNum, mNum - 1, dNum, hNum, minNum, secNum);
    const vn = new Date(utcMs + VN_OFFSET_MS);
    return vn.toISOString().slice(0, 10);
  }

  // ISO with timezone offset or Z
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) return null;
  const vn = new Date(parsed.getTime() + VN_OFFSET_MS);
  return vn.toISOString().slice(0, 10);
}

/**
 * Deterministic live aggregation across an exact `days` window (7/14/30) in UTC+7.
 * Used when GET /api/dashboard/charts fails (HTTP 400 BE bug) or returns empty.
 */
export function buildFallbackChartSeries(days = 7, { users = [], recipes = [], logs = [] } = {}) {
  const safeDays = Math.max(1, Math.min(90, Number(days) || 7));
  const nowVnMs = Date.now() + VN_OFFSET_MS;
  const nowVnDate = new Date(nowVnMs);
  const todayUtcMidnight = Date.UTC(
    nowVnDate.getUTCFullYear(),
    nowVnDate.getUTCMonth(),
    nowVnDate.getUTCDate()
  );

  const buckets = [];
  const bucketMap = new Map();

  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const d = new Date(todayUtcMidnight - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const entry = {
      date: key,
      day: `${dd}/${mm}`,
      newUsers: 0,
      recipes: 0,
      activityCount: 0,
      queries: 0,
      isPeak: false,
    };
    buckets.push(entry);
    bucketMap.set(key, entry);
  }

  if (Array.isArray(users)) {
    for (const u of users) {
      const key = toVnDateKey(u?.joinedDate || u?.createdAt);
      const bucket = key && bucketMap.get(key);
      if (bucket) bucket.newUsers += 1;
    }
  }

  if (Array.isArray(recipes)) {
    for (const r of recipes) {
      const key = toVnDateKey(r?.publishedAt || r?.createdAt);
      const bucket = key && bucketMap.get(key);
      if (bucket) bucket.recipes += 1;
    }
  }

  if (Array.isArray(logs)) {
    for (const l of logs) {
      const key = toVnDateKey(l?.createdAt);
      const bucket = key && bucketMap.get(key);
      if (bucket) {
        bucket.activityCount += 1;
        if (String(l?.logType || '').toUpperCase().includes('AI') || String(l?.action || '').toLowerCase().includes('ai')) {
          bucket.queries += 1;
        }
      }
    }
  }

  let peakIndex = -1;
  let maxScore = 0;
  buckets.forEach((b, idx) => {
    const score = b.newUsers + b.recipes + b.activityCount;
    if (score > maxScore) {
      maxScore = score;
      peakIndex = idx;
    }
  });
  if (peakIndex >= 0 && maxScore > 0) {
    buckets[peakIndex].isPeak = true;
  }

  return buckets;
}

/**
 * Normalize ModerationItemDto from BE (pending & history) to prevent:
 * - Community blog posts / violation reports being misclassified as 'recipe'
 * - Bogus sentinel nutrition pills (320 kcal / 16.5g / 45.0g / 8.0g) on non-recipes
 */
export function normalizeModerationItem(item) {
  if (!item || typeof item !== 'object') return item;

  const idStr = String(item.id || '');
  const titleStr = String(item.title || '');
  const categoryStr = String(item.category || '');
  const rawType = String(item.type || '').toLowerCase();

  const isReport =
    rawType === 'report' ||
    /^báo cáo\b/i.test(titleStr.trim()) ||
    (rawType !== 'blog' && rawType !== 'video' && /báo cáo|bình luận|vi phạm/i.test(titleStr));
  const isVideo = !isReport && rawType === 'video';
  const isBlog =
    !isReport &&
    !isVideo &&
    (rawType === 'blog' ||
      (idStr.startsWith('mod-') &&
        /blog chia sẻ|bài viết cộng đồng/i.test(categoryStr)));

  const normalizedType = isReport
    ? 'report'
    : isVideo
    ? 'video'
    : isBlog
    ? 'blog'
    : 'recipe';

  const isSentinelFallback =
    idStr.startsWith('mod-') &&
    Number(item.calories) === 320 &&
    String(item.protein) === '16.5g' &&
    String(item.carbs) === '45.0g' &&
    String(item.fat) === '8.0g';

  const stripNutrition = item.hasRecipeNutrition !== undefined
    ? !item.hasRecipeNutrition
    : isReport ||
    isBlog ||
    isVideo ||
    !(Number(item.calories) > 0) ||
    (isSentinelFallback &&
      (/blog chia sẻ|bài viết cộng đồng/i.test(categoryStr) || isReport || isBlog));

  return {
    ...item,
    type: normalizedType,
    isReport,
    isVideo,
    isBlog,
    isRecipe: normalizedType === 'recipe',
    isUnlinkedRecipe: idStr.startsWith('r'),
    hasValidNutrition: !stripNutrition,
    calories: stripNutrition ? 0 : Number(item.calories) || 0,
    protein: stripNutrition ? '' : item.protein,
    carbs: stripNutrition ? '' : item.carbs,
    fat: stripNutrition ? '' : item.fat,
  };
}

/**
 * Parse Vietnamese display datetime ("dd/MM/yyyy HH:mm") or ISO string
 * into HTML <input type="datetime-local"> format ("yyyy-MM-ddTHH:mm").
 */
export function parseVnDateTimeToLocalInput(str) {
  if (!str) return '';
  const trimmed = String(str).trim();
  const vnMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (vnMatch) {
    const [, dd, mm, yyyy, hh, min] = vnMatch;
    return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
  }
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T\s](\d{2}:\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}T${isoMatch[2]}`;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return '';
  const vn = new Date(d.getTime() + VN_OFFSET_MS);
  return vn.toISOString().slice(0, 16);
}

/**
 * Parse BE UTC "dd/MM/yyyy HH:mm" (as emitted by BroadcastNotificationService.MapToDto)
 * or ISO string into local browser <input type="datetime-local"> format ("yyyy-MM-ddTHH:mm")
 * without shifting -7h across edits.
 */
export function parseUtcVnDateTimeToLocalInput(str) {
  if (!str) return '';
  const trimmed = String(str).trim();
  let dateObj = null;

  const vnMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (vnMatch) {
    const [, dd, mm, yyyy, hh, min, sec] = vnMatch;
    const yNum = Number(yyyy);
    const mNum = Number(mm);
    const dNum = Number(dd);
    const hNum = Number(hh);
    const minNum = Number(min);
    const secNum = Number(sec || 0);
    if (!isValidUtcCalendarParts(yNum, mNum, dNum, hNum, minNum, secNum)) return '';
    dateObj = new Date(Date.UTC(yNum, mNum - 1, dNum, hNum, minNum, secNum));
  } else {
    const spaceUtcMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (spaceUtcMatch) {
      const [, yyyy, mm, dd, hh, min, sec] = spaceUtcMatch;
      const yNum = Number(yyyy);
      const mNum = Number(mm);
      const dNum = Number(dd);
      const hNum = Number(hh);
      const minNum = Number(min);
      const secNum = Number(sec || 0);
      if (!isValidUtcCalendarParts(yNum, mNum, dNum, hNum, minNum, secNum)) return '';
      dateObj = new Date(Date.UTC(yNum, mNum - 1, dNum, hNum, minNum, secNum));
    } else {
      const d = new Date(trimmed);
      if (!Number.isNaN(d.getTime())) dateObj = d;
    }
  }

  if (!dateObj || Number.isNaN(dateObj.getTime())) return '';
  const yyyy = dateObj.getFullYear();
  const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
  const dd = String(dateObj.getDate()).padStart(2, '0');
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const min = String(dateObj.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Format numeric values cleanly for Vietnamese locale
 */
export function formatVnNumber(val, fallback = '0') {
  if (val === null || val === undefined || val === '') return fallback;
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return num.toLocaleString('vi-VN');
}

/**
 * Format uptime seconds into human-readable duration (e.g. "2g 14p" or "45s")
 */
export function formatDurationSeconds(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) return `${days}n ${hours}g`;
  if (hours > 0) return `${hours}g ${mins}p`;
  if (mins > 0) return `${mins}p ${secs}s`;
  return `${secs}s`;
}

/**
 * Canonical Material-icon string -> Lucide icon component map
 * Covers all BE DTO icon values (CategoryDto.icon, RoleDto.icon,
 * VeganChallengeDto.badgeIcon, ActivityItemDto.typeIcon) and UI fallbacks.
 */
export const ICON_MAP = {
  // Navigation & System
  grid_view: LayoutGrid,
  dashboard: LayoutGrid,
  group: Users,
  groups: Users,
  badge: BadgeCheck,
  admin_panel_settings: ShieldCheck,
  shield_person: ShieldAlert,
  verified_user: UserCheck,
  tune: SlidersHorizontal,
  settings: SlidersHorizontal,
  receipt_long: ScrollText,
  neurology: Cpu,
  smart_toy: Cpu,
  category: Shapes,
  science: FlaskConical,
  menu_book: BookOpen,
  fact_check: ClipboardCheck,
  rate_review: MessageSquareWarning,
  insights: LineChart,
  military_tech: Award,
  emoji_events: Trophy,
  document_scanner: ScanLine,
  qr_code_scanner: ScanLine,
  campaign: Megaphone,
  redeem: Gift,
  card_giftcard: Gift,

  // Categories / Food / Vegan
  soup_kitchen: Soup,
  ramen_dining: UtensilsCrossed,
  cake: CakeSlice,
  eco: Leaf,
  skillet: Flame,
  local_cafe: Coffee,
  fitness_center: Dumbbell,
  restaurant: Utensils,
  spa: Sprout,
  nutrition: Apple,
  lunch_dining: Salad,
  kitchen: Carrot,

  // Roles & Activities
  local_hospital: HeartPulse,
  person: Users,
  person_add: UserPlus,
  login: LogIn,
  bolt: Zap,
  event_note: CalendarClock,
  auto_awesome: Sparkles,
  check_circle: CheckCircle2,
  warning: AlertTriangle,
  flag: Flag,
  star: Star,
  help: HelpCircle,
};

export function getIconComponent(name, fallback = Leaf) {
  if (!name) return fallback;
  const key = String(name).trim().toLowerCase();
  return ICON_MAP[key] || fallback;
}

export function renderIcon(name, props = {}) {
  const IconComp = getIconComponent(name);
  const { className = 'w-4 h-4', size, ...rest } = props;
  return React.createElement(IconComp, {
    className,
    ...(size ? { size } : {}),
    'aria-hidden': 'true',
    ...rest,
  });
}
