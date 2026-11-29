import { useState, useEffect, useRef, useCallback } from "react";
import { ArrowRight, Send, History, Plus, Copy, Check, Camera, X } from "lucide-react";
import { ChatSteps, ChatStepsLog, usePacedSteps, useReveal } from "./ChatSteps";
import { sendChatMessage } from "./chatStream";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useResource, Button, Notice, PageHeading, Dialog, RecipeSuggestions } from "./ui";
import { listOf, userError, isUnavailableChat, validatePhoto, safeImage } from "./data";
import { request } from "./api";
function historyPreview(message) {
  if (!message || isUnavailableChat(message))
    return "Cuộc trò chuyện chưa có phản hồi";
  return message
    .replace(/[*_`#>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

const markdownComponents = {
  table: ({ children }) => (
    <div
      className="vp-chat-table"
      tabIndex={0}
      role="region"
      aria-label="Bảng trong câu trả lời"
    >
      <table>{children}</table>
    </div>
  ),
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noopener noreferrer">
      {alt || "Xem ảnh đính kèm"}
    </a>
  ),
};

function Answer({ content, fresh, steps, elapsedMs, onGrow }) {
  const [copyState, setCopyState] = useState("");
  const { visible, done } = useReveal(content, !!fresh);
  useEffect(() => {
    if (fresh) onGrow?.();
  }, [visible, fresh, onGrow]);
  return (
    <>
      <ChatStepsLog steps={steps} elapsedMs={elapsedMs} />
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={markdownComponents}
      >
        {visible}
      </ReactMarkdown>
      {done && <div className="vp-answer-tools">
        <button
          type="button"
          className="vp-text-button"
          aria-label="Sao chép câu trả lời"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(content);
              setCopyState("Đã sao chép");
            } catch {
              setCopyState(
                "Chưa sao chép được. Bạn có thể chọn văn bản để sao chép.",
              );
            }
          }}
        >
          {copyState === "Đã sao chép" ? (
            <Check size={14} />
          ) : (
            <Copy size={14} />
          )}{" "}
          Sao chép
        </button>
        <span role="status">{copyState}</span>
      </div>}
    </>
  );
}

function ScanBubble({ scan, photo, open }) {
  const items = scan?.detectedItems || [];
  return (
    <div className="vp-chat-scan">
      {photo && <img src={photo} alt="Ảnh bạn đã gửi" />}
      {scan?.dishName && <p><strong>{scan.dishName}</strong></p>}
      {items.length > 0 && (
        <ul className="vp-chat-scan-items" aria-label="Nguyên liệu nhận diện được">
          {items.map((it, i) => (
            <li key={i} data-unknown={it.ingredientId == null ? "" : undefined}>
              {it.nameVi || it.name}
            </li>
          ))}
        </ul>
      )}
      {scan?.message && <p>{scan.message}</p>}
      <RecipeSuggestions recipes={scan?.suggestedRecipes} limit={3} open={open} />
    </div>
  );
}

function ChatHistory({ sessions, session, busy, select }) {
  return (
    <>
      {sessions.loading ? (
        <p role="status">Đang tải…</p>
      ) : sessions.error ? (
        <>
          <p>{userError(sessions.error)}</p>
          <button className="vp-text-button" onClick={sessions.reload}>
            Thử lại
          </button>
        </>
      ) : listOf(sessions.data).length ? (
        listOf(sessions.data).map((s) => (
          <button
            key={s.id}
            disabled={busy}
            aria-pressed={session === s.id}
            onClick={() => select(s.id)}
          >
            {historyPreview(s.lastMessage)}
            <small>{new Date(s.createdAt).toLocaleDateString("vi-VN")}</small>
          </button>
        ))
      ) : (
        <p>Chưa có cuộc trò chuyện.</p>
      )}
    </>
  );
}
export function Chat({ open }) {
  const sessions = useResource(
    (signal) => request("/chat/sessions", undefined, undefined, signal),
    [],
  );
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const photoInput = useRef(null);
  const lastScan = useRef(null);
  const end = useRef();
  const composer = useRef(null);
  const lock = useRef(false);
  const workspace = useRef(null);
  const progress = usePacedSteps();
  const scrollToEnd = useCallback((smooth = true) => {
    const container = end.current?.parentElement;
    container?.scrollTo({
      top: container.scrollHeight,
      behavior:
        !smooth || window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
    });
  }, []);
  const followAnswer = useCallback(() => scrollToEnd(false), [scrollToEnd]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const root = workspace.current?.closest(".vp-screen-chatbot");
    if (!viewport || !root) return;
    const resize = () => {
      root.style.setProperty("--chat-viewport-height", viewport.height + "px");
      root.toggleAttribute(
        "data-chat-keyboard",
        window.innerHeight - viewport.height > 120,
      );
    };
    resize();
    viewport.addEventListener("resize", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      root.style.removeProperty("--chat-viewport-height");
      root.removeAttribute("data-chat-keyboard");
    };
  }, []);
  useEffect(() => {
    const input = composer.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = Math.min(144, Math.max(44, input.scrollHeight)) + "px";
  }, [text]);
  useEffect(() => {
    scrollToEnd();
  }, [messages, busy, progress.steps, scrollToEnd]);
  useEffect(() => {
    if (!photo) {
      setPhotoUrl("");
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const choosePhoto = (e) => {
    const next = e.target.files?.[0];
    e.target.value = "";
    if (!next) return;
    const message = validatePhoto(next);
    setError(message);
    if (!message) {
      lastScan.current = null;
      setPhoto(next);
    }
  };
  const select = async (id) => {
    if (lock.current) return;
    lock.current = true;
    setBusy("history");
    setError("");
    try {
      const data = await request(`/chat/sessions/${id}/messages`);
      const history = listOf(data);
      setMessages(
        history.filter(
          (m) => m.sender === "user" || !isUnavailableChat(m.content),
        ),
      );
      if (
        history.some((m) => m.sender !== "user" && isUnavailableChat(m.content))
      )
        setError("Có câu hỏi chưa nhận được phản hồi từ trợ lý.");
      setSession(id);
      setHistoryOpen(false);
    } catch (e) {
      setError(userError(e));
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };
  const send = async (e) => {
    e.preventDefault();
    if ((!text.trim() && !photo) || lock.current) return;
    lock.current = true;
    setBusy("send");
    setError("");
    progress.reset();
    const startedAt = performance.now();
    let content = text.trim();
    let scan = null;
    const scanStep = { step: "scan", label: "Nhận diện ảnh nguyên liệu" };
    try {
      if (photo) {
        scan = lastScan.current?.file === photo ? lastScan.current.result : null;
        progress.push({ ...scanStep, status: "running" });
        if (!scan) {
          const form = new FormData();
          form.append("Image", photo);
          try {
            scan = await request("/scans", form);
          } catch (scanError) {
            progress.push({ ...scanStep, status: "error" });
            throw scanError;
          }
        }
        if (!scan?.scanId || !Array.isArray(scan.detectedItems))
          throw new Error("Chưa nhận diện được ảnh. Vui lòng thử lại.");
        const names = scan.detectedItems
          .filter((item) => item.freshness !== "spoiled" && item.isVegetarian !== false)
          .map((i) => i.nameVi || i.name)
          .filter(Boolean);
        if (!names.length && !scan.dishName)
          throw new Error(
            scan.message ||
              "Chưa nhận diện được nguyên liệu. Thử ảnh rõ và đủ sáng hơn.",
          );
        progress.push({
          ...scanStep,
          status: "done",
          detail: [scan.dishName, names.length ? `${names.length} nguyên liệu` : null]
            .filter(Boolean)
            .join(" · "),
        });
        const seen = scan.dishName
          ? `Món trong ảnh: ${scan.dishName}${names.length ? `; nguyên liệu: ${names.join(", ")}` : ""}`
          : `Nguyên liệu trong ảnh: ${names.join(", ")}`;
        lastScan.current = { file: photo, result: scan };
        const question = content || "Gợi ý món chay từ ảnh này.";
        const context = `\n\n[${seen.slice(0, 600)}]`;
        if (question.length + context.length > 2000)
          throw new Error(`Ảnh cần thêm chỗ cho kết quả nhận diện. Rút câu hỏi xuống ${2000 - context.length} ký tự rồi gửi lại.`);
        content = question + context;
      }
      let id = session;
      if (!id) {
        const data = await request("/chat/sessions", {});
        id = data?.id;
        if (!id) throw new Error("Chưa thể tạo cuộc trò chuyện.");
        setSession(id);
      }
      const reply = await sendChatMessage(id, content, { onStep: progress.push });
      await progress.settle();
      const steps = progress.snapshot();
      const elapsedMs = performance.now() - startedAt;
      if (
        typeof reply?.aiMessage?.content !== "string" ||
        !reply.aiMessage.content.trim()
      )
        throw new Error("Chưa nhận được câu trả lời. Bạn có thể thử lại.");
      if (isUnavailableChat(reply.aiMessage.content)) {
        setError("Trợ lý đang bận. Bạn có thể thử gửi lại sau.");
        sessions.reload();
        return;
      }
      setMessages((previous) => [
        ...previous,
        {
          ...(reply.userMessage || { sender: "user", content }),
          scan,
          photo: safeImage(scan?.imageUrl),
        },
        {
          ...reply.aiMessage,
          // Chỉ chạy chữ dần khi có tiến độ từ máy chủ (stream); BE cũ trả lời một lần như trước.
          fresh: steps.some((s) => s.step !== "scan"),
          steps,
          elapsedMs,
        },
      ]);
      setText("");
      setPhoto(null);
      lastScan.current = null;
      sessions.reload();
    } catch (err) {
      setError(userError(err));
    } finally {
      lock.current = false;
      setBusy(null);
      progress.reset();
    }
  };
  return (
    <>
      <PageHeading title="Trợ lý bếp chay">
        <div className="vp-chat-heading-actions">
          <button
            className="vp-icon vp-chat-history-toggle"
            aria-label="Trò chuyện gần đây"
            disabled={!!busy}
            onClick={() => setHistoryOpen(true)}
          >
            <History size={20} />
          </button>
          <Button
            secondary
            disabled={!!busy}
            aria-label="Cuộc trò chuyện mới"
            onClick={() => {
              setSession(null);
              setMessages([]);
              setText("");
              setPhoto(null);
              lastScan.current = null;
              setError("");
              composer.current?.focus();
            }}
          >
            <Plus size={19} aria-hidden="true" />
            <span>Cuộc trò chuyện mới</span>
          </Button>
        </div>
      </PageHeading>
      <div className="vp-chat-layout" ref={workspace}>
        <aside className="vp-chat-history">
          <h2>Gần đây</h2>
          <ChatHistory
            sessions={sessions}
            session={session}
            busy={busy}
            select={select}
          />
        </aside>
        <section className="vp-chat">
          <div
            className="vp-messages"
            role="log"
            aria-label="Tin nhắn"
            tabIndex={0}
            aria-busy={busy === "history"}
          >
            {!messages.length && !busy && (
              <div className="vp-chat-welcome">
                <img
                  src="/images/brand/basil-sprout.webp"
                  alt=""
                  width="48"
                  height="48"
                />
                <h2>Bạn đang muốn nấu gì?</h2>
                <p>
                  Hỏi cách thay nguyên liệu, gợi ý món chay hoặc cách chuẩn bị
                  bữa ăn.
                </p>
                {[
                  "Gợi ý bữa tối chay với đậu hũ",
                  "Thay trứng khi làm bánh như thế nào?",
                ].map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setText(q);
                      composer.current?.focus();
                    }}
                  >
                    {q}
                    <ArrowRight size={15} />
                  </button>
                ))}
              </div>
            )}
            {busy !== "history" &&
              messages.map((m, i) => (
                <article
                  key={m.id || i}
                  className={`vp-message ${m.sender === "user" ? "own" : ""}`}
                >
                  <strong>{m.sender === "user" ? "Bạn" : "Trợ lý"}</strong>
                  <div className="vp-prose">
                    {m.sender === "user" ? (
                      <>
                        <p className="vp-chat-user-text">
                          {m.scan ? m.content.replace(/\n\n\[[^\]]*\]$/, "") : m.content}
                        </p>
                        {m.scan && (
                          <ScanBubble scan={m.scan} photo={m.photo} open={open} />
                        )}
                      </>
                    ) : (
                      <Answer
                        content={m.content}
                        fresh={m.fresh}
                        steps={m.steps}
                        elapsedMs={m.elapsedMs}
                        onGrow={followAnswer}
                      />
                    )}
                  </div>
                </article>
              ))}
            {busy === "send" && (
              <article
                className="vp-message own"
                aria-label="Tin nhắn đang gửi"
              >
                <strong>Bạn · đang gửi</strong>
                <div className="vp-prose">
                  <p className="vp-chat-user-text">{text.trim() || "Ảnh nguyên liệu"}</p>
                </div>
              </article>
            )}
            {busy === "send" && <ChatSteps steps={progress.steps} />}
            {busy === "history" && (
              <p role="status">Đang tải cuộc trò chuyện…</p>
            )}
            <div ref={end} />
          </div>
          {error && <Notice error>{error}</Notice>}
          {!busy &&
            !error &&
            !text &&
            messages.at(-1)?.sender !== "user" &&
            messages.length > 0 && (
              <div
                className="vp-chat-followups"
                role="group"
                aria-label="Gợi ý hỏi tiếp"
              >
                {[
                  "Tóm tắt thành các bước ngắn",
                  "Có thể thay nguyên liệu nào?",
                ].map((question) => (
                  <button
                    key={question}
                    onClick={() => {
                      setText(question);
                      composer.current?.focus();
                    }}
                  >
                    {question}
                    <Plus size={13} />
                  </button>
                ))}
              </div>
            )}
          {photoUrl && (
            <div className="vp-chat-attach">
              <img src={photoUrl} alt="Ảnh sẽ gửi" />
              <button
                type="button"
                className="vp-icon"
                aria-label="Bỏ ảnh"
                disabled={busy === "send"}
                onClick={() => {
                  setPhoto(null);
                  lastScan.current = null;
                  setError("");
                }}
              >
                <X size={16} />
              </button>
            </div>
          )}
          <form className="vp-chat-form" onSubmit={send}>
            <button
              type="button"
              className="vp-icon vp-chat-photo"
              aria-label="Đính kèm ảnh nguyên liệu"
              title="Đính kèm ảnh nguyên liệu"
              disabled={!!busy}
              onClick={() => photoInput.current?.click()}
            >
              <Camera size={20} />
            </button>
            <input
              ref={photoInput}
              aria-label="Ảnh nguyên liệu"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={!!busy}
              onChange={choosePhoto}
            />
            <textarea
              ref={composer}
              aria-label="Tin nhắn"
              placeholder={
                messages.length
                  ? "Hỏi tiếp về món này…"
                  : "Bạn có nguyên liệu gì, muốn nấu món nào? Có thể đính kèm ảnh."
              }
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  (e.ctrlKey ||
                    e.metaKey ||
                    !window.matchMedia("(pointer: coarse)").matches)
                ) {
                  e.preventDefault();
                  send(e);
                }
              }}
              maxLength={2000}
              rows={1}
              required={!photo}
              readOnly={busy === "send"}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button disabled={busy || (!text.trim() && !photo)} aria-label="Gửi tin nhắn">
              <Send size={19} />
            </Button>
          </form>
          <small className="vp-compose-hint">
            Enter để gửi · Shift + Enter xuống dòng · {text.length}/2000
          </small>
          <small>
            Trợ lý có thể nhầm. Kiểm tra thông tin về dị ứng và sức khỏe trước
            khi áp dụng.
          </small>
        </section>
      </div>
      {historyOpen && (
        <Dialog
          title="Trò chuyện gần đây"
          className="vp-sheet vp-chat-history-sheet"
          busy={busy}
          close={() => setHistoryOpen(false)}
        >
          <ChatHistory
            sessions={sessions}
            session={session}
            busy={busy}
            select={select}
          />
        </Dialog>
      )}
    </>
  );
}
