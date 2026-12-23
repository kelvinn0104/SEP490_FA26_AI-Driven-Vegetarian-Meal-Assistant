import { create } from 'zustand';
import * as SecureStore from 'expo-secure-store';

const key = 'veggie_voice_rate';
export const speeds = [0.8, 1, 1.2];
export const useVoiceSettings = create(set => ({
  rate: 1,
  saving: false,
  error: '',
  async save(rate) {
    if (!speeds.includes(rate)) return;
    set({ saving: true, error: '' });
    try {
      await SecureStore.setItemAsync(key, String(rate));
      set({ rate });
    } catch {
      set({ error: 'Chưa lưu được tốc độ đọc. Bạn thử lại nhé.' });
    } finally {
      set({ saving: false });
    }
  },
}));

SecureStore.getItemAsync(key).then(value => {
  const rate = Number(value);
  if (speeds.includes(rate) && !useVoiceSettings.getState().saving) useVoiceSettings.setState({ rate });
}).catch(() => {});
