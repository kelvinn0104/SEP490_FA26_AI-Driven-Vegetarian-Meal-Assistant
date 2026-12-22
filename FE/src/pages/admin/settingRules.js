const medium = 'moderation.medium_risk_threshold';
const high = 'moderation.high_risk_threshold';

export const rules = new Map([
  [medium, { min: 0.05, max: 0.99, label: 'Ngưỡng gắn cờ bài viết cần xem xét.' }],
  [high, { min: 0.1, max: 1, label: 'Ngưỡng ưu tiên duyệt bài có rủi ro cao. Người kiểm duyệt quyết định việc công bố.' }],
  ['profile.reminder_days', { min: 1, max: 365, label: 'Số ngày giữa hai lần nhắc cập nhật hồ sơ sức khỏe.' }],
  ['chatbot.daily_limit_per_user', { min: 0, max: 10000, label: 'Giới hạn câu hỏi mỗi ngày cho từng tài khoản. Nhập 0 để bỏ giới hạn.' }],
  ['youtube.daily_limit_per_user', { min: 0, max: 1000, label: 'Giới hạn video YouTube mới AI phân tích mỗi ngày cho từng tài khoản. Nhập 0 để bỏ giới hạn.' }],
  ['scan.daily_limit_per_user', { min: 0, max: 1000, label: 'Giới hạn lượt quét ảnh nguyên liệu mỗi ngày cho từng tài khoản. Nhập 0 để bỏ giới hạn.' }],
  ['mealplan.daily_limit_per_user', { min: 0, max: 1000, label: 'Giới hạn lượt lập thực đơn và đổi món bằng AI mỗi ngày cho từng tài khoản. Nhập 0 để bỏ giới hạn.' }],
  ['chatbot.history_messages', { min: 2, max: 40, label: 'Số tin nhắn gần nhất dùng làm ngữ cảnh cho trợ lý.' }],
  ['chatbot.guest_trial_limit', { label: 'Cấu hình cũ. Phiên bản hiện tại chưa dùng khóa này để giới hạn khách.' }],
]);

export function settingValue(key, value, settings) {
  const rule = rules.get(key);
  if (rule?.min == null) return { value };
  const decimal = key === high || key === medium;
  const number = Number(value.replace(',', '.'));
  if (!/^\d+([.,]\d+)?$/.test(value) || (!decimal && !Number.isInteger(number)) || number < rule.min || number > rule.max)
    return { error: 'Nhập ' + (decimal ? 'số' : 'số nguyên') + ' từ ' + rule.min + ' đến ' + rule.max + '.' };
  if (decimal) {
    const other = key === high ? medium : high;
    const saved = settings.find(item => item.key === other)?.value;
    const bound = Number(saved ?? (other === high ? 0.8 : 0.5));
    if (key === high ? number <= bound : number >= bound)
      return { error: 'Ngưỡng ưu tiên cao phải lớn hơn ngưỡng gắn cờ (' + other + ' = ' + bound + ').' };
  }
  return { value: value.replace(',', '.') };
}
