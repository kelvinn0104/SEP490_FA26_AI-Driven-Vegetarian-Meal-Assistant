import { displayMessage } from "../api/feedback.js";
import { BookmarkMinus, ChevronLeft, ChevronRight, CookingPot, Utensils, Bell, Sparkles } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import {
  useResource,
  Button,
  State,
  Notice,
  PageHeading,
  RecipeImage,
  PageControls,
  NutrientMeter,
  EnergyGauge,
  Dialog,
} from "./ui";
import {
  amount,
  listOf,
  userError,
  isTestContent,
  vietnamDate,
  safeImage,
} from "./data";
import { request } from "./api";
import { RecipeBody, setCommunityRecipeSaved } from "./CommunityRecipe";
import { markNotificationRead, notificationTitle } from "./NotificationBell";
export function Collection({ open, flash, go }) {
  const [tab, setTab] = useState(() =>
    new URLSearchParams(window.location.search).get("tab") === "community" ? "community" : "catalog",
  );
  const choose = (next) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "community") url.searchParams.set("tab", "community");
    else url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  };
  return (
    <>
      <PageHeading title="Món đã lưu">
        <Button secondary onClick={() => go(tab === "community" ? "community" : "discover")}>
          {tab === "community" ? "Xem cộng đồng" : "Khám phá thêm"}
        </Button>
      </PageHeading>
      <div className="vp-saved-tabs" role="tablist" aria-label="Nguồn món đã lưu">
        {[
          ["catalog", "Kho VeggieAI"],
          ["community", "Từ cộng đồng"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`saved-tab-${key}`}
            aria-selected={tab === key}
            aria-controls={`saved-panel-${key}`}
            onClick={() => choose(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`saved-panel-${tab}`} aria-labelledby={`saved-tab-${tab}`}>
        {tab === "catalog" ? (
          <CatalogFavorites open={open} flash={flash} go={go} />
        ) : (
          <CommunitySaved flash={flash} go={go} />
        )}
      </div>
    </>
  );
}

function CatalogFavorites({ open, flash, go }) {
  const [page, setPage] = useState(1);
  const resource = useResource(
    () => request(`/recipes/favorites?page=${page}&pageSize=12`),
    [page],
  );
  const [busy, setBusy] = useState(null);
  const recipes = listOf(resource.data).filter(
    (recipe) => !isTestContent(recipe),
  );
  const remove = async (id) => {
    setBusy(id);
    try {
      await request(
        `/recipes/${encodeURIComponent(id)}/favorite`,
        undefined,
        "DELETE",
      );
      if (recipes.length === 1 && page > 1) setPage(page - 1);
      else resource.reload();
      flash("Đã bỏ lưu món.");
    } catch (e) {
      flash(userError(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <State
        resource={
          resource.loading || resource.error
            ? resource
            : { ...resource, data: recipes }
        }
        empty="Bạn chưa lưu món nào"
        emptyAction={
          <Button onClick={() => go("discover")}>Tìm một món muốn nấu</Button>
        }
      >
        <div className="vp-saved-list">
          {recipes.map((recipe) => (
            <article className="vp-saved-recipe" key={recipe.id}>
              <div className="vp-saved-thumb">
                {safeImage(recipe.imageUrl || recipe.image) ? (
                  <RecipeImage recipe={recipe} />
                ) : (
                  <CookingPot size={24} aria-hidden="true" />
                )}
              </div>
              <div>
                <h2>
                  <button
                    className="vp-text-button"
                    onClick={() => open(recipe.id)}
                  >
                    {recipe.title}
                  </button>
                </h2>
                <small>{amount(recipe.kcalPerServing)} kcal / suất chuẩn</small>
              </div>
              <button
                className="vp-icon"
                disabled={busy != null}
                onClick={() => remove(recipe.id)}
                aria-label={`Bỏ lưu món ${recipe.title}`}
              >
                <BookmarkMinus size={19} />
              </button>
            </article>
          ))}
        </div>
      </State>
      <PageControls
        data={resource.data}
        page={page}
        setPage={setPage}
        disabled={resource.loading}
      />
    </>
  );
}

/** Công thức AI đọc từ bài cộng đồng mà người dùng đã lưu — chỉ để tham khảo, không thuộc kho VeggieAI. */
function CommunitySaved({ flash, go }) {
  const [page, setPage] = useState(1);
  const resource = useResource(
    (signal) => request(`/community/saved-recipes?page=${page}&pageSize=12`, undefined, undefined, signal),
    [page],
  );
  const [busy, setBusy] = useState(null);
  const [openId, setOpenId] = useState(null);
  const items = listOf(resource.data).filter((item) => item?.recipe?.status === "ready");
  const remove = async (item) => {
    setBusy(item.postId);
    try {
      await setCommunityRecipeSaved(item.postId, false);
      if (items.length === 1 && page > 1) setPage(page - 1);
      else resource.reload();
      flash("Đã bỏ lưu công thức.");
    } catch (e) {
      flash(userError(e));
    } finally {
      setBusy(null);
    }
  };
  const openPost = (event, item) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go("post-detail", item.postId);
    window.history.replaceState({}, "", `${location.pathname}${location.search}#post-recipe`);
  };
  return (
    <>
      <State
        resource={resource.loading || resource.error ? resource : { ...resource, data: items }}
        empty="Bạn chưa lưu công thức nào từ cộng đồng"
        emptyAction={<Button onClick={() => go("community")}>Khám phá bài chia sẻ</Button>}
      >
        <p className="vp-saved-note">
          Tóm tắt từ bài chia sẻ của thành viên để tham khảo nhanh — không dùng tính dinh dưỡng hay lập thực đơn tự động.
        </p>
        <div className="vp-saved-list">
          {items.map((item) => {
            const recipe = item.recipe;
            const expanded = openId === item.postId;
            const postPhoto = safeImage(item.postMediaUrl || item.mediaUrl);
            return (
              <article className="vp-saved-recipe vp-saved-community" key={item.postId}>
                <div className="vp-saved-thumb">
                  {postPhoto ? (
                    <RecipeImage recipe={{ imageUrl: postPhoto, title: recipe.title || item.postTitle }} />
                  ) : (
                    <Sparkles size={22} aria-hidden="true" />
                  )}
                </div>
                <div>
                  <h2>
                    <a className="vp-text-button" href={`/post-detail?id=${item.postId}#post-recipe`}
                      onClick={(event) => openPost(event, item)}>
                      {recipe.title || item.postTitle}
                    </a>
                  </h2>
                  <small>
                    Từ bài của {item.authorName || "một thành viên"} · {recipe.ingredients.length} nguyên liệu ·{" "}
                    {recipe.steps.length} bước
                  </small>
                  <button type="button" className="vp-text-button vp-saved-toggle" aria-expanded={expanded}
                    onClick={() => setOpenId(expanded ? null : item.postId)}>
                    {expanded ? "Thu gọn" : "Xem công thức"}
                  </button>
                </div>
                <button
                  className="vp-icon"
                  disabled={busy != null}
                  onClick={() => remove(item)}
                  aria-label={`Bỏ lưu công thức ${recipe.title || item.postTitle}`}
                >
                  <BookmarkMinus size={19} />
                </button>
                {expanded && (
                  <div className="vp-crecipe vp-crecipe-inline">
                    <RecipeBody recipe={recipe} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </State>
      <PageControls data={resource.data} page={page} setPage={setPage} disabled={resource.loading} />
    </>
  );
}
export function Nutrition({ initialDate, returnPlanId, go, flash }) {
  const today = vietnamDate();
  const [date, setDate] = useState(() => {
    if (!initialDate) return today;
    const day = new Date(initialDate + "T00:00:00Z");
    return Number.isFinite(+day) && day.toISOString().slice(0, 10) === initialDate ? initialDate : today;
  });
  const selectedDay = new Date(date + "T00:00:00Z");
  const backToPlan = () => go("planner", returnPlanId, returnPlanId && initialDate ? { date: initialDate } : {});
  const dayLabel = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Ho_Chi_Minh",
  }).format(selectedDay);
  function moveDay(offset) {
    const next = new Date(selectedDay);
    next.setUTCDate(next.getUTCDate() + offset);
    const key = next.toISOString().slice(0, 10);
    if (key.length === 10 && !key.startsWith("0000")) setDate(key);
  }
  const resource = useResource(
    (signal) => request(`/nutrition/daily?date=${date}`, undefined, undefined, signal),
    [date],
  );
  const data = resource.data;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [activity, setActivity] = useState({ steps: "", kcalBurned: "" });
  const [logEditor, setLogEditor] = useState(null);
  const [confirmDeleteLog, setConfirmDeleteLog] = useState(false);
  const [portion, setPortion] = useState("");
  const portionValue = Number(portion.trim().replace(",", "."));
  const validPortion = /^\d+(?:[.,]\d+)?$/.test(portion.trim()) && portionValue >= 0.25 && portionValue <= 10;
  useEffect(() => {
    if (data)
      setActivity({
        steps: data.steps ?? "",
        kcalBurned: data.kcalBurned ?? "",
      });
  }, [data]);
  const act = async (fn, okMessage) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      resource.reload();
      if (okMessage) flash?.(okMessage);
    } catch (e) {
      setError(userError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHeading title="Nhật ký dinh dưỡng">
        {returnPlanId && <button type="button" className="vp-text-button" onClick={backToPlan}>
          <ChevronLeft size={16} aria-hidden="true" /> Về thực đơn
        </button>}
      </PageHeading>
      <div className="vp-journal-date">
        <button type="button" className="vp-icon" aria-label="Ngày trước" disabled={busy} onClick={() => moveDay(-1)}>
          <ChevronLeft size={20} aria-hidden="true" />
        </button>
        <time dateTime={date} className="vp-journal-current" aria-live="polite">{dayLabel}</time>
        <button type="button" className="vp-icon" aria-label="Ngày sau" disabled={busy} onClick={() => moveDay(1)}>
          <ChevronRight size={20} aria-hidden="true" />
        </button>
        <div className="vp-journal-picker">
          <input
            aria-label="Ngày nhật ký"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={date}
            disabled={busy}
            onChange={(e) => e.target.value && e.target.validity.valid && setDate(e.target.value)}
          />
          {date !== today && <button type="button" className="vp-text-button" disabled={busy} onClick={() => setDate(today)}>Hôm nay</button>}
        </div>
      </div>
      {error && !logEditor && <Notice error>{error}</Notice>}
      <State resource={resource}>
        {data && (
          <>
            <section className="vp-panel vp-nutrition-overview">
              <h2>Dinh dưỡng trong ngày</h2>
              <div className="vp-nutrition-summary">
                <EnergyGauge
                  value={data.consumed?.kcal}
                  target={data.target?.kcal}
                />
                <div className="vp-daily-totals">
                  {[
                    ["Đạm", "proteinG", "g"],
                    ["Chất béo", "fatG", "g"],
                    ["Tinh bột", "carbG", "g"],
                  ].map(([label, key, unit]) => (
                    <NutrientMeter
                      key={key}
                      label={label}
                      value={data.consumed?.[key]}
                      target={data.target?.[key]}
                      unit={unit}
                    />
                  ))}
                </div>
              </div>
              <details className="vp-nutrition-micros">
                <summary>Vi chất trong ngày</summary>
                <div className="vp-daily-totals">
                  <NutrientMeter
                    label="Sắt"
                    value={data.consumed?.ironMg}
                    target={data.target?.ironMg}
                    unit="mg"
                  />
                  <NutrientMeter
                    label="Vitamin B12"
                    value={data.consumed?.b12Mcg}
                    target={data.target?.b12Mcg}
                    unit="µg"
                  />
                </div>
              </details>
              {data.alerts?.map((a, i) => (
                <Notice key={i}>{displayMessage(a.message, "Hãy xem lại các chỉ số dinh dưỡng hôm nay.")}</Notice>
              ))}
            </section>
            <div className="vp-two-columns" style={{ marginTop: 24 }}>
              <section className="vp-panel vp-meal-log">
                <h2>Bữa đã ghi nhận</h2>
                {data.logs?.length ? (
                  data.logs.map((log) => (
                    <article className="vp-log-entry" key={log.id}>
                      <span className="vp-log-icon">
                        <Utensils size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <h3>{log.recipeTitle}</h3>
                        <p>
                          {amount(log.servings)} suất chuẩn ·{" "}
                          {amount(log.kcalConsumed)} kcal
                        </p>
                      </div>
                      <button type="button" className="vp-text-button" disabled={busy}
                        aria-label={`Sửa lượng đã ăn ${log.recipeTitle}`}
                        onClick={() => {
                          setPortion(String(log.servings ?? ""));
                          setLogEditor(log);
                          setConfirmDeleteLog(false);
                          setError("");
                        }}>
                        Sửa lượng đã ăn
                      </button>
                    </article>
                  ))
                ) : (
                  <div className="vp-meal-log-empty">
                    <p>
                      Chưa có bữa ăn nào. Ghi nhận bữa đã ăn từ trang thực đơn.
                    </p>
                    {go && (
                      <Button secondary onClick={backToPlan}>
                        Mở thực đơn
                      </Button>
                    )}
                  </div>
                )}
              </section>
              <form
                className="vp-panel"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(
                    () =>
                      request(
                        "/nutrition/activity",
                        {
                          activityDate: date,
                          steps: Number(activity.steps),
                          kcalBurned: Number(activity.kcalBurned),
                        },
                        "PUT",
                      ),
                    "Đã lưu vận động trong ngày.",
                  );
                }}
              >
                <h2>Vận động</h2>
                <p>Nhập số liệu thực tế từ hoạt động của bạn.</p>
                <label>
                  Số bước
                  <input
                    type="number"
                    required
                    min="0"
                    max="200000"
                    value={activity.steps}
                    onChange={(e) =>
                      setActivity((p) => ({ ...p, steps: e.target.value }))
                    }
                  />
                </label>
                <label>
                  Năng lượng tiêu hao (kcal)
                  <input
                    type="number"
                    required
                    min="0"
                    max="10000"
                    step="0.1"
                    value={activity.kcalBurned}
                    onChange={(e) =>
                      setActivity((p) => ({ ...p, kcalBurned: e.target.value }))
                    }
                  />
                </label>
                <Button disabled={busy}>Lưu vận động</Button>
              </form>
            </div>
          </>
        )}
      </State>
      {logEditor && (
        <Dialog title="Sửa bữa đã ghi" busy={busy} close={() => { setLogEditor(null); setConfirmDeleteLog(false); setError(""); }}>
          <form className="vp-log-editor" onSubmit={(event) => {
            event.preventDefault();
            if (!validPortion) return;
            act(async () => {
              await request(`/nutrition/logs/${logEditor.id}`, { servings: portionValue }, "PATCH");
              setLogEditor(null);
              setConfirmDeleteLog(false);
            }, "Đã cập nhật lượng ăn.");
          }}>
            <p>{logEditor.recipeTitle}</p>
            <label>Lượng đã ăn (suất chuẩn)
              <input autoFocus inputMode="decimal" value={portion} onChange={(event) => setPortion(event.target.value)}
                aria-describedby="vp-log-editor-hint" />
            </label>
            <small id="vp-log-editor-hint">Từ 0,25 đến 10 phần</small>
            {error && <Notice error>{error}</Notice>}
            {confirmDeleteLog ? (
              <div className="vp-actions">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    act(async () => {
                      await request(`/nutrition/logs/${logEditor.id}`, undefined, "DELETE");
                      setLogEditor(null);
                      setConfirmDeleteLog(false);
                    }, "Đã bỏ ghi nhận.");
                  }}
                >
                  Xác nhận bỏ ghi nhận
                </Button>
                <button type="button" className="vp-text-button" disabled={busy} onClick={() => setConfirmDeleteLog(false)}>
                  Giữ lại
                </button>
              </div>
            ) : (
              <div className="vp-actions">
                <Button disabled={busy || !validPortion || portionValue === Number(logEditor.servings)}>Lưu lượng đã ăn</Button>
                <button type="button" className="vp-text-button" disabled={busy} onClick={() => setConfirmDeleteLog(true)}>Bỏ ghi nhận</button>
              </div>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
export function Notifications({ selectedId, revision, onChange }) {
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const resource = useResource(
    (signal) => request(`/notifications?page=${page}&pageSize=20&unreadOnly=${unreadOnly}`, undefined, undefined, signal),
    [page, revision, unreadOnly],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const target = useRef(null);
  const focusedItem = useRef(null);
  useEffect(() => {
    if (page !== 1 || !selectedId || focusedItem.current === selectedId || !target.current) return;
    focusedItem.current = selectedId;
    target.current.scrollIntoView({ block: "center" });
    target.current.focus({ preventScroll: true });
  }, [page, resource.data, selectedId]);
  async function mark(id) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await markNotificationRead(id);
      if (unreadOnly && (id == null || listOf(resource.data).length === 1)) setPage(1);
      onChange();
    } catch (exception) {
      setError(userError(exception));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeading title="Thông báo">
        <Button
          secondary
          disabled={busy || resource.loading || !listOf(resource.data).length}
          onClick={() => mark()}
        >
          Đọc tất cả
        </Button>
      </PageHeading>
      {error && <Notice error>{error}</Notice>}
      <div className="vp-inbox-filter" role="group" aria-label="Lọc thông báo">
        {[false, true].map((unread) => (
          <button key={String(unread)} type="button" aria-pressed={unread === unreadOnly} onClick={() => {
            setUnreadOnly(unread);
            setPage(1);
          }}>{unread ? "Chưa đọc" : "Tất cả"}</button>
        ))}
      </div>
      <State resource={{ ...resource, data: listOf(resource.data) }} empty={unreadOnly ? "Bạn đã đọc hết thông báo" : "Chưa có thông báo"}>
        <div className="vp-inbox-list">
          {listOf(resource.data).map((n) => (
            <article
              className={`vp-list-card vp-notification ${n.isRead ? "is-read" : "is-unread"}`}
              key={n.id}
              ref={n.id === selectedId ? target : undefined}
              tabIndex={n.id === selectedId ? -1 : undefined}
            >
              <h3>
                <Bell size={17} aria-hidden="true" />{" "}
                {notificationTitle(n)}
                {!n.isRead && <span className="vp-unread-label">Chưa đọc</span>}
              </h3>
              <p>{n.content}</p>
              <div className="vp-notification-foot">
                <time dateTime={n.createdAt}>{new Date(n.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", dateStyle: "medium", timeStyle: "short" })}</time>
                {!n.isRead && (
                  <button
                    className="vp-text-button"
                    disabled={busy}
                    onClick={() => mark(n.id)}
                  >
                    Đánh dấu đã đọc
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </State>
      <PageControls
        data={resource.data}
        page={page}
        setPage={setPage}
        disabled={resource.loading}
      />
    </>
  );
}
