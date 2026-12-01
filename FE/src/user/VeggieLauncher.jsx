import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarDays, MessageCircle, NotebookPen, PenLine, RotateCcw, Zap } from "lucide-react";
import { VeggieMascot } from "./VeggieMascot";
import { Button, Dialog } from "./ui";

const storageKey = "veggie-assistant-position";

function storedPosition() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) return value;
  } catch { /* Use the default placement if storage is unavailable. */ }
  return null;
}

function clamp(position, button) {
  if (!button) return position;
  const { width, height } = button.getBoundingClientRect();
  const dock = document.querySelector(".vp-bottom-nav")?.getBoundingClientRect().height || 0;
  return {
    x: Math.max(8, Math.min(position.x, window.innerWidth - width - 8)),
    y: Math.max(8, Math.min(position.y, window.innerHeight - height - dock - 12)),
  };
}

export function VeggieLauncher({ go, screen }) {
  const [position, setPosition] = useState(storedPosition);
  const button = useRef(null);
  const gesture = useRef(null);
  const skipClick = useRef(false);
  const [dragging, setDragging] = useState(null);
  const [pose, setPose] = useState(null);
  const [menu, setMenu] = useState(false);
  const inPlanner = ["planner", "create-plan", "create-mealplan", "meal-history"].includes(screen);
  const inCommunity = ["community", "post-detail", "video-detail"].includes(screen);
  const inLibrary = ["discover", "article-detail", "user-collection"].includes(screen);
  const shortcut = inCommunity
    ? [PenLine, "Chia sẻ bài viết", "create-post"]
    : inLibrary && screen !== "user-collection"
      ? [BookOpen, "Mở món đã lưu", "user-collection"]
      : inPlanner
        ? [CalendarDays, "Xem lịch sử thực đơn", "meal-history"]
        : [NotebookPen, "Nhật ký dinh dưỡng", "user-nutrition"];
  const [ShortcutIcon, shortcutLabel, shortcutTarget] = shortcut;
  const open = (target, id, query) => {
    setMenu(false);
    go(target, id, query);
  };

  useEffect(() => {
    if (pose !== "land") return;
    const timer = setTimeout(() => setPose(null), 520);
    return () => clearTimeout(timer);
  }, [pose]);

  useEffect(() => {
    const resize = () => setPosition((current) => current && clamp(current, button.current));
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  function store(next) {
    setPosition(next);
    try {
      if (next) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch { /* Dragging still works for the current visit. */ }
  }

  function finish(event) {
    const current = gesture.current;
    if (!current || current.id !== event.pointerId) return;
    gesture.current = null;
    skipClick.current = !!current.next;
    if (current.next) {
      const right = window.innerWidth - event.currentTarget.offsetWidth - 12;
      const x = current.next.x <= 54 ? 12 : right - current.next.x <= 54 ? right : current.next.x;
      store(clamp({ ...current.next, x }, event.currentTarget));
      setPose("land");
    } else {
      setPose(null);
    }
    setDragging(null);
  }

  return (
    <>
      <span id="vp-veggie-move-hint" className="vp-visually-hidden">
        Bấm để mở các thao tác với Veggie. Dùng phím mũi tên để di chuyển hoặc Escape để đặt lại vị trí.
      </span>
      <button
        ref={button}
        type="button"
        className="vp-veggie-launcher"
        aria-label="Hỏi Veggie"
        aria-describedby="vp-veggie-move-hint"
        title="Mở trợ lý Veggie"
        aria-haspopup="dialog"
        data-dragging={dragging || undefined}
        style={position ? { left: position.x, top: position.y, right: "auto", bottom: "auto" } : undefined}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          const { left, top } = event.currentTarget.getBoundingClientRect();
          skipClick.current = false;
          setPose("alert");
          gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const current = gesture.current;
          if (!current || current.id !== event.pointerId) return;
          const dx = event.clientX - current.x;
          const dy = event.clientY - current.y;
          if (!current.next && Math.hypot(dx, dy) < 6) return;
          current.next = clamp({ x: current.left + dx, y: current.top + dy }, event.currentTarget);
          setPosition(current.next);
          setDragging(dx < 0 ? "left" : "right");
          setPose("lift");
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onClick={(event) => {
          if (event.detail > 0 && skipClick.current) return;
          setMenu(true);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            store(null);
            return;
          }
          const movement = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
          if (!movement) return;
          event.preventDefault();
          const { left, top } = event.currentTarget.getBoundingClientRect();
          store(clamp({ x: left + movement[0], y: top + movement[1] }, event.currentTarget));
        }}
      >
        <VeggieMascot pose={pose} />
      </button>
      {menu && <Dialog className="vp-veggie-menu" title="Veggie" close={() => setMenu(false)}>
        <div className="vp-veggie-menu-body">
          <VeggieMascot pose="happy" />
          <div className="vp-veggie-menu-actions">
            <Button onClick={() => open("chatbot", undefined,
              inPlanner ? { ask: "today-plan" } : screen === "user-nutrition" ? { ask: "today-log" } : undefined)}>
              <MessageCircle size={18} aria-hidden="true" />
              {inPlanner ? "Hỏi thực đơn hôm nay" : screen === "user-nutrition" ? "Hỏi về bữa đã ghi" : "Hỏi Veggie"}
            </Button>
            {!["create-plan", "create-mealplan"].includes(screen) && <Button secondary onClick={() => open("create-plan", "quick")}>
              <Zap size={18} aria-hidden="true" /> Tạo nhanh thực đơn
            </Button>}
            {screen !== shortcutTarget && <Button secondary onClick={() => open(shortcutTarget)}>
              <ShortcutIcon size={18} aria-hidden="true" /> {shortcutLabel}
            </Button>}
            <button type="button" className="vp-text-button" onClick={() => { store(null); setMenu(false); }}>
              <RotateCcw size={15} aria-hidden="true" /> Đặt lại vị trí
            </button>
          </div>
        </div>
      </Dialog>}
    </>
  );
}
