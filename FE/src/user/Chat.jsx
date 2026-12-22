import { useChatVoice } from "./useChatVoice";
import { displayMessage } from "../api/feedback.js";
import { useState, useEffect, useRef, useCallback } from "react";
import { Mic, CircleStop, Volume2, ArrowDown, ArrowRight, Send, History, Plus, Copy, Check, Camera, X, BookOpen, Bookmark, CalendarDays, CookingPot, HeartPulse, CirclePlay, ExternalLink } from "lucide-react";
import { VideoRecipeCard, videoAt } from "./VideoRecipeCard";
import { ChatSteps, ChatStepsLog, usePacedSteps } from "./ChatSteps";
import { sendChatMessage } from "./chatStream";
import { VeggieMascot } from "./VeggieMascot";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useResource, Button, Notice, PageHeading, Dialog, RecipeSuggestions, State } from "./ui";
import { listOf, userError, isUnavailableChat, validatePhoto, safeImage, statusLabel, vietnamDate } from "./data";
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
  pre: ({ children }) => (
    <pre tabIndex={0} aria-label="Đoạn văn bản định dạng sẵn">{children}</pre>
  ),
  img: ({ src, alt }) => (
    <a href={src} target="_blank" rel="noopener noreferrer">
      {alt || "Xem ảnh đính kèm"}
    </a>
  ),
};

function Answer({ voice, messageId, content, steps, elapsedMs, citations, videoRecipe, open, go }) {
  const [copyState, setCopyState] = useState("");
  const sources = Array.isArray(citations) ? citations.filter((source) => source?.title) : [];
  const playing = voice.reading === messageId;
  const body = sources.length ? content.split("\n\n**Nguồn tham khảo:**\n", 1)[0] : content;
  // Tóm tắt video: hiện thẻ công thức (nguyên liệu + các bước, xem video ngay trong chat) thay cho bảng Markdown.
  const videoCard = videoRecipe?.status === "ready";
  return (
    <>
      <ChatStepsLog steps={steps} elapsedMs={elapsedMs} />
      {videoCard ? (
        <VideoRecipeCard recipe={videoRecipe} />
      ) : (
        <div className="vp-chat-answer-body">
          <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
            {body}
          </ReactMarkdown>
        </div>
      )}
      {sources.length > 0 && <div className="vp-veggie-sources">
        <span>Nguồn trong VeggieAI</span>
        <ul>{sources.map((source) => {
          const recipe = source.type === "recipe" && Number.isSafeInteger(source.id) && source.id > 0;
          const journal = source.type === "nutrition" && /^\d{4}-\d{2}-\d{2}$/.test(source.date ?? "");
          const profile = source.type === "profile";
          const saved = source.type === "saved";
          const plan = source.type === "plan";
          const video = source.type === "video" && /^[A-Za-z0-9_-]{11}$/.test(videoRecipe?.videoId ?? "");
          if (video)
            return (
              <li key={source.index}>
                <a href={videoAt(videoRecipe.videoId, 0)} target="_blank" rel="noopener noreferrer">
                  <CirclePlay size={16} aria-hidden="true" /><span>{source.title}</span><ExternalLink size={14} aria-hidden="true" />
                </a>
              </li>
            );
          const route = recipe ? "article-detail" : profile ? "user-profile" : saved ? "user-collection" : plan ? "planner" : "user-nutrition";
          const id = recipe ? `r${source.id}` : journal ? source.date : plan && Number.isSafeInteger(source.id) && source.id > 0 ? source.id : undefined;
          const date = plan && id && /^\d{4}-\d{2}-\d{2}$/.test(source.date ?? "") ? source.date : undefined;
          const params = new URLSearchParams();
          if (id) params.set("id", id);
          if (date) params.set("date", date);
          const href = `/${route}${params.size ? `?${params}` : ""}`;
          const Icon = recipe ? CookingPot : profile ? HeartPulse : saved ? Bookmark : CalendarDays;
          return (
            <li key={source.index}>
              {recipe || journal || profile || saved || plan
                ? <a href={href} onClick={(event) => {
                  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  if (recipe) open(id);
                  else go(route, id, date ? { date } : undefined);
                }}><Icon size={16} aria-hidden="true" /><span>{source.title}</span><ArrowRight size={15} aria-hidden="true" /></a>
                : <span>{source.title}</span>}
            </li>
          );
        })}</ul>
      </div>}
      <div className="vp-answer-tools">
        {voice.read && (body || videoCard) && <button type="button" className="vp-text-button"
          aria-label={playing ? "Dừng đọc" : "Đọc câu trả lời"} disabled={voice.listening}
          onClick={() => voice.read(messageId, videoCard ? [videoRecipe.title, videoRecipe.summary,
            videoRecipe.vegetarianNote, ...(videoRecipe.allergyWarnings || []),
            ...(videoRecipe.ingredients || []).map(item => [item.name, item.amount, item.substitute].filter(Boolean).join(" ")),
            ...(videoRecipe.steps || []).map(step => step.text)].filter(Boolean).join(". ") : body)}>
          {playing ? <CircleStop size={17} /> : <Volume2 size={17} />}
          {playing ? "Dừng đọc" : "Nghe"}
        </button>}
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
      </div>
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
      {scan?.message && <p>{displayMessage(scan.message, "Hãy kiểm tra lại nguyên liệu nhận diện được.")}</p>}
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
            onClick={() => select(s.id, s.planId)}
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
function ChatPlanPicker({ close, onChoose }) {
  const plans = useResource((signal) => request("/meal-plans?page=1&pageSize=12", undefined, undefined, signal), []);
  return <Dialog className="vp-plan-item-sheet" title="Chọn thực đơn để hỏi" close={close}>
    <div className="vp-plan-dialog">
      <p>Thực đơn được gắn vào một cuộc trò chuyện mới.</p>
      <State resource={plans} empty="Bạn chưa có thực đơn đã lưu." emptyAction={<Button secondary onClick={() => onChoose(null)}>Tạo nhanh</Button>}>
        <div className="vp-plan-recipe-results">
          {listOf(plans.data).map((plan) => <button key={plan.id} type="button" onClick={() => onChoose(plan.id)}>
            <strong>{plan.startDate.split("-").reverse().join("/")} – {plan.endDate.split("-").reverse().join("/")}</strong>
            <small>{plan.endDate < vietnamDate() && plan.status === "active" ? "Đã kết thúc" : statusLabel(plan.status)} · {plan.itemCount} món</small>
          </button>)}
        </div>
      </State>
    </div>
  </Dialog>;
}

export function Chat({ open, go, initialPlanId = null, initialPrompt = "", initialDate }) {
  const sessions = useResource(
    (signal) => request("/chat/sessions", undefined, undefined, signal),
    [],
  );
  const [session, setSession] = useState(null);
  const [planId, setPlanId] = useState(initialPlanId);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState(initialPrompt);
  const voice = useChatVoice(session, setText);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [planPicker, setPlanPicker] = useState(false);
  const planContext = useResource((signal) => planId
    ? request(`/meal-plans/${planId}`, undefined, undefined, signal)
    : Promise.resolve(null), [planId]);
  const [photo, setPhoto] = useState(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const photoInput = useRef(null);
  const lastScan = useRef(null);
  const pendingSends = useRef(new Map());
  const end = useRef();
  const followLatest = useRef(true);
  const showAnswerStart = useRef(false);
  const [awayFromLatest, setAwayFromLatest] = useState(false);
  const composer = useRef(null);
  const lock = useRef(false);
  const workspace = useRef(null);
  const progress = usePacedSteps();
  const scrollToEnd = useCallback(() => {
    const container = end.current?.parentElement;
    container?.scrollTo({ top: container.scrollHeight, behavior: "instant" });
  }, []);
  const resumeFollowing = () => {
    followLatest.current = true;
    setAwayFromLatest(false);
  };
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
    const showStart = showAnswerStart.current;
    showAnswerStart.current = false;
    if (!followLatest.current) return;
    const log = end.current?.parentElement;
    const answer = showStart && log?.querySelector("[data-latest-answer]");
    if (answer && answer.offsetHeight > log.clientHeight) {
      const top = log.scrollTop + answer.getBoundingClientRect().top - log.getBoundingClientRect().top;
      log.scrollTo({ top, behavior: "instant" });
    } else {
      scrollToEnd();
    }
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
  const select = async (id, linkedPlan) => {
    if (lock.current) return;
    lock.current = true;
    setBusy("history");
    setError("");
    try {
      const data = await request(`/chat/sessions/${id}/messages`);
      const history = listOf(data);
      resumeFollowing();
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
      setPlanId(linkedPlan || null);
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
    if (voice.listening || (!text.trim() && !photo) || lock.current) return;
    lock.current = true;
    resumeFollowing();
    setBusy("send");
    setError("");
    progress.reset();
    const startedAt = performance.now();
    let content = text.trim();
    let scan = null;
    let id = session;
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
      if (!id) {
        const data = await request("/chat/sessions", planId ? { planId } : {});
        id = data?.id;
        if (!id) throw new Error("Chưa thể tạo cuộc trò chuyện.");
        setSession(id);
      }
      const previous = pendingSends.current.get(id);
      if (previous?.content === content) {
        const saved = listOf(await request(`/chat/sessions/${id}/messages`));
        const userIndex = saved.findIndex((message) => message.sender === "user" &&
          message.content === content && !previous.ids.has(message.id));
        if (userIndex >= 0) {
          const reply = saved[userIndex + 1];
          if (!reply || reply.sender !== "ai")
            throw new Error("Máy chủ đã nhận câu hỏi. Thử lại sau để tải câu trả lời.");
          if (typeof reply.content === "string" && reply.content.trim() && !isUnavailableChat(reply.content)) {
            showAnswerStart.current = true;
            setMessages(saved);
            pendingSends.current.delete(id);
            setText("");
            setPhoto(null);
            lastScan.current = null;
            sessions.reload();
            return;
          }
        }
      }
      pendingSends.current.set(id, { content, ids: new Set(messages.map((message) => message.id)) });
      const reply = await sendChatMessage(id, content, { onStep: progress.push });
      const steps = progress.snapshot();
      const elapsedMs = performance.now() - startedAt;
      if (
        typeof reply?.aiMessage?.content !== "string" ||
        !reply.aiMessage.content.trim()
      )
        throw new Error("Chưa nhận được câu trả lời. Bạn có thể thử lại.");
      pendingSends.current.delete(id);
      if (isUnavailableChat(reply.aiMessage.content)) {
        setError("Trợ lý đang bận. Bạn có thể thử gửi lại sau.");
        sessions.reload();
        return;
      }
      showAnswerStart.current = true;
      setMessages((previous) => [
        ...previous,
        {
          ...(reply.userMessage || { sender: "user", content }),
          scan,
          photo: safeImage(scan?.imageUrl),
        },
        {
          ...reply.aiMessage,
          citations: reply.aiMessage.citations ?? reply.citations,
          steps,
          elapsedMs,
        },
      ]);
      setText("");
      setPhoto(null);
      lastScan.current = null;
      sessions.reload();
    } catch (err) {
      if (err.status >= 400 && err.status < 500 && err.status !== 408) pendingSends.current.delete(id);
      const recovering = pendingSends.current.get(id)?.content === content;
      const message = err.status === 429 && !/_DAILY_LIMIT$/.test(err.data?.errors?.[0])
        ? `Bạn gửi hơi nhanh. Thử gửi lại ${err.retryAfterSeconds ? `sau ${Math.ceil(err.retryAfterSeconds)} giây` : "sau ít phút"}.`
        : userError(err);
      setError(message + (recovering ? " Veggie sẽ kiểm tra lịch sử trước khi gửi lại." : ""));
    } finally {
      lock.current = false;
      setBusy(null);
      progress.reset();
    }
  };
  const lastSources = listOf(messages.at(-1)?.citations);
  const recipeSourceCount = lastSources.filter((source) => source?.type === "recipe").length;
  const hasProfileSource = lastSources.some((source) => source?.type === "profile" && source.id > 0);
  let followups = ["Thực đơn hôm nay có món gì?"];
  if (recipeSourceCount)
    followups = recipeSourceCount === 1 ? ["Món này nấu thế nào?", "Gợi ý món khác"] : ["Món đầu tiên nấu thế nào?", "Món thứ hai nấu thế nào?"];
  if (lastSources.some((source) => source?.type === "plan" && source.id > 0))
    followups = recipeSourceCount ? ["Món đầu tiên nấu thế nào?", "Còn ngày mai?"] : ["Còn bữa trưa?", "Còn ngày mai?"];
  if (hasProfileSource)
    followups = ["Tôi đã khai dị ứng gì?", "Mục tiêu dinh dưỡng của tôi là gì?"];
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
            disabled={voice.listening || !!busy}
            aria-label="Cuộc trò chuyện mới"
            onClick={() => {
              resumeFollowing();
              setSession(null);
              setPlanId(null);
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
            onScroll={(event) => {
              const node = event.currentTarget;
              followLatest.current = node.scrollHeight - node.scrollTop - node.clientHeight < 64;
              setAwayFromLatest(!followLatest.current);
            }}
          >
            {!messages.length && !busy && (
              <div className="vp-chat-welcome vp-veggie-welcome">
                <header className="vp-chat-intro">
                  <div className="vp-veggie-portrait"><VeggieMascot /></div>
                  <div>
                    <h2>Bạn muốn nấu gì hôm nay?</h2>
                    <p>Hỏi về món chay, bữa hôm nay hoặc hồ sơ của bạn.</p>
                  </div>
                </header>
                <div className="vp-chat-starters" aria-label="Câu hỏi gợi ý" role="group">
                  {(planId ? [
                    "Tóm tắt thực đơn đã gắn",
                    "Thực đơn hôm nay có món gì?",
                  ] : [
                    "Hồ sơ sức khỏe của tôi có gì?",
                    "Hôm nay tôi đã ăn thế nào?",
                    "Thực đơn hôm nay có món gì?",
                    "Chọn một món ngẫu nhiên cho tôi",
                  ]).map((q) => (
                    <button
                      key={q}
                      onClick={() => {
                        setText(q);
                        composer.current?.focus();
                      }}
                    >
                      {q}
                      <ArrowRight size={14} aria-hidden="true" />
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setText("Tóm tắt công thức từ video: ");
                      composer.current?.focus();
                    }}
                  >
                    Tóm tắt video YouTube
                    <CirclePlay size={15} aria-hidden="true" />
                  </button>
                </div>
                <nav className="vp-veggie-shortcuts" aria-label="Tiện ích bếp chay">
                  <a href="/discover" onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault(); go("discover");
                  }}><BookOpen size={15} aria-hidden="true" /> Kho món</a>
                  <a href="/planner" onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault(); go("planner");
                  }}><CalendarDays size={15} aria-hidden="true" /> Thực đơn</a>
                </nav>
              </div>
            )}
            {messages.map((m, i) => (
                <article
                  key={m.id || i}
                  className={`vp-message ${m.sender === "user" ? "own" : ""}`}
                  data-latest-answer={m.sender === "ai" && i === messages.length - 1 ? "" : undefined}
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
                      <Answer voice={voice} messageId={m.id ?? i}
                        content={m.content}
                        steps={m.steps}
                        elapsedMs={m.elapsedMs}
                        citations={m.citations}
                        videoRecipe={m.videoRecipe}
                        open={open}
                        go={go}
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
          {awayFromLatest && <button type="button" className="vp-text-button vp-chat-latest" onClick={() => {
            end.current?.parentElement?.focus({ preventScroll: true });
            resumeFollowing();
            scrollToEnd();
          }}><ArrowDown size={15} aria-hidden="true" /> Tin nhắn mới nhất</button>}
          {error && <Notice error>{error}</Notice>}
          <div className="vp-chat-context">
            {planId && !planContext.error && <button type="button" className="vp-text-button" disabled={!!busy}
              onClick={() => go("planner", planId, initialDate && planId === initialPlanId ? { date: initialDate } : {})}>
              <CalendarDays size={16} aria-hidden="true" />
              {planId === initialPlanId ? "Về thực đơn" : "Thực đơn đã gắn"}
              {planContext.data?.startDate && <small>{planContext.data.startDate.slice(5).split("-").reverse().join("/")}</small>}
            </button>}
            {planId && planContext.error?.status === 404 && <small>Thực đơn đã gắn không còn.</small>}
            <button type="button" className="vp-text-button" disabled={!!busy} onClick={() => setPlanPicker(true)}>
              <Plus size={16} aria-hidden="true" /> {planId ? "Hỏi thực đơn khác" : "Hỏi về thực đơn"}
            </button>
          </div>
          {!busy && !awayFromLatest && !voice.listening &&
            !error &&
            !text &&
            messages.at(-1)?.sender !== "user" &&
            messages.length > 0 && (
              <div
                className="vp-chat-followups"
                role="group"
                aria-label="Gợi ý hỏi tiếp"
              >
                {followups.map((question) => (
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
          {(voice.error || voice.listening) && <span role="status" className="vp-voice-status">
            {voice.error || "Đang nghe…"}
          </span>}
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
                  ? "Hỏi tiếp Veggie…"
                  : "Hỏi Veggie về bữa ăn…"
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
              readOnly={voice.listening || busy === "send"}
              value={text}
              onChange={(e) => { voice.clear(); setText(e.target.value); }}
            />
            {voice.dictate && <button type="button" className="vp-icon" disabled={!!busy || (!voice.listening && text.length >= 2000)}
              aria-label={voice.listening ? "Dừng nghe" : "Nhập bằng giọng nói"}
              title={voice.listening ? "Dừng nghe" : "Nhập bằng giọng nói"} onClick={voice.dictate}>
              {voice.listening ? <CircleStop size={20} /> : <Mic size={20} />}
            </button>}
            <Button disabled={voice.listening || busy || (!text.trim() && !photo)} aria-label="Gửi tin nhắn">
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
      {planPicker && <ChatPlanPicker close={() => setPlanPicker(false)} onChoose={(id) => {
        setPlanPicker(false);
        if (id == null) {
          go("create-plan", "quick");
          return;
        }
        if (!session && !messages.length && id === planId) return;
        if (session || messages.length) {
          resumeFollowing();
          setSession(null);
          setMessages([]);
          setPhoto(null);
          lastScan.current = null;
          setText("");
        }
        setError("");
        setPlanId(id);
      }} />}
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
