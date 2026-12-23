import { useVoiceSettings } from './voiceSettings';
import { spokenText } from './chatMedia.mjs';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Speech from 'expo-speech';

const mic = requireOptionalNativeModule('ExpoSpeechRecognition');
const unavailable = 'Thiết bị chưa hỗ trợ nhập giọng nói. Bạn có thể gõ câu hỏi.';
const denied = 'Hãy cấp quyền micro cho VeggieAI trong cài đặt để nhập bằng giọng nói.';

export function useChatVoice(key, active, setDrafts, limit) {
  const rate = useVoiceSettings(state => state.rate);
  const [listening, setListening] = useState(false);
  const [preview, setPreview] = useState('');
  const [reading, setReading] = useState(null);
  const [error, setError] = useState('');
  const capture = useRef(null);
  const playback = useRef(0);

  useEffect(() => {
    function reset() {
      const current = capture.current;
      capture.current = null;
      clearTimeout(current?.timeout);
      if (current?.started) mic.abort();
      setPreview('');
      if (playback.current) Speech.stop().catch(() => {});
      playback.current++;
      setListening(false);
      setReading(null);
      setError('');
    }
    if (!active) return;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') reset();
    });
    const events = !setDrafts ? [] : [
      mic?.addListener('result', event => {
        if (!capture.current?.started) return;
        const words = event.results[0]?.transcript?.trim();
        if (!words || capture.current.received) return;
        if (!event.isFinal) {
          setPreview(words);
          return;
        }
        setPreview('');
        capture.current.received = true;
        setDrafts(prev => {
          const value = [prev[key]?.trimEnd(), words].filter(Boolean).join(' ');
          return { ...prev, [key]: value.slice(0, limit) };
        });
      }),
      mic?.addListener('error', event => {
        if (!capture.current?.started) return;
        clearTimeout(capture.current?.timeout);
        setPreview('');
        capture.current = null;
        setListening(false);
        setError(event.error === 'not-allowed' ? denied : event.error === 'network'
          ? 'Kiểm tra kết nối mạng rồi thử nói lại.' : 'Chưa nghe rõ. Bạn thử nói lại nhé.');
      }),
      mic?.addListener('end', () => {
        const current = capture.current;
        if (!current?.started) return;
        if (!current.received) setError('Chưa nghe rõ. Hãy thử nói lại.');
        clearTimeout(capture.current?.timeout);
        setPreview('');
        capture.current = null;
        setListening(false);
      }),
    ];
    return () => {
      sub.remove();
      events.forEach(event => event?.remove());
      reset();
    };
  }, [key, active, limit, setDrafts]);

  async function dictate() {
    if (capture.current) {
      if (capture.current.started) mic.stop();
      else { capture.current = null; setListening(false); }
      return;
    }
    setError('');
    const current = {};
    capture.current = current;
    setListening(true);
    try {
      if (!mic?.isRecognitionAvailable()) throw new Error();
      playback.current++;
      setReading(null);
      await Speech.stop();
      if (capture.current !== current) return;
      const permission = await mic.requestPermissionsAsync();
      if (capture.current !== current) return;
      if (!permission.granted) {
        setError(denied);
        clearTimeout(capture.current?.timeout);
        setPreview('');
        capture.current = null;
        setListening(false);
        return;
      }
      current.started = true;
      current.timeout = setTimeout(() => {
        if (capture.current !== current) return;
        capture.current = null;
        mic.abort();
        setPreview('');
        setListening(false);
        if (!current.received) setError('Chưa nhận được lời nói. Hãy thử lại hoặc gõ câu hỏi.');
      }, 30000);
      mic.start({ lang: 'vi-VN', continuous: false, interimResults: true });
    } catch {
      if (capture.current !== current) return;
      clearTimeout(current.timeout);
      setError(unavailable);
      capture.current = null;
      setListening(false);
    }
  }

  async function read(id, text) {
    if (capture.current) return;
    const token = ++playback.current;
    const failed = () => {
      if (token !== playback.current) return;
      setError('Chưa đọc được câu trả lời. Hãy kiểm tra giọng tiếng Việt trong cài đặt thiết bị.');
      setReading(null);
    };
    setError('');
    setReading(null);
    try {
      await Speech.stop();
      if (reading === id || token !== playback.current) return;
      const chunks = spokenText(text).match(/[\s\S]{1,380}(?:[.!?]\s|$)|[\s\S]{1,380}(?:\s|$)|[\s\S]{1,380}/g);
      if (!chunks?.length) return;
      setReading(id);
      const voices = await Speech.getAvailableVoicesAsync();
      if (token !== playback.current) return;
      const vietnamese = voices.filter(v => /^vi(?:[-_]|$)/i.test(v.language));
      const voice = vietnamese.find(v => !/network/i.test(v.identifier)) || vietnamese[0];
      if (!voice && voices.length) { failed(); return; }
      function next() {
        if (token !== playback.current) return;
        const chunk = chunks.shift();
        if (!chunk) { setReading(null); return; }
        Speech.speak(chunk, { language: 'vi', voice: voice?.identifier, rate, onDone: next, onError: failed,
          onStopped: () => { if (token === playback.current) setReading(null); } });
      }
      next();
    } catch { failed(); }
  }
  return { listening, preview, reading, error, read, dictate, denied: error === denied, clear: () => setError('') };
}
