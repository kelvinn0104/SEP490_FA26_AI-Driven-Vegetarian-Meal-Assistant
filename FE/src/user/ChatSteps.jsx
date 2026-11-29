import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2, Minus, X } from "lucide-react";

const reducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Gộp sự kiện theo `step`: mỗi bước một dòng, trạng thái mới ghi đè trạng thái cũ. */
export function mergeStep(steps, next) {
  if (!next?.step) return steps;
  const index = steps.findIndex((s) => s.step === next.step);
  const merged = {
    ...(index >= 0 ? steps[index] : { startedAt: Date.now() }),
    ...next,
    detail: next.detail ?? (index >= 0 ? steps[index].detail : null),
  };
  if (merged.status !== "running" && !merged.endedAt) merged.endedAt = Date.now();
  if (index < 0) return [...steps, merged];
  const copy = steps.slice();
  copy[index] = merged;
  return copy;
}

/**
 * Hiện từng bước theo nhịp tối thiểu (mặc định 160 ms) để người dùng kịp đọc,
 * kể cả khi máy chủ gửi nhiều bước gần như cùng lúc. Các sự kiện liên tiếp của cùng một bước
 * (running → done) được gộp nên bước nhanh không làm chậm câu trả lời. `settle()` chờ hàng đợi hiển thị xong.
 */
export function usePacedSteps(gap = 160) {
  const [steps, setSteps] = useState([]);
  const all = useRef([]);
  const queue = useRef([]);
  const timer = useRef(null);
  const waiters = useRef([]);
  const pace = reducedMotion() ? 0 : gap;

  const drain = useCallback(() => {
    timer.current = null;
    const next = queue.current.shift();
    if (next) {
      const batch = [next];
      while (queue.current[0]?.step === next.step) batch.push(queue.current.shift());
      setSteps((current) => batch.reduce(mergeStep, current));
      timer.current = setTimeout(drain, pace);
      return;
    }
    waiters.current.splice(0).forEach((resolve) => resolve());
  }, [pace]);

  const push = useCallback(
    (step) => {
      all.current = mergeStep(all.current, step);
      queue.current.push(step);
      if (!timer.current) drain();
    },
    [drain],
  );

  const settle = useCallback(
    () =>
      new Promise((resolve) => {
        if (!timer.current && !queue.current.length) resolve();
        else waiters.current.push(resolve);
      }),
    [],
  );

  const reset = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = null;
    queue.current = [];
    all.current = [];
    waiters.current.splice(0).forEach((resolve) => resolve());
    setSteps([]);
  }, []);

  /** Trạng thái đầy đủ của mọi bước (không chờ nhịp hiển thị) — lưu kèm câu trả lời. */
  const snapshot = useCallback(() => all.current, []);

  useEffect(() => () => clearTimeout(timer.current), []);
  return { steps, push, settle, reset, snapshot };
}

const icons = {
  running: <Loader2 size={15} className="vp-step-spin" aria-hidden="true" />,
  done: <Check size={15} aria-hidden="true" />,
  skipped: <Minus size={15} aria-hidden="true" />,
  error: <X size={15} aria-hidden="true" />,
};
const statusText = {
  running: "đang chạy",
  done: "xong",
  skipped: "bỏ qua",
  error: "lỗi",
};

function StepList({ steps }) {
  return (
    <ol className="vp-chat-steps">
      {steps.map((s) => (
        <li key={s.step} data-status={s.status}>
          <span className="vp-step-icon">{icons[s.status] || icons.running}</span>
          <span className="vp-step-text">
            <span className="vp-step-label">
              {s.label}
              <span className="vp-visually-hidden"> – {statusText[s.status] || s.status}</span>
            </span>
            {s.detail && <small>{s.detail}</small>}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Thẻ "Trợ lý · đang xử lý" hiển thị các bước đang chạy trong khung chat. */
export function ChatSteps({ steps }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(t);
  }, []);
  return (
    <article className="vp-message vp-message-working" aria-label="Trợ lý đang xử lý">
      <strong>Trợ lý · đang xử lý</strong>
      <div className="vp-prose" data-activity="chat" role="status" aria-live="polite" aria-atomic="false">
        {steps.length ? (
          <StepList steps={steps} />
        ) : (
          <p className="vp-step-waiting">
            <Loader2 size={15} className="vp-step-spin" aria-hidden="true" /> Đang kết nối tới trợ lý…
          </p>
        )}
        {slow && (
          <p className="vp-step-slow">
            Máy chủ đang mất nhiều thời gian hơn thường lệ. Yêu cầu vẫn đang xử lý.
          </p>
        )}
      </div>
    </article>
  );
}

/** Nhật ký các bước, thu gọn dưới câu trả lời (giống "Đã suy nghĩ" của ChatGPT/Claude). */
export function ChatStepsLog({ steps, elapsedMs }) {
  if (!steps?.length) return null;
  const seconds = Math.max(0, (elapsedMs || 0) / 1000);
  return (
    <details className="vp-chat-steps-log">
      <summary>
        Đã xử lý {steps.length} bước
        {elapsedMs ? ` · ${seconds < 0.1 ? "<0.1" : seconds.toFixed(1)} giây` : ""}
      </summary>
      <StepList steps={steps} />
    </details>
  );
}

/** Hiện câu trả lời mới dần dần (≈0.8 s), tôn trọng prefers-reduced-motion. */
export function useReveal(text, enabled) {
  const [shown, setShown] = useState(enabled && !reducedMotion() ? 0 : text.length);
  useEffect(() => {
    if (!enabled || reducedMotion()) {
      setShown(text.length);
      return;
    }
    const step = Math.max(4, Math.ceil(text.length / 50));
    const id = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          clearInterval(id);
          return n;
        }
        // Dừng ở khoảng trắng để không cắt giữa từ/ký hiệu markdown.
        const target = Math.min(text.length, n + step);
        const space = text.indexOf(" ", target);
        return space < 0 || space - target > 12 ? target : space;
      });
    }, 16);
    return () => clearInterval(id);
  }, [text, enabled]);
  return { visible: text.slice(0, shown), done: shown >= text.length };
}
