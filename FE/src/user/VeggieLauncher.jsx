import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  LogIn,
  MessageCircle,
  NotebookPen,
  PenLine,
  RotateCcw,
  Users,
  Zap,
} from "lucide-react";
import { VeggieMascot } from "./VeggieMascot";
import { Button, Dialog } from "./ui";

const storageKey = "veggie-assistant-position";

function storedPosition() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) return value;
  } catch { /* Use the default roaming placement if storage is unavailable. */ }
  return null;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function clamp(position, button) {
  if (!button) return position;
  const { width, height } = button.getBoundingClientRect();
  const dock = document.querySelector(".vp-bottom-nav")?.getBoundingClientRect().height || 0;
  return {
    x: Math.max(8, Math.min(position.x, window.innerWidth - width - 8)),
    y: Math.max(8, Math.min(position.y, window.innerHeight - height - dock - 10)),
  };
}

export function VeggieLauncher({ go, screen, user }) {
  const [position, setPosition] = useState(storedPosition);
  const [roamX, setRoamX] = useState(0);
  const [facing, setFacing] = useState("left");
  const [walking, setWalking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const button = useRef(null);
  const gesture = useRef(null);
  const skipClick = useRef(false);
  const [dragging, setDragging] = useState(null);
  const [pose, setPose] = useState(null);
  const [menu, setMenu] = useState(false);
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth <= 768);
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth <= 768);
    const onFocusIn = (e) => {
      if (e.target?.matches?.("textarea, input:not([type='checkbox']):not([type='radio'])")) setTyping(true);
    };
    const onFocusOut = () => setTyping(false);
    window.addEventListener("resize", onResize);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  const hideOnMobileForm = narrow && (typing || ["create-post", "create-video", "post-detail", "user-profile", "user-settings"].includes(screen));

  const inPlanner = ["planner", "create-plan", "create-mealplan", "meal-history"].includes(screen);
  const inCommunity = ["community", "post-detail", "video-detail"].includes(screen);
  const inLibrary = ["discover", "article-detail", "user-collection"].includes(screen);

  const shortcut = !user
    ? [Users, "Ghé cộng đồng", "community"]
    : inCommunity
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

  // Gentle back-and-forth horizontal roaming when not manually parked, hovered, dragged, or open
  useEffect(() => {
    if (position || dragging || hovered || menu || prefersReducedMotion()) {
      setWalking(false);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let offset = roamX;
    let dir = facing === "right" ? 1 : -1;
    let pauseUntil = lastTime + 900;
    let isMoving = false;

    const getBounds = () => {
      const vw = window.innerWidth;
      const span = vw <= 480 ? Math.min(120, vw * 0.34) : vw <= 900 ? Math.min(200, vw * 0.3) : Math.min(280, vw * 0.24);
      return { min: -span, max: 0 };
    };

    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (now < pauseUntil) {
        if (isMoving) {
          isMoving = false;
          setWalking(false);
        }
      } else {
        if (!isMoving) {
          isMoving = true;
          setWalking(true);
        }
        const { min, max } = getBounds();
        const speed = 28; // calm, lively stroll in px/s
        offset += dir * speed * dt;

        if (offset <= min) {
          offset = min;
          dir = 1;
          setFacing("right");
          pauseUntil = now + 1800;
          isMoving = false;
          setWalking(false);
        } else if (offset >= max) {
          offset = max;
          dir = -1;
          setFacing("left");
          pauseUntil = now + 2200;
          isMoving = false;
          setWalking(false);
        }
        setRoamX(offset);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      setWalking(false);
    };
  }, [position, dragging, hovered, menu]);

  function store(next) {
    setPosition(next);
    if (!next) setRoamX(0);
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
      store(clamp(current.next, event.currentTarget));
      setPose("land");
    } else {
      setPose(null);
    }
    setDragging(null);
  }

  const activePose = pose || (hovered && !dragging ? "happy" : null);
  const inlineStyle = position
    ? { left: position.x, top: position.y, right: "auto", bottom: "auto" }
    : roamX !== 0
      ? { transform: `translate3d(${roamX.toFixed(1)}px, 0, 0)` }
      : undefined;

  if (hideOnMobileForm && !menu) return null;

  return (
    <>
      <span id="vp-veggie-move-hint" className="vp-visually-hidden">
        Bấm để mở các thao tác với Veggie hoặc kéo thả để di chuyển qua lại trên màn hình. Dùng phím mũi tên để di chuyển hoặc Escape để đặt lại.
      </span>
      <button
        ref={button}
        type="button"
        className="vp-veggie-launcher"
        aria-label="Hỏi Veggie"
        aria-describedby="vp-veggie-move-hint"
        title="Bấm để trò chuyện hoặc kéo Veggie đi dạo"
        aria-haspopup="dialog"
        data-dragging={dragging || undefined}
        data-roaming={!position && walking ? "true" : undefined}
        style={inlineStyle}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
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
          const dir = dx < 0 ? "left" : "right";
          setFacing(dir);
          setDragging(dir);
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
          const movement = { ArrowLeft: [-28, 0], ArrowRight: [28, 0], ArrowUp: [0, -28], ArrowDown: [0, 28] }[event.key];
          if (!movement) return;
          event.preventDefault();
          const { left, top } = event.currentTarget.getBoundingClientRect();
          if (movement[0] < 0) setFacing("left");
          if (movement[0] > 0) setFacing("right");
          store(clamp({ x: left + movement[0], y: top + movement[1] }, event.currentTarget));
        }}
      >
        <VeggieMascot pose={activePose} facing={dragging ? undefined : facing} walking={!position && walking && !hovered} />
      </button>
      {menu && (
        <Dialog className="vp-veggie-menu" title="Trợ lý Veggie" close={() => setMenu(false)}>
          <div className="vp-veggie-menu-body">
            <VeggieMascot pose="happy" />
            <div className="vp-veggie-menu-actions">
              <Button
                onClick={() =>
                  open(
                    "chatbot",
                    undefined,
                    user && inPlanner
                      ? { ask: "today-plan" }
                      : user && screen === "user-nutrition"
                        ? { ask: "today-log" }
                        : undefined,
                  )
                }
              >
                <MessageCircle size={18} aria-hidden="true" />
                {user && inPlanner
                  ? "Hỏi thực đơn hôm nay"
                  : user && screen === "user-nutrition"
                    ? "Hỏi về bữa đã ghi"
                    : "Hỏi Veggie"}
              </Button>
              {user && !["create-plan", "create-mealplan"].includes(screen) && (
                <Button secondary onClick={() => open("create-plan", "quick")}>
                  <Zap size={18} aria-hidden="true" /> Tạo nhanh thực đơn
                </Button>
              )}
              {!user && screen !== "planner" && (
                <Button secondary onClick={() => open("planner")}>
                  <CalendarDays size={18} aria-hidden="true" /> Lên thực đơn chay
                </Button>
              )}
              {screen !== shortcutTarget && (
                <Button secondary onClick={() => open(shortcutTarget)}>
                  <ShortcutIcon size={18} aria-hidden="true" /> {shortcutLabel}
                </Button>
              )}
              {!user && (
                <Button secondary onClick={() => open("login")}>
                  <LogIn size={18} aria-hidden="true" /> Đăng nhập
                </Button>
              )}
              {position && (
                <button
                  type="button"
                  className="vp-text-button"
                  onClick={() => {
                    store(null);
                    setMenu(false);
                  }}
                >
                  <RotateCcw size={15} aria-hidden="true" /> Cho Veggie đi dạo lại
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}
