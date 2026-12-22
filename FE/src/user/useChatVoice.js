import { useEffect, useRef, useState } from "react";

export function useChatVoice(session, setText) {
  const [listening, setListening] = useState(false);
  const [reading, setReading] = useState(null);
  const [error, setError] = useState("");
  const capture = useRef(null);
  const playback = useRef(null);
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const speech = window.speechSynthesis;

  useEffect(() => {
    function reset() {
      const mic = capture.current;
      capture.current = null;
      mic?.abort();
      if (playback.current) {
        playback.current = null;
        speech.cancel();
      }
      setListening(false);
      setReading(null);
      setError("");
    }
    const hide = () => { if (document.hidden) reset(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      reset();
    };
  }, [session, speech]);

  function dictate() {
    setError("");
    try {
      if (capture.current) {
        capture.current.stop();
        return;
      }
      if (playback.current) {
        playback.current = null;
        speech.cancel();
        setReading(null);
      }
      const mic = new Recognition();
      capture.current = mic;
      mic.lang = "vi-VN";
      mic.continuous = false;
      mic.interimResults = false;
      let handled = false;
      mic.onresult = event => {
        if (capture.current !== mic || handled) return;
        const words = event.results[event.resultIndex]?.[0]?.transcript?.trim();
        if (!words) return;
        handled = true;
        setText(previous => [previous.trimEnd(), words].filter(Boolean).join(" ").slice(0, 2000));
      };
      mic.onerror = event => {
        if (capture.current !== mic) return;
        handled = true;
        setError(event.error === "not-allowed" ? "Hãy cho phép trang web dùng micro để nhập bằng giọng nói."
          : event.error === "network" ? "Chưa nhận được giọng nói. Kiểm tra kết nối mạng rồi thử lại."
          : "Chưa nghe rõ. Bạn có thể thử lại hoặc gõ câu hỏi.");
      };
      mic.onend = () => {
        if (capture.current !== mic) return;
        if (!handled) setError("Chưa nghe rõ. Hãy thử nói lại.");
        capture.current = null;
        setListening(false);
      };
      mic.start();
      setListening(true);
    } catch {
      capture.current = null;
      setListening(false);
      setError("Chưa bật được micro. Bạn vẫn có thể gõ câu hỏi.");
    }
  }

  function read(id, content) {
    setError("");
    playback.current = null;
    speech.cancel();
    setReading(null);
    if (reading === id) return;
    const parts = content.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/https?:\/\/\S+|[*_#|~\x60]/g, " ").trim()
      .match(/[\s\S]{1,175}(?:[.!?\n]|\s|$)|[\s\S]{1,175}/g);
    if (!parts?.length) return;
    const voice = speech.getVoices().find(item => /^vi\b/i.test(item.lang));
    function next() {
      const text = parts.shift();
      if (!text) {
        playback.current = null;
        setReading(null);
        return;
      }
      const utterance = new window.SpeechSynthesisUtterance(text);
      playback.current = utterance;
      utterance.lang = "vi-VN";
      if (voice) utterance.voice = voice;
      utterance.onend = () => { if (playback.current === utterance) next(); };
      utterance.onerror = () => {
        if (playback.current !== utterance) return;
        playback.current = null;
        setReading(null);
        setError("Chưa đọc được câu trả lời. Hãy kiểm tra giọng tiếng Việt trên thiết bị.");
      };
      speech.speak(utterance);
    }
    setReading(id);
    next();
  }

  return { listening, reading, error, clear: () => setError(""),
    dictate: Recognition && window.isSecureContext ? dictate : null,
    read: speech && window.SpeechSynthesisUtterance ? read : null };
}
