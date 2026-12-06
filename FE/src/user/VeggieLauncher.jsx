import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  LogIn,
  MessageCircle,
  NotebookPen,
  PenLine,
  RotateCcw,
  Users,
  X,
  Zap,
} from "lucide-react";
import { VeggieMascot } from "./VeggieMascot";

const storageKey = "veggie-assistant-position";
const greetings = [
  "Bạn cần Veggie giúp gì?",
  "Chưa biết hôm nay nấu gì?",
  "Cùng lên lịch bữa chay nhé?",
  "Bạn muốn tìm món dễ nấu?",
  "Hỏi mình về bữa ăn nhé!",
];

function nextGreeting(previous) {
  const choices = greetings.filter((text) => text !== previous);
  return choices[Math.floor(Math.random() * choices.length)];
}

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

function placeConversation(anchor) {
  const rect = anchor.getBoundingClientRect();
  const dock = document.querySelector(".vp-bottom-nav")?.getBoundingClientRect();
  const floor = dock?.height ? dock.top : window.innerHeight;
  const edge = 12;
  const width = Math.min(344, window.innerWidth - edge * 2);
  const center = rect.left + rect.width / 2;
  const left = Math.max(edge, Math.min(center - width / 2, window.innerWidth - width - edge));
  const above = rect.top - edge * 2;
  const below = floor - rect.bottom - edge * 2;
  const openBelow = below > above && above < 252;
  const available = openBelow ? below : above;
  const style = { left, width, maxHeight: Math.min(340, available) };
  if (available < 140) {
    style.top = edge;
    style.maxHeight = Math.min(340, floor - edge * 2);
  } else if (openBelow) {
    style.top = rect.bottom + edge;
  } else {
    style.bottom = window.innerHeight - rect.top + edge;
  }
  return style;
}

export function VeggieLauncher({ go, screen, user }) {
  const [position, setPosition] = useState(storedPosition);
  const [roamX, setRoamX] = useState(0);
  const [facing, setFacing] = useState("left");
  const [walking, setWalking] = useState(false);
  const [hovered, setHovered] = useState(false);
  const button = useRef(null);
  const balloon = useRef(null);
  const titleId = useId();
  const panelId = useId();
  const gesture = useRef(null);
  const skipClick = useRef(false);
  const [dragging, setDragging] = useState(null);
  const [pose, setPose] = useState(null);
  const [conversation, setConversation] = useState(false);
  const [placement, setPlacement] = useState(null);
  const [greeting, setGreeting] = useState(nextGreeting);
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
  const conversationOpen = conversation && !hideOnMobileForm;
  const conversationPlaced = placement != null;

  const inPlanner = ["planner", "create-plan", "create-mealplan", "meal-history"].includes(screen);
  const showGreeting = !inPlanner
    && !["user-nutrition", "article-detail", "notifications", "scan"].includes(screen)
    && !(narrow && ["community", "videos", "video-detail", "user-posts"].includes(screen));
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
    setConversation(false);
    go(target, id, query);
  };

  const close = () => {
    setConversation(false);
    button.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    setConversation(false);
  }, [screen, hideOnMobileForm]);

  useEffect(() => {
    if (conversationOpen || dragging || hovered || hideOnMobileForm) return;
    const timer = setInterval(() => {
      if (!document.hidden) setGreeting(nextGreeting);
    }, 14000);
    return () => clearInterval(timer);
  }, [conversationOpen, dragging, hovered, hideOnMobileForm]);

  useLayoutEffect(() => {
    if (!conversationOpen) return;
    const place = () => {
      if (button.current) setPlacement(placeConversation(button.current));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [conversationOpen, position]);

  useLayoutEffect(() => {
    if (!conversationOpen || !conversationPlaced) return;
    balloon.current?.focus({ preventScroll: true });
    const outside = (event) => {
      if (!balloon.current?.contains(event.target) && !button.current?.contains(event.target)) {
        setConversation(false);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [conversationOpen, conversationPlaced]);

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
    if (position || dragging || hovered || conversationOpen || prefersReducedMotion()) {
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
  }, [position, dragging, hovered, conversationOpen]);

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

  const activePose = pose || ((hovered || conversationOpen) && !dragging ? "happy" : null);
  const sayRight = position && position.x < window.innerWidth / 2;
  const inlineStyle = position
    ? { left: position.x, top: position.y, right: "auto", bottom: "auto" }
    : roamX !== 0
      ? { transform: `translate3d(${roamX.toFixed(1)}px, 0, 0)` }
      : undefined;

  if (hideOnMobileForm) return null;

  return (
    <>
      <span id="vp-veggie-move-hint" className="vp-visually-hidden">
        Bấm để trò chuyện với Veggie. Kéo hoặc dùng phím mũi tên để di chuyển.
      </span>
      <button
        ref={button}
        type="button"
        className="vp-veggie-launcher"
        aria-label="Hỏi Veggie"
        aria-describedby="vp-veggie-move-hint"
        title="Bấm để trò chuyện hoặc kéo Veggie đi dạo"
        aria-haspopup="dialog"
        aria-expanded={conversationOpen}
        aria-controls={conversationOpen ? panelId : undefined}
        data-say-right={sayRight || undefined}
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
          if (conversationOpen) setConversation(false);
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
          setConversation((current) => !current);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (conversationOpen) close();
            else store(null);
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
        {!conversationOpen && !dragging && showGreeting && <span className="vp-veggie-greeting" aria-hidden="true" key={greeting}>{greeting}</span>}
      </button>
      {conversationOpen && (
        <div ref={balloon} role="dialog" id={panelId} aria-labelledby={titleId} tabIndex={-1}
          className="vp-veggie-conversation" style={placement ?? { visibility: "hidden" }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              close();
            }
          }}>
          <div className="vp-veggie-conversation-head">
            <h2 id={titleId}>Veggie</h2>
            {position && <button type="button" className="vp-icon" aria-label="Cho Veggie đi dạo lại"
              title="Cho Veggie đi dạo lại" onClick={() => { store(null); close(); }}>
              <RotateCcw size={16} aria-hidden="true" />
            </button>}
            <button type="button" className="vp-icon" aria-label="Đóng hội thoại Veggie" onClick={close}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="vp-veggie-line">
            <VeggieMascot pose="happy" />
            <p>{greeting}</p>
          </div>
          <div role="group" aria-label="Trả lời Veggie" className="vp-veggie-replies">
              <button type="button"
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
                    : "Mở Chat"}
              </button>
              {user && !["create-plan", "create-mealplan"].includes(screen) && (
                <button type="button" onClick={() => open("create-plan", "quick")}>
                  <Zap size={18} aria-hidden="true" /> Tạo nhanh thực đơn
                </button>
              )}
              {!user && screen !== "planner" && (
                <button type="button" onClick={() => open("planner")}>
                  <CalendarDays size={18} aria-hidden="true" /> Lên thực đơn chay
                </button>
              )}
              {screen !== shortcutTarget && (
                <button type="button" onClick={() => open(shortcutTarget)}>
                  <ShortcutIcon size={18} aria-hidden="true" /> {shortcutLabel}
                </button>
              )}
              {!user && (
                <button type="button" onClick={() => open("login")}>
                  <LogIn size={18} aria-hidden="true" /> Đăng nhập
                </button>
              )}
          </div>
        </div>
      )}
    </>
  );
}
