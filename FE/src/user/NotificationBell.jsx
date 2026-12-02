import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bell, Check, CheckCheck } from "lucide-react";
import { request } from "./api";
import { listOf, userError } from "./data";
import { Dialog, Notice, useResource } from "./ui";

const notificationTypes = {
  post_review: "Duyệt bài viết",
  report_result: "Kết quả báo cáo",
  nutrition_alert: "Nhắc về dinh dưỡng",
};
const timestamp = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit",
});

export function notificationTitle(item) {
  return item.title || (Object.hasOwn(notificationTypes, item.type) && notificationTypes[item.type]) || "Thông báo VeggieAI";
}

export function markNotificationRead(id) {
  return request(id == null ? "/notifications/read-all" : `/notifications/${id}/read`, undefined, "PATCH");
}

function NotificationPreview({ close, go, revision, onChange, unread }) {
  const recent = useResource((signal) => request("/notifications?page=1&pageSize=6", undefined, undefined, signal), [revision]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const mounted = useRef(false);
  const items = listOf(recent.data);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function mark(id) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await markNotificationRead(id);
      onChange();
      return true;
    } catch (exception) {
      setError(userError(exception));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function visit(event, item) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (item && !item.isRead && !(await mark(item.id))) return;
    if (!mounted.current) return;
    close();
    go("notifications", item?.id);
  }

  return <Dialog title="Thông báo" className="vp-notification-dialog" close={close}>
    {(unread > 0 || items.some((item) => !item.isRead)) && <div className="vp-bell-toolbar">
      <button type="button" className="vp-text-button" disabled={busy || recent.loading} onClick={() => mark()}>
        <CheckCheck size={17} aria-hidden="true" /> Đọc tất cả
      </button>
    </div>}
    {error && <Notice error>{error}</Notice>}
    <div className="vp-bell-inbox">
      {recent.loading ? <p role="status">Đang tải thông báo…</p> : recent.error ? (
        <div className="vp-bell-state">
          <p role="alert">Chưa tải được thông báo.</p>
          <button type="button" className="vp-text-button" onClick={recent.reload}>Thử lại</button>
        </div>
      ) : items.length ? (
        <ul>
          {items.map((item) => {
            const date = new Date(item.createdAt);
            return <li key={item.id} data-unread={!item.isRead || undefined}>
              <a href={`/notifications?id=${item.id}`} onClick={(event) => visit(event, item)}>
                <strong>{notificationTitle(item)}</strong>
                <span>{item.content}</span>
                {Number.isFinite(+date) && <time dateTime={item.createdAt}>{timestamp.format(date)}</time>}
              </a>
              {!item.isRead && <button type="button" className="vp-icon vp-bell-mark" disabled={busy}
                title="Đánh dấu đã đọc" aria-label="Đánh dấu đã đọc" onClick={() => mark(item.id)}>
                <Check size={16} aria-hidden="true" />
              </button>}
            </li>;
          })}
        </ul>
      ) : <p className="vp-bell-state">Chưa có thông báo.</p>}
    </div>
    <a href="/notifications" className="vp-bell-footer" onClick={(event) => visit(event)}>
      Xem tất cả thông báo <ArrowRight size={17} aria-hidden="true" />
    </a>
  </Dialog>;
}

export function NotificationBell({ go, revision, onChange }) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const unread = useResource((signal) => request("/notifications/unread-count", undefined, undefined, signal), [revision, refresh]);
  const count = Number(unread.data?.count ?? unread.data);
  useEffect(() => {
    const update = () => {
      if (!document.hidden) setRefresh((value) => value + 1);
    };
    document.addEventListener("visibilitychange", update);
    const timer = setInterval(update, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);

  return <>
    <button type="button" className="vp-icon vp-bell-button" title="Thông báo"
      aria-label={count > 0 ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => {
        setRefresh((value) => value + 1);
        setOpen(true);
      }}>
      <Bell size={20} aria-hidden="true" />
      {count > 0 && <span className="vp-bell-count" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
    </button>
    {open && <NotificationPreview close={() => setOpen(false)} go={go} revision={revision} onChange={onChange} unread={count} />}
  </>;
}
