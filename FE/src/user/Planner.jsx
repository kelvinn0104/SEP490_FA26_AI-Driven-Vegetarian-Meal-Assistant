import { useEffect, useRef, useState } from "react";
import { displayMessage } from "../api/feedback.js";
import { AiActivity } from "./AiActivity";
import { VeggieMascot } from "./VeggieMascot";
import {
  Plus,
  ArrowRight,
  RefreshCw,
  Check,
  ShoppingBasket,
  CalendarDays,
  Flame,
  Sunrise,
  Sun,
  Moon,
  Apple,
  ChevronLeft,
  ChevronRight,
  Heart,
  Layers3,
  Shuffle,
  Zap,
  SlidersHorizontal,
  MessageCircle,
  MoreHorizontal,
} from "lucide-react";
import {
  useResource,
  Button,
  State,
  Notice,
  PageHeading,
  PageControls,
  Dialog,
  MealImage,
} from "./ui";
import {
  amount,
  listOf,
  userError,
  statusLabel,
  isTestContent,
  vietnamDate,
  mealLabels,
  safeImage,
  mealsForDate,
} from "./data";
import { request } from "./api";
import { useAuth } from "../context/AuthContext";

function planWarnings(warnings) {
  if (!Array.isArray(warnings)) return [];
  return [...new Set(warnings.map(text => displayMessage(text, "Hãy kiểm tra các món và mục tiêu dinh dưỡng trước khi áp dụng.")))];
}

function QuickPreview({ start, count }) {
  const dates = Array.from({ length: count }, (_, index) => {
    const day = new Date(start + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
  return <div className="vp-plan-quick-intro" role="status" aria-atomic="true">
    <span className="vp-plan-quick-art"><VeggieMascot pose="happy" /></span>
    <div>
      <h2>{count * mainMeals.length} bữa {count === 1 ? "hôm nay" : "trong " + count + " ngày"}</h2>
      <p><span className="vp-quick-meals">Sáng, trưa, tối · </span>{formatPlanDate(start)}{count > 1 && " – " + formatPlanDate(dates.at(-1))}</p>
    </div>
    <div className="vp-quick-dates" aria-hidden="true">
      {dates.map((date, i) => <div key={date} style={{ "--index": i }}>
        <span>{["CN", "T2", "T3", "T4", "T5", "T6", "T7"][new Date(date + "T12:00Z").getUTCDay()]}</span>
        <b>{date.slice(8)}</b>
      </div>)}
    </div>
  </div>;
}

function formatPlanDate(date, withYear = false) {
  if (!date) return "—";
  return new Date(date + "T12:00:00").toLocaleDateString("vi-VN", {
    day: "numeric",
    month: "numeric",
    ...(withYear && { year: "numeric" }),
  });
}
const mealIcons = {
  breakfast: Sunrise,
  lunch: Sun,
  dinner: Moon,
  snack: Apple,
};
const mainMeals = ["breakfast", "lunch", "dinner"];

const planStyles = [
  { key: "balanced", name: "Cân bằng", icon: Layers3 },
  { key: "variety", name: "Đổi vị", icon: Shuffle },
  { key: "saved", name: "Món đã lưu", icon: Heart },
];

function DayOverview({ day }) {
  const meals = day.meals || [];
  const hasEnergy =
    meals.length > 0 &&
    meals.every(
      (meal) =>
        typeof meal.nutrition?.kcal === "number" &&
        Number.isFinite(meal.nutrition.kcal) &&
        meal.nutrition.kcal >= 0,
    );
  const energy = hasEnergy
    ? meals.reduce((sum, meal) => sum + meal.nutrition.kcal, 0)
    : 0;
  return (
    <section
      className="vp-plan-nutrients"
      aria-label="Dinh dưỡng dự kiến trong ngày"
    >
      <div className="vp-plan-energy">
        <span className="vp-eyebrow">
          <Flame size={16} /> Theo thực đơn
        </span>
        <strong>
          {amount(day.total?.kcal)} <small>kcal</small>
        </strong>
        <span>{meals.length} bữa trong ngày</span>
      </div>
      <div className="vp-plan-macros">
        <dl>
          {[
            ["proteinG", "Đạm"],
            ["carbG", "Tinh bột"],
            ["fatG", "Chất béo"],
          ].map(([key, label]) => (
            <div key={key}>
              <dt>{label}</dt>
              <dd>
                {amount(day.total?.[key])} <small>g</small>
              </dd>
            </div>
          ))}
        </dl>
        {energy > 0 ? (
          <>
            <div className="vp-plan-energy-split" aria-hidden="true">
              {meals.map((meal) => (
                <span
                  key={meal.id}
                  data-meal={meal.mealType}
                  style={{ flexGrow: meal.nutrition.kcal / energy }}
                />
              ))}
            </div>
            <div className="vp-plan-energy-legend">
              {meals.map((meal) => (
                <span key={meal.id} data-meal={meal.mealType}>
                  <i aria-hidden="true" />
                  {mealLabels[meal.mealType] || meal.mealType} ·{" "}
                  {amount(meal.nutrition.kcal)} kcal
                </span>
              ))}
            </div>
          </>
        ) : (
          <p>Phân bổ năng lượng sẽ hiện khi có đủ dữ liệu từng bữa.</p>
        )}
        <small>Dinh dưỡng dự kiến từ món trong thực đơn.</small>
      </div>
    </section>
  );
}

function PlanSteps({ current }) {
  return (
    <ol className="vp-plan-steps" aria-label="Quy trình thực đơn">
      {["Chọn lịch", "Xem nháp", "Ghi bữa"].map((name, index) => (
        <li key={name} aria-current={index === current ? "step" : undefined}>
          <span aria-hidden="true">{index < current ? <Check size={14} /> : index + 1}</span>
          {index < current && <span className="vp-visually-hidden">Đã xong: </span>}
          {name}
        </li>
      ))}
    </ol>
  );
}

function DayTracking({ meals, resource, date, openJournal }) {
  const ready = !resource.loading && !resource.error && resource.data?.date === date;
  const completed = meals.filter((meal) => meal.recorded).length;
  return (
    <section className="vp-plan-tracking" aria-label="Theo dõi bữa ăn">
      <div className="vp-plan-track-copy" aria-live="polite">
        <strong>{ready
          ? meals.length ? <><span>{completed}/{meals.length}</span> bữa đã ghi</> : "Ngày này chưa có món"
          : resource.loading ? "Đang tải nhật ký…" : "Chưa tải được nhật ký"}</strong>
        {resource.error && <button type="button" className="vp-text-button" onClick={resource.reload}>Thử lại</button>}
      </div>
      <button type="button" className="vp-text-button vp-day-journal" onClick={openJournal}>
        Nhật ký <ArrowRight size={16} aria-hidden="true" />
      </button>
      {ready && meals.length > 0 && (
        <nav className="vp-plan-track-stops" aria-label="Bữa ăn trong ngày">
          {meals.map((meal) => (
            <a key={meal.id} href={`#plan-meal-${meal.id}`} data-recorded={meal.recorded}
              aria-label={`${mealLabels[meal.mealType] || meal.mealType}: ${meal.recorded ? "đã ghi nhận" : "chưa ghi nhận"}`}>
              {mealLabels[meal.mealType] || meal.mealType}
            </a>
          ))}
        </nav>
      )}
    </section>
  );
}

function PlanMealVisual({ meal }) {
  if (safeImage(meal.recipeImageUrl || meal.imageUrl)) return <MealImage meal={meal} />;
  return (
    <div className="vp-plan-meal-art" aria-hidden="true">
      {Array.from(meal.recipeTitle?.trim() || "")[0]?.toLocaleUpperCase("vi-VN")}
    </div>
  );
}

function PlanItemDialog({ plan, date, meal, busy, error, close, swap, askAbout, save, remove }) {
  const [planDate, setDate] = useState(date);
  const [mealType, setMealType] = useState(meal?.mealType ?? "lunch");
  const [recipe, setRecipe] = useState(null);
  const [search, setSearch] = useState("");
  const [lookup, setLookup] = useState(() =>
    meal ? null : { path: "/recipes/paged?page=1&pageSize=6" },
  );
  const [swapReason, setSwapReason] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const recipes = useResource((signal) => lookup
    ? request(lookup.path, undefined, undefined, signal)
    : Promise.resolve(null), [lookup]);
  const matches = listOf(recipes.data).filter((item) => item.numericId > 0 && !isTestContent(item));
  const locked = !!meal?.recorded;
  const runSearch = () => {
    const term = search.trim();
    setLookup({ path: `/recipes/paged?page=1&pageSize=8&search=${encodeURIComponent(term)}` });
  };
  const recipePicker = (
    <div className="vp-plan-recipe-picker">
      <label>
        Tên món
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              runSearch();
            }
          }} placeholder="Ví dụ: canh nấm" />
      </label>
      <div className="vp-actions">
        <Button type="button" secondary onClick={runSearch}>Tìm món</Button>
        <Button type="button" secondary onClick={() => setLookup({ path: "/recipes/favorites?page=1&pageSize=8" })}>Món đã lưu</Button>
      </div>
      {lookup && <State resource={{ ...recipes, data: matches }} empty="Không tìm thấy món.">
        <div className="vp-plan-recipe-results" role="group" aria-label="Chọn công thức">
          {matches.map((item) => (
            <button type="button" key={item.numericId} aria-pressed={recipe?.numericId === item.numericId}
              onClick={() => setRecipe(item)}>
              <strong>{item.title}</strong><small>{amount(item.kcalPerServing)} kcal / người</small>
            </button>
          ))}
        </div>
      </State>}
    </div>
  );
  return <Dialog className="vp-plan-item-sheet" title={meal ? "Tùy chọn bữa" : "Thêm món"} close={close} busy={!!busy}>
    <div className="vp-plan-dialog">
      {meal && <>
        <p className="vp-plan-dialog-title">{meal.recipeTitle}</p>
        <Button type="button" secondary disabled={!!busy} onClick={() => askAbout(date, meal.mealType)}>
          <MessageCircle size={17} aria-hidden="true" /> Hỏi Veggie về bữa này
        </Button>
      </>}
      {error && <Notice error>{error}</Notice>}
      {locked ? <p>Đã ghi bữa. Bạn có thể chỉnh trong Nhật ký.</p> : (
        <form onSubmit={(event) => {
          event.preventDefault();
          save({ planDate, mealType, ...(recipe && { recipeId: recipe.numericId }) });
        }}>
          <fieldset className="vp-plan-item-fields" disabled={!!busy}>
            <div>
              <label>Bữa
                <select value={mealType} onChange={(event) => setMealType(event.target.value)}>
                  {meal?.mealType === "snack" && <option value="snack" disabled>{mealLabels.snack}</option>}
                  {mainMeals.map((key) => <option key={key} value={key}>{mealLabels[key]}</option>)}
                </select>
              </label>
              <small>Thực đơn dành cho 1 người. Hệ thống tự điều chỉnh lượng ăn theo mục tiêu năng lượng.</small>
            </div>
            {meal ? <details>
              <summary>Đổi ngày hoặc món</summary>
              <label>Ngày
                <input type="date" min={plan.startDate} max={plan.endDate} value={planDate}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value >= plan.startDate && value <= plan.endDate) setDate(value);
                  }} />
              </label>
              {recipePicker}
            </details> : recipePicker}
            {recipe && <p className="vp-plan-picked"><Check size={16} aria-hidden="true" /> {recipe.title}</p>}
            <Button disabled={!meal && !recipe}>{meal ? "Lưu thay đổi" : "Thêm vào thực đơn"}</Button>
          </fieldset>
        </form>
      )}
      {meal && !locked && <label>Muốn đổi sang món gì? (tùy chọn)
        <input maxLength={300} value={swapReason} disabled={!!busy} onChange={event => setSwapReason(event.target.value)}
          placeholder="Ví dụ: món khô dễ mang đi làm" />
      </label>}
      {meal && !locked && <div className="vp-actions">
        <Button type="button" secondary disabled={!!busy} onClick={() => swap(meal, swapReason.trim())}>
          <RefreshCw size={17} aria-hidden="true" /> Veggie chọn món khác
        </Button>
        <button type="button" className="vp-text-button" disabled={!!busy} onClick={() => setConfirmRemove(!confirmRemove)}>
          {confirmRemove ? "Giữ món" : "Bỏ món"}
        </button>
      </div>}
      {confirmRemove && <div className="vp-plan-remove">
        <p>Bỏ món này khỏi thực đơn?</p>
        <Button type="button" secondary disabled={!!busy} onClick={remove}>Xác nhận bỏ món</Button>
      </div>}
      {busy?.kind === "swap" && <AiActivity kind="swap" />}
    </div>
  </Dialog>;
}

export function Planner({ go, flash, history, create, hasProfile, scanId, initialPlanId, initialDate }) {
  const { user } = useAuth();
  const selectionKey = user
    ? `veggie:meal-plan:${user.id || user.email}`
    : null;
  const readDraftId = () => {
    try {
      const id = selectionKey ? localStorage.getItem(selectionKey) : null;
      return /^[1-9]\d*$/.test(id ?? "") ? id : null;
    } catch {
      return null;
    }
  };
  const rememberPlan = (next) => {
    setGenerated(next);
    setPlanSelection(null);
    if (!next?.id || !selectionKey) return;
    try {
      if (next.status === "draft") localStorage.setItem(selectionKey, String(next.id));
      else if (readDraftId() === String(next.id)) localStorage.removeItem(selectionKey);
    } catch {
      /* The server remains the source of the plan when storage is unavailable. */
    }
  };
  const loadDraft = async (id, signal) => {
    try {
      const draft = await request(`/meal-plans/${id}`, undefined, undefined, signal);
      return draft?.status === "draft" && draft.endDate >= vietnamDate() ? draft : null;
    } catch (error) {
      if (error.status !== 404) throw error;
      return null;
    }
  };
  const findDraft = async (signal, detail) => {
    const id = readDraftId();
    if (id) {
      const selected = await loadDraft(id, signal);
      if (selected) return selected;
    }
    const drafts = await request(
      "/meal-plans?status=draft&page=1&pageSize=1",
      undefined,
      undefined,
      signal,
    );
    const draft = listOf(drafts).find((item) => item.endDate >= vietnamDate());
    return draft && detail
      ? request(`/meal-plans/${draft.id}`, undefined, undefined, signal)
      : draft ?? null;
  };
  const loadPlan = async (signal) => {
    if (initialPlanId) return request(`/meal-plans/${initialPlanId}`, undefined, undefined, signal);
    const current = await request("/meal-plans/current", undefined, undefined, signal);
    return current || findDraft(signal, true);
  };
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(!!create);
  const showNewPlan = useRef(false);
  const [quick, setQuick] = useState(!scanId);
  const [statusAction, setStatusAction] = useState(null);
  const [itemEditor, setItemEditor] = useState(null);
  const [profileRequired, setProfileRequired] = useState(false);
  const resource = useResource(
    (signal) =>
      history
        ? request(
            `/meal-plans?page=${page}&pageSize=10`,
            undefined,
            undefined,
            signal,
          )
        : loadPlan(signal),
    [history, page, selectionKey],
  );
  const [generated, setGenerated] = useState(null);
  const [busy, setBusy] = useState(null);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [generationUncertain, setGenerationUncertain] = useState(false);
  const [quickDays, setQuickDays] = useState(3);
  const [days, setDays] = useState(7);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(vietnamDate());
  const [goal, setGoal] = useState("");
  const [mealTypes, setMealTypes] = useState(mainMeals);
  const [selectionStyle, setSelectionStyle] = useState("balanced");
  const [planSelection, setPlanSelection] = useState(null);
  const [shopping, setShopping] = useState(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(initialDate || vietnamDate());
  const dayPicker = useRef(null);
  const overviewHeading = useRef(null);
  const [warnings, setWarnings] = useState([]);
  const plan = generated || resource.data;
  const recipeFacts = new Map((planSelection?.planId === plan?.id ? planSelection?.recipes || [] : [])
    .map((item) => [item.recipeId, item]));
  const distinctRecipes = new Set(plan?.days?.flatMap((day) => (day.meals || []).map((meal) => meal.recipeId))).size;
  const today = vietnamDate();
  const pastPlan = !!plan && plan.endDate < today;
  const isDraft = plan?.status === "draft";
  const isActive = plan?.status === "active" && !pastPlan;
  const showDraftResume = isActive && !initialPlanId && !history && !editing;
  const { data: savedDraft } = useResource(
    (signal) => showDraftResume ? findDraft(signal, false) : Promise.resolve(null),
    [showDraftResume, plan?.id],
  );
  const canEdit = !!plan && !pastPlan && ["active", "draft"].includes(plan.status);
  const selectedDay =
    plan?.days?.find((day) => day.date === selectedDate) || plan?.days?.[0];
  const dayIndex = plan?.days?.indexOf(selectedDay) ?? -1;
  const weekStart = Math.max(0, dayIndex - dayIndex % 7);
  useEffect(() => {
    if (!editing && generated && showNewPlan.current) {
      showNewPlan.current = false;
      window.scrollTo({ top: 0, behavior: "instant" });
      overviewHeading.current?.focus({ preventScroll: true });
    }
  }, [editing, generated]);
  useEffect(() => {
    const picker = dayPicker.current;
    const selected = picker?.querySelector('[aria-pressed="true"]');
    if (!selected) return;
    const pickerBox = picker.getBoundingClientRect();
    const selectedBox = selected.getBoundingClientRect();
    if (selectedBox.left < pickerBox.left || selectedBox.right > pickerBox.right) {
      picker.scrollLeft += selectedBox.left - pickerBox.left - (picker.clientWidth - selectedBox.width) / 2;
    }
  }, [selectedDay?.date, plan?.id, editing]);
  const trackingDate = !editing && !isDraft && (!history || generated) && selectedDay?.date <= today
    ? selectedDay.date : null;
  const daily = useResource(
    (signal) =>
      trackingDate
        ? request(
            `/nutrition/daily?date=${trackingDate}`,
            undefined,
            undefined,
            signal,
          )
        : Promise.resolve(null),
    [plan?.id, trackingDate],
  );
  const trackedMeals = mealsForDate(
    plan,
    selectedDay?.date,
    daily.data?.date === selectedDay?.date ? daily.data?.logs : [],
  );
  const testPlan = plan?.days?.some((day) =>
    day.meals?.some((meal) => isTestContent({ title: meal.recipeTitle })),
  );
  const action = async (fn, success, task = {}) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(task);
    setError("");
    try {
      const res = await fn();
      if (success) flash(success);
      return res;
    } catch (e) {
      setError(userError(e));
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };
  const openCreator = (fast) => {
    setError("");
    setWarnings([]);
    setQuick(fast);
    setEditing(true);
  };
  const askAbout = (date, mealType) =>
    go("chatbot", plan.id, { date, ask: mealType || "day" });
  const generate = (e) => {
    e.preventDefault();
    setGenerationUncertain(false);
    action(
      async () => {
        setProfileRequired(false);
        try {
          if (hasProfile !== true) await request("/health-profile");
        } catch (error) {
          if (error.status === 404) {
            setProfileRequired(true);
            throw new Error("Thiết lập hồ sơ sức khỏe trước khi tạo thực đơn.");
          }
          throw error;
        }
        setBusy({ kind: "generate" });
        let result;
        try {
          result = await request("/meal-plans/ai/generate", {
            startDate: quick ? today : date,
            days: quick ? quickDays : Number(days),
            mealTypes: quick ? mainMeals : mealTypes,
            selectionStyle: quick ? "balanced" : selectionStyle,
            ...(quick ? { quick: true } : { note, ...(goal && { healthGoal: goal }) }),
            ...(scanId && { scanId }),
          });
        } catch (error) {
          if (!error.status || error.status === 408 || error.status >= 500) setGenerationUncertain(true);
          throw error;
        }
        const next = result?.plan;
        if (!next?.days?.length)
          throw new Error("Chưa nhận được thực đơn hợp lệ. Vui lòng thử lại.");
        if (
          next.days.some((day) =>
            day.meals?.some((meal) =>
              isTestContent({ title: meal.recipeTitle }),
            ),
          )
        )
          throw new Error(
            "Máy chủ trả về món thử nghiệm. Chưa thể sử dụng thực đơn này.",
          );
        showNewPlan.current = true;
        rememberPlan(next);
        setPlanSelection({ ...result.selection, planId: next.id, explanation: displayMessage(result.aiNotes, "") });
        setEditing(false);
        setWarnings(planWarnings(result.validationWarnings));
        setShopping(null);
        setSelectedDate(next.days[0].date);
      },
      "Đã lưu bản nháp.",
      { kind: hasProfile === true ? "generate" : "profile" },
    );
  };
  const swap = (meal, reason) =>
    action(
      async () => {
        const result = await request(
          `/meal-plans/ai/${plan.id}/items/${meal.id}/swap`,
          reason ? { reason } : {},
        );
        const next =
          result?.plan ||
          (result?.days ? result : await request(`/meal-plans/${plan.id}`));
        if (!next?.days?.length)
          throw new Error("Chưa xác nhận được thực đơn sau khi đổi món.");
        rememberPlan(next);
        setWarnings(planWarnings(result.validationWarnings));
        setItemEditor(null);
      },
      "Đã đổi món.",
      { kind: "swap", mealId: meal.id },
    );
  if (hasProfile === false)
    return (
      <>
        <PageHeading title="Thực đơn của bạn" />
        <section className="vp-profile-complete">
          <h2>Thêm hồ sơ trước khi lên thực đơn</h2>
          <p>
            Chỉ số cơ thể và dị ứng giúp chọn món phù hợp. Bạn chỉ cần thiết lập
            một lần.
          </p>
          <div className="vp-actions">
            <Button onClick={() => go("user-profile", undefined, { from: "planner" })}>Thiết lập hồ sơ</Button>
            <Button secondary onClick={() => go("home")}>
              Khám phá món
            </Button>
          </div>
        </section>
      </>
    );
  if (history && !generated)
    return (
      <>
        <PageHeading eyebrow="Thực đơn" title="Lịch sử thực đơn">
          <Button onClick={() => go("create-plan", "quick")}>
            <Zap size={17} aria-hidden="true" />
            Tạo nhanh
          </Button>
        </PageHeading>
        {error && <Notice error>{error}</Notice>}
        <div className="vp-plan-history">
          <State resource={resource} empty="Bạn chưa có thực đơn nào">
            {listOf(resource.data).map((p) => (
              <article className="vp-list-card vp-plan-history-card" key={p.id}>
                <CalendarDays size={22} aria-hidden="true" />
                <div>
                  <h3>
                    {formatPlanDate(p.startDate, true)} –{" "}
                    {formatPlanDate(p.endDate, true)}
                  </h3>
                  <p>
                    {statusLabel(p.status)}
                    {p.itemCount != null && ` · ${p.itemCount} bữa`}
                  </p>
                </div>
                <Button
                  secondary
                  disabled={!!busy}
                  onClick={() =>
                    action(async () =>
                      rememberPlan(await request(`/meal-plans/${p.id}`)),
                    )
                  }
                >
                  Xem thực đơn
                </Button>
              </article>
            ))}
          </State>
        </div>
        <PageControls
          data={resource.data}
          page={page}
          setPage={setPage}
          disabled={resource.loading}
        />
      </>
    );
  return (
    <>
      <PageHeading
        title={editing ? "Tạo thực đơn" : "Thực đơn"}
      >
        <div className="vp-plan-heading-actions">
          {!editing && !history && !resource.loading && (initialPlanId || (isDraft && resource.data?.status === "active")) && (
            <button type="button" className="vp-text-button" onClick={() => {
              if (initialPlanId) go("planner");
              else {
                setGenerated(null);
                setWarnings([]);
                setSelectedDate(vietnamDate());
                resource.reload();
              }
            }}>Về thực đơn của bạn</button>
          )}
          {!editing && <button
            className="vp-text-button"
            onClick={() => (history ? setGenerated(null) : go("meal-history"))}
          >
            Lịch sử <ArrowRight size={16} />
          </button>}
          {editing && !create && (
            <button
              className="vp-text-button"
              disabled={!!busy}
              onClick={() => setEditing(false)}
            >
              Quay lại
            </button>
          )}
          {!editing && plan?.days && (
            <Button secondary disabled={!!busy} onClick={() => openCreator(true)}>
              <Zap size={17} aria-hidden="true" />
              Tạo nhanh
            </Button>
          )}
        </div>
      </PageHeading>
      {!editing && !resource.loading && !resource.error && !plan?.days && (
        <section className="vp-planner-start vp-editorial-banner">
          <div>
            <h2>Tuần này ăn gì?</h2>
            <p>Chọn những bữa cần lên lịch. Veggie sẽ ghép món từ kho đã duyệt.</p>
            <div className="vp-actions">
              <Button onClick={() => openCreator(true)}><Zap size={17} aria-hidden="true" /> Tạo nhanh</Button>
              <Button secondary onClick={() => openCreator(false)}>Tùy chỉnh</Button>
            </div>
          </div>
          <img
            src="/images/brand/shared-table.webp"
            width="960"
            height="640"
            alt=""
          />
        </section>
      )}
      <div className={`vp-planner-layout ${editing ? "vp-plan-create" : "vp-plan-view"}`}>
        {editing && (
          <form className="vp-panel" onSubmit={generate}>
            <PlanSteps current={0} />
            <fieldset className="vp-plan-fields" disabled={!!busy}>
              <legend className="vp-visually-hidden">Tạo thực đơn</legend>
              <div className="vp-plan-mode" role="group" aria-label="Cách tạo thực đơn">
                <button type="button" aria-pressed={quick} onClick={() => !quick && openCreator(true)}>
                  <Zap size={17} aria-hidden="true" /> Tạo nhanh
                </button>
                <button type="button" aria-pressed={!quick} onClick={() => quick && openCreator(false)}>
                  <SlidersHorizontal size={17} aria-hidden="true" /> Tùy chỉnh
                </button>
              </div>
              {scanId && <Notice>Ưu tiên nguyên liệu đã xác nhận.</Notice>}
              {quick ? <>
                <QuickPreview start={today} count={quickDays} />
                <div className="vp-plan-quick-days" role="group" aria-label="Số ngày">
                  {[1, 3, 7].map((value) => (
                    <button type="button" key={value} aria-pressed={quickDays === value}
                      onClick={() => setQuickDays(value)}>{value} ngày</button>
                  ))}
                </div>
              </> : <div className="vp-plan-settings">
                <div className="vp-plan-date-fields">
                  <label>Ngày bắt đầu
                    <input type="date" min={today} required value={date} onChange={(event) => setDate(event.target.value)} />
                  </label>
                  <label>Số ngày
                    <input type="number" min="1" max="60" required value={days} onChange={(event) => setDays(event.target.value)} />
                  </label>
                </div>
                <div className="vp-plan-options">
                  <span id="vp-plan-meal-types">Bữa ăn</span>
                  <div className="vp-plan-slots" role="group" aria-labelledby="vp-plan-meal-types">
                    {mainMeals.map((type) => {
                      const Icon = mealIcons[type];
                      return <button type="button" key={type} aria-pressed={mealTypes.includes(type)}
                        disabled={mealTypes.length === 1 && mealTypes.includes(type)}
                        onClick={() => setMealTypes((current) => current.includes(type)
                          ? current.filter((item) => item !== type) : [...current, type])}>
                        <Icon size={19} aria-hidden="true" /> {mealLabels[type]}
                      </button>;
                    })}
                  </div>
                </div>
                <div className="vp-plan-options">
                  <span id="vp-plan-selection-style">Cách chọn món</span>
                  <div className="vp-plan-styles" role="group" aria-labelledby="vp-plan-selection-style">
                    {planStyles.map(({ key, name, icon: Icon }) => (
                      <button type="button" key={key} aria-pressed={selectionStyle === key} onClick={() => setSelectionStyle(key)}>
                        <Icon size={19} aria-hidden="true" /> {name}
                      </button>
                    ))}
                  </div>
                </div>
                <details className="vp-plan-preferences">
                  <summary>Mục tiêu sức khỏe</summary>
                  <label>Mục tiêu
                    <select value={goal} onChange={(event) => setGoal(event.target.value)}>
                      <option value="">Theo hồ sơ sức khỏe</option>
                      <option value="maintain">Duy trì cân nặng</option>
                      <option value="loss">Giảm cân</option>
                      <option value="gain">Tăng cân</option>
                    </select>
                  </label>
                </details>
                <label>Yêu cầu riêng (tùy chọn)
                  <textarea maxLength={500} rows={2} value={note} onChange={(event) => setNote(event.target.value)}
                    placeholder="Sáng ăn nhẹ, trưa mang đi làm, tối muốn món nước." />
                  <small>Veggie dùng AI để chọn món theo lời bạn dặn. Để trống nếu chỉ cần xếp theo hồ sơ.</small>
                </label>
              </div>}
              <div className="vp-plan-form-actions">
                <p>Veggie lập thực đơn cho 1 người. Bạn có thể đổi món trong bản nháp.</p>
                <Button disabled={!!busy}>
                  {busy?.kind === "profile"
                    ? "Đang kiểm tra hồ sơ…"
                    : busy
                      ? "Đang tạo bản nháp…"
                      : quick ? `Tạo bản nháp ${quickDays} ngày` : "Tạo bản nháp"}
                  {!busy && <ArrowRight size={17} aria-hidden="true" />}
                </Button>
              </div>
            </fieldset>
            {busy?.kind === "profile" && <span className="vp-visually-hidden" role="status">Đang kiểm tra hồ sơ sức khỏe.</span>}
            {error && !generationUncertain && <Notice error>{error}</Notice>}
            {generationUncertain && <Notice>Chưa xác nhận được kết quả. Kiểm tra <a href="/meal-history" onClick={(event) => { event.preventDefault(); go("meal-history"); }}>lịch sử thực đơn</a> trước khi tạo lại.</Notice>}
            {profileRequired && (
              <Button secondary onClick={() => go("user-profile", undefined, { from: "planner" })}>
                Thiết lập hồ sơ
              </Button>
            )}
            {busy?.kind === "generate" && <AiActivity kind="generate" />}
          </form>
        )}
        {!editing && <section>
          {!editing && !shoppingOpen && !statusAction && !itemEditor && error && <Notice error>{error}</Notice>}
          {!editing && !generated && (resource.loading || resource.error) && (
            <State resource={resource} />
          )}
          {testPlan && (
            <Notice error>
              Thực đơn này có món thử nghiệm và chưa thể sử dụng. Bạn có thể tạo
              thực đơn khác.
            </Notice>
          )}
          {!editing && !testPlan && plan?.days && (
            <>
              {!pastPlan && (isDraft || isActive) && <PlanSteps current={isDraft ? 1 : 2} />}
              <div className="vp-plan-overview">
                <div className="vp-plan-overview-copy">
                  <span className="vp-plan-status">
                    {pastPlan && plan.status === "active" ? "Đã kết thúc"
                      : isActive && plan.startDate > today ? "Đã lên lịch" : statusLabel(plan.status)}
                    {plan.days.length > 1 && ` · ${plan.days.length} ngày`}
                  </span>
                  <h2 ref={overviewHeading} tabIndex={-1}>
                    {formatPlanDate(plan.startDate)}
                    {plan.startDate !== plan.endDate && ` – ${formatPlanDate(plan.endDate)}`}
                  </h2>
                  {isDraft && !pastPlan && <p>Thực đơn cho 1 người. Bạn có thể đổi món trước khi áp dụng.</p>}
                  {isActive && plan.startDate > today && <p>Chuẩn bị nguyên liệu trước ngày bắt đầu.</p>}
                </div>
                <div className="vp-actions">
                  {plan.status !== "active" && !pastPlan && distinctRecipes > 0 && (
                    <Button
                      disabled={!!busy}
                      onClick={() => { setError(""); setStatusAction("active"); }}
                    >
                      {isDraft ? "Áp dụng thực đơn" : "Dùng lại thực đơn"}
                    </Button>
                  )}
                  <Button
                    secondary
                    aria-label="Danh sách đi chợ"
                    aria-busy={busy?.kind === "shopping" || undefined}
                    disabled={!!busy || distinctRecipes === 0}
                    onClick={() =>
                      action(async () => {
                        try {
                          setShopping(
                            await request(
                              `/meal-plans/${plan.id}/shopping-list`,
                            ),
                          );
                        } catch (error) {
                          if (error.status !== 404) throw error;
                          setShopping(
                            await request(
                              `/meal-plans/${plan.id}/shopping-list`,
                              {},
                            ),
                          );
                        }
                        setShoppingOpen(true);
                      }, undefined, { kind: "shopping" })
                    }
                  >
                    <ShoppingBasket size={18} aria-hidden="true" />
                    {busy?.kind === "shopping" ? "Đang tải…" : "Đi chợ"}
                  </Button>
                  {plan.status === "active" && !pastPlan && <button type="button" className="vp-text-button" disabled={!!busy}
                    onClick={() => { setError(""); setStatusAction("cancelled"); }}>Dừng áp dụng</button>}
                </div>
                {statusAction && <Dialog title={statusAction === "active" ? "Áp dụng thực đơn này?" : "Dừng áp dụng thực đơn?"}
                  busy={!!busy} close={() => { setError(""); setStatusAction(null); }}>
                  <div className="vp-plan-dialog">
                    <p>{statusAction === "active"
                      ? `Áp dụng ${plan.startDate === plan.endDate
                        ? `ngày ${formatPlanDate(plan.startDate)}`
                        : `từ ${formatPlanDate(plan.startDate)} đến ${formatPlanDate(plan.endDate)}`}. Thực đơn đang dùng sẽ ngừng áp dụng nếu trùng lịch.`
                      : "Thực đơn vẫn nằm trong lịch sử. Nhật ký đã ghi được giữ lại."}</p>
                    {error && <Notice error>{error}</Notice>}
                    <Button disabled={!!busy} onClick={() => action(async () => {
                      const next = await request(`/meal-plans/${plan.id}/status`, { status: statusAction }, "PATCH");
                      rememberPlan(next);
                      setStatusAction(null);
                    }, statusAction === "active" ? "Đã kích hoạt thực đơn." : "Đã dừng áp dụng thực đơn.")}>
                      {statusAction === "active" ? "Xác nhận áp dụng" : "Xác nhận dừng áp dụng"}
                    </Button>
                  </div>
                </Dialog>}
              </div>
              {showDraftResume && savedDraft && (
                <div className="vp-plan-resume">
                  <span>Bản nháp ngày {formatPlanDate(savedDraft.startDate)}</span>
                  <button type="button" className="vp-text-button" onClick={() => go("planner", savedDraft.id)}>
                    Xem tiếp <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </div>
              )}
              {planSelection?.planId === plan.id && planSelection.explanation && (
                <details className="vp-plan-preferences">
                  <summary>Vì sao Veggie chọn những món này?</summary>
                  <p>{planSelection.explanation}</p>
                </details>
              )}
              {warnings.map((warning, index) => <Notice key={index}>{warning}</Notice>)}
              {plan.days.length > 7 && (
                <div className="vp-plan-calendar-label">
                  <span>Tuần {Math.floor(weekStart / 7) + 1} / {Math.ceil(plan.days.length / 7)}</span>
                  <div>
                    <button className="vp-icon" aria-label="Tuần trước" disabled={weekStart === 0}
                      onClick={() => setSelectedDate(plan.days[weekStart - 7].date)}><ChevronLeft size={18} /></button>
                    <button className="vp-icon" aria-label="Tuần sau" disabled={weekStart + 7 >= plan.days.length}
                      onClick={() => setSelectedDate(plan.days[weekStart + 7].date)}><ChevronRight size={18} /></button>
                  </div>
                </div>
              )}
              {plan.days.length > 1 && (
                <nav ref={dayPicker} className="vp-day-picker vp-week-picker" aria-label="Ngày trong thực đơn">
                  {plan.days.slice(weekStart, weekStart + 7).map((day) => {
                    const date = new Date(day.date + "T12:00:00");
                    return <button key={day.date} aria-label={`Ngày ${formatPlanDate(day.date)}`}
                      aria-current={day.date === today ? "date" : undefined}
                      aria-pressed={day.date === selectedDay?.date} onClick={() => setSelectedDate(day.date)}>
                      <span>{date.toLocaleDateString("vi-VN", { weekday: "short" })}</span>
                      <strong>{date.getDate()}</strong>
                      <small>Tháng {date.getMonth() + 1}</small>
                    </button>;
                  })}
                </nav>
              )}
              {[selectedDay].filter(Boolean).map((day) => (
                <article className="vp-day" key={day.date}>
                  <div className="vp-plan-day-heading"><h3>
                    {new Date(day.date + "T12:00:00").toLocaleDateString(
                      "vi-VN",
                      { weekday: "long", day: "numeric", month: "numeric" },
                    )}
                  </h3>
                    <div className="vp-actions">
                      <button type="button" className="vp-text-button" aria-label="Hỏi Veggie về ngày này" onClick={() => askAbout(day.date)}>
                        <MessageCircle size={17} aria-hidden="true" /> Hỏi Veggie
                      </button>
                      {canEdit && <button type="button" className="vp-text-button" disabled={!!busy} onClick={() => {
                        setError("");
                        setItemEditor({ date: day.date });
                      }}><Plus size={17} aria-hidden="true" /> Thêm món</button>}
                    </div>
                  </div>
                  {trackingDate && <DayTracking
                    meals={trackedMeals}
                    resource={daily}
                    date={day.date}
                    openJournal={() => go("user-nutrition", day.date, { planId: plan.id })}
                  />}
                  <details className="vp-plan-nutrition-details">
                    <summary>
                      Dinh dưỡng dự kiến{" "}
                      <span>{amount(day.total?.kcal)} kcal</span>
                    </summary>
                    <DayOverview day={day} />
                    {day.kcalTarget > 0 && <p className="vp-plan-target-note">
                      Mục tiêu cho các bữa đã chọn: {amount(day.kcalTarget)} kcal
                    </p>}
                  </details>
                  {!day.meals?.length && (
                    <p className="vp-day-empty">Ngày này chưa có món.</p>
                  )}
                  <div className="vp-meal-cards">
                    {trackedMeals.map((meal) => {
                      const ready = !daily.loading && !daily.error && daily.data?.date === day.date;
                      const recorded = ready && meal.recorded;
                      const canLog = ready && !recorded && day.date <= today && ["active", "completed"].includes(plan.status);
                      const facts = recipeFacts.get(meal.recipeId);
                      return (
                        <article className="vp-meal" key={meal.id} id={`plan-meal-${meal.id}`} data-recorded={recorded}
                          data-draft={isDraft && canEdit ? "true" : undefined}>
                          <PlanMealVisual meal={meal} />
                          <div className="vp-plan-meal-copy">
                            <span className="vp-plan-meal-time">{mealLabels[meal.mealType] || meal.mealType}</span>
                            <h4><a href={`/article-detail?${new URLSearchParams({ id: meal.recipeId, planId: plan.id, date: day.date, scale: meal.servings ?? 1 })}`} onClick={(event) => {
                              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                              event.preventDefault();
                              go("article-detail", meal.recipeId, { planId: plan.id, date: day.date, scale: meal.servings ?? 1 });
                            }}>{meal.recipeTitle}</a></h4>
                            <div className="vp-plan-meal-values">
                              <span>1 người</span>
                              {meal.nutrition?.kcal != null && <span>{amount(meal.nutrition.kcal)} kcal</span>}
                            </div>
                            {facts && <div className="vp-plan-recipe-facts">
                              {facts.saved && <span><Heart size={13} aria-hidden="true" /> Món đã lưu</span>}
                              {facts.preferredIngredientCount > 0 && <span><Check size={13} aria-hidden="true" />
                                {facts.preferredIngredientCount} nguyên liệu có sẵn
                              </span>}
                            </div>}
                          </div>
                          {(canEdit || recorded || canLog) && <div className="vp-plan-meal-actions">
                            {recorded && <span className="vp-plan-meal-recorded"><Check size={16} aria-hidden="true" /> Đã ghi nhận</span>}
                            {canLog && <button type="button" className="vp-text-button vp-plan-log-button" disabled={!!busy}
                              aria-label={`Ghi nhận đã ăn ${meal.recipeTitle}`}
                              onClick={() => action(async () => {
                                await request("/nutrition/logs", { planItemId: meal.id, logDate: day.date });
                                daily.reload();
                              }, "Đã ghi nhận bữa ăn.")}>
                              <Plus size={16} aria-hidden="true" /> Ghi đã ăn
                            </button>}
                            {canEdit && <button type="button" className="vp-icon"
                              disabled={!!busy} aria-label={`Tùy chọn ${meal.recipeTitle}`} title="Tùy chọn bữa ăn"
                              onClick={() => { setError(""); setItemEditor({ date: day.date, meal }); }}>
                              {isDraft ? <SlidersHorizontal size={18} aria-hidden="true" /> : <MoreHorizontal size={20} aria-hidden="true" />}
                              {isDraft && <span className="vp-plan-edit-label">Chỉnh bữa</span>}
                            </button>}
                          </div>}
                        </article>
                      );
                    })}
                  </div>
                </article>
              ))}
              {itemEditor && <PlanItemDialog
                key={itemEditor.meal?.id ?? itemEditor.date}
                plan={plan}
                date={itemEditor.date}
                meal={itemEditor.meal}
                busy={busy}
                error={error}
                close={() => { setError(""); setItemEditor(null); }}
                swap={swap}
                askAbout={askAbout}
                save={(body) => action(async () => {
                  const suffix = itemEditor.meal ? `/${itemEditor.meal.id}` : "";
                  const next = await request(`/meal-plans/${plan.id}/items${suffix}`, body, suffix ? "PATCH" : "POST");
                  rememberPlan(next);
                  setSelectedDate(body.planDate);
                  setItemEditor(null);
                }, itemEditor.meal ? "Đã cập nhật bữa." : "Đã thêm món.")}
                remove={() => action(async () => {
                  const next = await request(`/meal-plans/${plan.id}/items/${itemEditor.meal.id}`, undefined, "DELETE");
                  rememberPlan(next);
                  setItemEditor(null);
                }, "Đã bỏ món khỏi thực đơn.")}
              />}
              {shopping && shoppingOpen && (() => {
                const shopItems = listOf(shopping.items || shopping);
                const boughtCount = shopItems.filter((item) => item.isBought).length;
                return (
                <Dialog
                  title="Danh sách đi chợ"
                  className="vp-sheet vp-plan-shopping"
                  busy={!!busy}
                  close={() => setShoppingOpen(false)}
                >
                  {error && <Notice error>{error}</Notice>}
                  <p className="vp-shopping-summary">
                    {formatPlanDate(plan.startDate)}{plan.startDate !== plan.endDate && ` – ${formatPlanDate(plan.endDate)}`}
                    {shopItems.length > 0 && ` · ${boughtCount}/${shopItems.length} nguyên liệu đã mua`}
                  </p>
                  {shopItems.length === 0 && <p>Chưa có nguyên liệu trong danh sách đi chợ.</p>}
                  {shopItems.length > 0 && (
                    <progress
                      className="vp-shopping-progress"
                      value={boughtCount}
                      max={shopItems.length}
                      aria-label="Tiến độ đi chợ"
                    />
                  )}
                  {shopItems.map((item) => (
                    <label className={`vp-check ${item.isBought ? "is-ready" : ""}`} key={item.id}>
                      <input
                        type="checkbox"
                        checked={!!item.isBought}
                        disabled={!!busy}
                        onChange={(e) => {
                          const value = e.target.checked;
                          action(async () => {
                            await request(
                              `/meal-plans/${plan.id}/shopping-list/items/${item.id}`,
                              { isBought: value },
                              "PATCH",
                            );
                            setShopping((prev) => ({
                              ...prev,
                              items: listOf(prev.items || prev).map((i) =>
                                i.id === item.id
                                  ? { ...i, isBought: value }
                                  : i,
                              ),
                            }));
                          });
                        }}
                      />
                      <span>
                        {item.ingredientName || item.name} ·{" "}
                        {amount(item.quantityG ?? item.quantity)} g
                      </span>
                    </label>
                  ))}
                </Dialog>
                );
              })()}
            </>
          )}
        </section>}
      </div>
    </>
  );
}
