import { useEffect, useRef, useState } from "react";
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

const planStyles = [
  { key: "balanced", name: "Cân bằng", detail: "Phù hợp từng bữa", icon: Layers3 },
  { key: "variety", name: "Đổi vị", detail: "Ưu tiên ít trùng món", icon: Shuffle },
  { key: "saved", name: "Món đã lưu", detail: "Ưu tiên món bạn thích", icon: Heart },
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

function DayTracking({ meals, resource, date, go }) {
  const completed = meals.filter((meal) => meal.recorded).length;
  const ready =
    !resource.loading && !resource.error && resource.data?.date === date;
  return (
    <section className="vp-plan-tracking" aria-label="Theo dõi bữa ăn">
      <div className="vp-plan-track-ring">
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <circle
            cx="32"
            cy="32"
            r="27"
            fill="none"
            stroke="var(--line)"
            strokeWidth="5"
          />
          {ready && meals.length > 0 && (
            <circle
              cx="32"
              cy="32"
              r="27"
              fill="none"
              stroke="var(--green)"
              strokeWidth="5"
              pathLength="100"
              strokeDasharray={`${(completed / meals.length) * 100} 100`}
              strokeLinecap="round"
              transform="rotate(-90 32 32)"
            />
          )}
        </svg>
        <strong>{ready ? `${completed}/${meals.length}` : "—"}</strong>
      </div>
      <div className="vp-plan-track-copy">
        <strong>
          {resource.loading
            ? "Đang tải nhật ký…"
            : !ready
              ? "Chưa tải được nhật ký"
              : completed === meals.length && meals.length
                ? "Đã ghi nhận đủ các bữa"
                : "Bữa ăn trong ngày"}
        </strong>
        {ready ? (
          <div className="vp-plan-track-stops">
            {meals.map((meal) => {
              const Icon = mealIcons[meal.mealType] || CalendarDays;
              return (
                <a
                  key={meal.id}
                  href={`#plan-meal-${meal.id}`}
                  data-recorded={meal.recorded}
                  aria-label={`${mealLabels[meal.mealType] || meal.mealType}: ${meal.recorded ? "đã ghi nhận" : "chưa ghi nhận"}`}
                >
                  {meal.recorded ? <Check size={14} /> : <Icon size={14} />}
                  <span>{mealLabels[meal.mealType] || meal.mealType}</span>
                </a>
              );
            })}
          </div>
        ) : resource.error ? (
          <button className="vp-text-button" onClick={resource.reload}>
            Thử tải lại
          </button>
        ) : null}
      </div>
      <button
        className="vp-icon"
        aria-label="Mở nhật ký dinh dưỡng"
        onClick={() => go("user-nutrition", date)}
      >
        <ArrowRight size={18} />
      </button>
    </section>
  );
}

function PlanMealVisual({ meal }) {
  const Icon = mealIcons[meal.mealType] || CalendarDays;
  if (safeImage(meal.recipeImageUrl || meal.imageUrl)) return <MealImage meal={meal} />;
  return (
    <div
      className="vp-plan-meal-art"
      data-meal={meal.mealType}
      aria-hidden="true"
    >
      <span />
      <Icon size={38} strokeWidth={1.2} />
      <span />
    </div>
  );
}

function PlanItemDialog({ plan, date, meal, busy, error, close, swap, askAbout, save, remove }) {
  const [planDate, setDate] = useState(date);
  const [mealType, setMealType] = useState(meal?.mealType ?? "lunch");
  const [servings, setServings] = useState(meal?.servings ?? 1);
  const [recipe, setRecipe] = useState(null);
  const [search, setSearch] = useState("");
  const [lookup, setLookup] = useState(null);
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
        Tìm công thức đã duyệt
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              runSearch();
            }
          }} placeholder="Tên món hoặc nguyên liệu" />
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
              <strong>{item.title}</strong><small>{amount(item.kcalPerServing)} kcal / phần</small>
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
      {locked ? <p>Bữa này đã ghi vào nhật ký. Chỉnh khẩu phần đã ăn trong Nhật ký dinh dưỡng.</p> : (
        <form onSubmit={(event) => {
          event.preventDefault();
          save({ planDate, mealType, servings: Number(servings), ...(recipe && { recipeId: recipe.numericId }) });
        }}>
          <fieldset className="vp-plan-item-fields" disabled={!!busy}>
            <div className="vp-plan-date-fields">
              <label>Ngày
                <input type="date" required min={plan.startDate} max={plan.endDate} value={planDate}
                  onChange={(event) => setDate(event.target.value)} />
              </label>
              <label>Bữa
                <select value={mealType} onChange={(event) => setMealType(event.target.value)}>
                  {Object.entries(mealLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
            </div>
            <label>Khẩu phần
              <input type="number" min=".25" max="5" step=".25" required value={servings}
                onChange={(event) => setServings(event.target.value)} />
            </label>
            {meal ? <details><summary>Chọn món thay thế</summary>{recipePicker}</details> : recipePicker}
            {recipe && <p className="vp-plan-picked"><Check size={16} aria-hidden="true" /> {recipe.title}</p>}
            <Button disabled={!meal && !recipe}>{meal ? "Lưu thay đổi" : "Thêm vào thực đơn"}</Button>
          </fieldset>
        </form>
      )}
      {meal && !locked && <div className="vp-actions">
        <Button type="button" secondary disabled={!!busy} onClick={() => swap(meal)}>
          <RefreshCw size={17} aria-hidden="true" /> Veggie chọn món khác
        </Button>
        <button type="button" className="vp-text-button" disabled={!!busy} onClick={() => setConfirmRemove(!confirmRemove)}>
          {confirmRemove ? "Giữ món" : "Bỏ món"}
        </button>
      </div>}
      {confirmRemove && <div className="vp-plan-remove">
        <p>Bỏ món này khỏi thực đơn và cập nhật danh sách đi chợ?</p>
        <Button type="button" secondary disabled={!!busy} onClick={remove}>Xác nhận bỏ món</Button>
      </div>}
      {busy?.kind === "swap" && <AiActivity kind="swap" />}
    </div>
  </Dialog>;
}

export function Planner({ go, flash, open, history, create, hasProfile, scanId, initialQuick, initialPlanId, initialDate }) {
  const { user } = useAuth();
  const selectionKey = user
    ? `veggie:meal-plan:${user.id || user.email}`
    : null;
  const rememberPlan = (next) => {
    setGenerated(next);
    if (!next?.id || !selectionKey) return;
    try {
      localStorage.setItem(selectionKey, String(next.id));
    } catch {
      /* The server remains the source of the plan when storage is unavailable. */
    }
  };
  const loadPlan = async (signal) => {
    if (initialPlanId) return request(`/meal-plans/${initialPlanId}`, undefined, undefined, signal);
    let id;
    try {
      id = selectionKey ? localStorage.getItem(selectionKey) : null;
    } catch {
      /* Optional selection. */
    }
    if (id && /^[1-9][0-9]*$/.test(id)) {
      try {
        return await request(`/meal-plans/${id}`, undefined, undefined, signal);
      } catch (error) {
        if (error.status !== 404) throw error;
        try {
          localStorage.removeItem(selectionKey);
        } catch {
          /* Optional selection. */
        }
      }
    }
    const current = await request(
      "/meal-plans/current",
      undefined,
      undefined,
      signal,
    );
    if (current) return current;
    const drafts = await request(
      "/meal-plans?status=draft&page=1&pageSize=1",
      undefined,
      undefined,
      signal,
    );
    const draft = listOf(drafts)[0];
    return draft
      ? request(`/meal-plans/${draft.id}`, undefined, undefined, signal)
      : null;
  };
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(!!create);
  const showNewPlan = useRef(false);
  const [quick, setQuick] = useState(!!initialQuick);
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
  const [days, setDays] = useState(initialQuick ? 3 : 7);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(vietnamDate());
  const [goal, setGoal] = useState("");
  const [mealTypes, setMealTypes] = useState(["breakfast", "lunch", "dinner"]);
  const [selectionStyle, setSelectionStyle] = useState("balanced");
  const [planSelection, setPlanSelection] = useState(null);
  const [shopping, setShopping] = useState(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(initialDate || vietnamDate());
  const dayPicker = useRef(null);
  const [warnings, setWarnings] = useState([]);
  const plan = generated || resource.data;
  const recipeFacts = new Map((planSelection?.planId === plan?.id ? planSelection?.recipes || [] : [])
    .map((item) => [item.recipeId, item]));
  const distinctRecipes = new Set(plan?.days?.flatMap((day) => (day.meals || []).map((meal) => meal.recipeId))).size;
  const today = vietnamDate();
  const pastPlan = !!plan && plan.endDate < today;
  const canEdit = !!plan && !pastPlan && ["active", "draft"].includes(plan.status);
  const selectedStyle = planStyles.find((style) => style.key === selectionStyle);
  const PlanSettings = quick ? "details" : "div";
  const selectedDay =
    plan?.days?.find((day) => day.date === selectedDate) || plan?.days?.[0];
  const dayIndex = plan?.days?.indexOf(selectedDay) ?? -1;
  useEffect(() => {
    if (!editing && generated && showNewPlan.current) {
      showNewPlan.current = false;
      window.scrollTo({ top: 0, behavior: "instant" });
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
  const daily = useResource(
    (signal) =>
      !editing && (!history || generated) && selectedDay?.date
        ? request(
            `/nutrition/daily?date=${selectedDay.date}`,
            undefined,
            undefined,
            signal,
          )
        : Promise.resolve(null),
    [editing, history, generated?.id, selectedDay?.date],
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
    setDays(fast ? 3 : 7);
    setEditing(true);
  };
  const askAbout = (date, mealType) =>
    go("chatbot", plan.id, { date, ask: mealType || "day" });
  const generate = (e) => {
    e.preventDefault();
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
        const result = await request("/meal-plans/ai/generate", {
          startDate: date,
          days: Number(days),
          mealTypes,
          selectionStyle,
          ...(quick ? { quick: true } : { note, ...(goal && { healthGoal: goal }) }),
          ...(scanId && { scanId }),
        });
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
        setPlanSelection(result.selection ? { ...result.selection, planId: next.id } : null);
        setEditing(false);
        setWarnings(result.validationWarnings || []);
        setShopping(null);
        setSelectedDate(next.days[0].date);
      },
      "Đã tạo thực đơn. Kiểm tra các bữa trước khi sử dụng.",
      { kind: hasProfile === true ? "generate" : "profile" },
    );
  };
  const swap = (meal) =>
    action(
      async () => {
        const result = await request(
          `/meal-plans/ai/${plan.id}/items/${meal.id}/swap`,
          { reason: "Tôi muốn đổi món khác phù hợp với hồ sơ và dị ứng." },
        );
        const next =
          result?.plan ||
          (result?.days ? result : await request(`/meal-plans/${plan.id}`));
        if (!next?.days?.length)
          throw new Error("Chưa xác nhận được thực đơn sau khi đổi món.");
        rememberPlan(next);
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
            <Button onClick={() => go("user-profile")}>Thiết lập hồ sơ</Button>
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
        eyebrow="Bữa ăn của bạn"
        title={editing ? "Tạo thực đơn" : "Thực đơn"}
      >
        <div className="vp-plan-heading-actions">
          <button
            className="vp-text-button"
            onClick={() => (history ? setGenerated(null) : go("meal-history"))}
          >
            Lịch sử <ArrowRight size={16} />
          </button>
          {editing && (
            <button
              className="vp-text-button"
              disabled={!!busy}
              onClick={() => setEditing(false)}
            >
              Hủy tạo mới
            </button>
          )}
          {!editing && plan?.id && (
            <button type="button" className="vp-text-button" onClick={() => go("chatbot", plan.id)}>
              Hỏi Veggie <ArrowRight size={16} aria-hidden="true" />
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
      <div className={`vp-planner-layout ${editing ? "" : "vp-plan-view"}`}>
        {editing && (
          <form className="vp-panel" onSubmit={generate}>
            <fieldset className="vp-plan-fields" disabled={!!busy}>
              <legend>Lên lịch cùng Veggie</legend>
              <div className="vp-plan-mode" role="group" aria-label="Cách tạo thực đơn">
                <button type="button" aria-pressed={quick} onClick={() => !quick && openCreator(true)}>
                  <Zap size={17} aria-hidden="true" /> Tạo nhanh
                </button>
                <button type="button" aria-pressed={!quick} onClick={() => quick && openCreator(false)}>
                  <SlidersHorizontal size={17} aria-hidden="true" /> Tùy chỉnh
                </button>
              </div>
              {scanId && <Notice>Ưu tiên nguyên liệu từ lượt quét đã chọn nếu có món phù hợp.</Notice>}
              <div
                className="vp-type-filter vp-days-shortcuts"
                role="group"
                aria-label="Chọn nhanh số ngày"
              >
                {(quick ? [1, 3, 7] : [3, 7, 14, 30]).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={Number(days) === value}
                    onClick={() => setDays(value)}
                  >
                    {value} ngày
                  </button>
                ))}
              </div>
              {quick && <p className="vp-plan-quick-summary">
                {date === today ? "Bắt đầu hôm nay" : `Bắt đầu ${formatPlanDate(date)}`} · {mealTypes.length} bữa/ngày · {selectedStyle.name}
              </p>}
              <PlanSettings className="vp-plan-settings">
              {quick && <summary>Chỉnh ngày, bữa và cách chọn món</summary>}
              <div className="vp-plan-date-fields">
                <label>
                  Ngày bắt đầu
                  <input
                    type="date"
                    min={today}
                    required
                    value={date}
                    onChange={(e) => {
                      if (!quick || e.target.value >= today) setDate(e.target.value);
                    }}
                  />
                </label>
                {!quick && <label>
                  Số ngày
                  <input
                    type="number"
                    min="1"
                    max="60"
                    required
                    value={days}
                    onChange={(e) => setDays(e.target.value)}
                  />
                </label>}
              </div>
              <div className="vp-plan-options">
                <span id="vp-plan-meal-types">Bạn muốn lên lịch bữa nào?</span>
                <div className="vp-plan-slots" role="group" aria-labelledby="vp-plan-meal-types">
                  {Object.entries(mealIcons).map(([type, Icon]) => (
                    <button type="button" key={type} aria-pressed={mealTypes.includes(type)}
                      disabled={mealTypes.length === 1 && mealTypes.includes(type)}
                      onClick={() => setMealTypes((current) => current.includes(type)
                        ? current.filter((item) => item !== type) : [...current, type])}>
                      <Icon size={19} aria-hidden="true" />
                      {mealLabels[type]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="vp-plan-options">
                <span id="vp-plan-selection-style">Cách chọn món</span>
                <div className="vp-plan-styles" role="group" aria-labelledby="vp-plan-selection-style">
                  {planStyles.map(({ key, name, detail, icon: Icon }) => (
                    <button type="button" key={key} aria-pressed={selectionStyle === key}
                      onClick={() => setSelectionStyle(key)}>
                      <Icon size={20} aria-hidden="true" />
                      <strong>{name}</strong>
                      <small>{detail}</small>
                    </button>
                  ))}
                </div>
              </div>
              {!quick && <label>
                Mục tiêu
                <select value={goal} onChange={(e) => setGoal(e.target.value)}>
                  <option value="">Theo hồ sơ sức khỏe</option>
                  <option value="maintain">Duy trì cân nặng</option>
                  <option value="loss">Giảm cân</option>
                  <option value="gain">Tăng cân</option>
                </select>
              </label>}
              {!quick && <label>
                Sở thích, lưu ý
                <textarea
                  maxLength={500}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Ví dụ: món Việt, ít cay…"
                />
              </label>}
              </PlanSettings>
              <small>
                Dị ứng phải được lưu trong hồ sơ sức khỏe trước khi tạo thực
                đơn.
              </small>
              <div className="vp-plan-form-actions">
                <Button disabled={!!busy}>
                  {busy?.kind === "profile"
                    ? "Đang kiểm tra hồ sơ…"
                    : busy
                      ? "Đang tạo thực đơn…"
                      : quick ? `Tạo thực đơn ${days} ngày` : "Tạo thực đơn"}
                  <ArrowRight size={17} />
                </Button>
                <button
                  type="button"
                  className="vp-text-button"
                  onClick={() => go("user-profile")}
                >
                  Kiểm tra hồ sơ sức khỏe
                </button>
              </div>
            </fieldset>
            {error && <Notice error>{error}</Notice>}
            {profileRequired && (
              <Button secondary onClick={() => go("user-profile")}>
                Thiết lập hồ sơ
              </Button>
            )}
            {busy?.kind === "generate" && <AiActivity kind="generate" />}
          </form>
        )}
        <section>
          {!editing && !shoppingOpen && !statusAction && !itemEditor && error && <Notice error>{error}</Notice>}
          {warnings.map((w, i) => (
            <Notice key={i}>{w}</Notice>
          ))}
          {!editing && !generated && (resource.loading || resource.error) && (
            <State resource={resource} />
          )}
          {editing && (
            <aside className="vp-plan-intro vp-veggie-plan-preview" aria-label="Xem trước cách lên lịch">
              <div className="vp-plan-preview-art"><VeggieMascot active={busy?.kind === "generate"} /></div>
              <div>
                <h2>{quick ? "Veggie lên lịch nhanh" : selectedStyle.name}</h2>
                <p>{mealTypes.length} bữa mỗi ngày{Number(days) >= 1 && Number(days) <= 60 ? ` · ${Number(days)} ngày` : ""}</p>
              </div>
              <ul>
                <li><Check size={16} aria-hidden="true" /> Công thức đã duyệt</li>
                <li><Check size={16} aria-hidden="true" /> Lọc dị ứng theo hồ sơ</li>
                {scanId ? <li><Check size={16} aria-hidden="true" /> Ưu tiên nguyên liệu đã xác nhận</li> : null}
              </ul>
            </aside>
          )}
          {testPlan && (
            <Notice error>
              Thực đơn này có món thử nghiệm và chưa thể sử dụng. Bạn có thể tạo
              thực đơn khác.
            </Notice>
          )}
          {!editing && !testPlan && plan?.days && (
            <>
              <div className="vp-plan-overview">
                <div className="vp-section-heading">
                  <div>
                    <span className="vp-eyebrow">
                      Lịch bữa ăn · {plan.days.length} ngày{distinctRecipes > 0 ? ` · ${distinctRecipes} món khác nhau` : ""}
                    </span>
                    <h2>
                      {formatPlanDate(plan.startDate)} –{" "}
                      {formatPlanDate(plan.endDate)}
                    </h2>
                  </div>
                  <span className="vp-plan-status">
                    {pastPlan && plan.status === "active" ? "Đã kết thúc" : statusLabel(plan.status)}
                  </span>
                </div>
                <div className="vp-actions">
                  {plan.status !== "active" && !pastPlan && distinctRecipes > 0 && (
                    <Button
                      disabled={!!busy}
                      onClick={() => { setError(""); setStatusAction("active"); }}
                    >
                      {plan.status === "draft" ? "Dùng thực đơn này" : "Dùng lại thực đơn"}
                    </Button>
                  )}
                  <Button
                    secondary={plan.status !== "active"}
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
                      })
                    }
                  >
                    <ShoppingBasket size={18} />
                    Danh sách đi chợ
                  </Button>
                  {plan.status === "active" && !pastPlan && <button type="button" className="vp-text-button" disabled={!!busy}
                    onClick={() => { setError(""); setStatusAction("cancelled"); }}>Dừng áp dụng</button>}
                </div>
                {statusAction && <Dialog title={statusAction === "active" ? "Dùng thực đơn này?" : "Dừng áp dụng thực đơn?"}
                  busy={!!busy} close={() => { setError(""); setStatusAction(null); }}>
                  <div className="vp-plan-dialog">
                    <p>{statusAction === "active"
                      ? `Áp dụng từ ${formatPlanDate(plan.startDate)} đến ${formatPlanDate(plan.endDate)}. Thực đơn đang dùng sẽ ngừng áp dụng nếu trùng lịch.`
                      : "Thực đơn vẫn nằm trong lịch sử. Nhật ký đã ghi được giữ lại."}</p>
                    {error && <Notice error>{error}</Notice>}
                    <Button disabled={!!busy} onClick={() => action(async () => {
                      const next = await request(`/meal-plans/${plan.id}/status`, { status: statusAction }, "PATCH");
                      rememberPlan(next);
                      setStatusAction(null);
                    }, statusAction === "active" ? "Đã kích hoạt thực đơn." : "Đã dừng áp dụng thực đơn.")}>
                      {statusAction === "active" ? "Xác nhận dùng thực đơn" : "Xác nhận dừng áp dụng"}
                    </Button>
                  </div>
                </Dialog>}
              </div>
              <div className="vp-plan-calendar-label">
                <span>Ngày {dayIndex + 1} / {plan.days.length}</span>
                <div>
                  <button className="vp-icon" aria-label="Ngày trước" disabled={dayIndex <= 0} onClick={() => setSelectedDate(plan.days[dayIndex - 1].date)}><ChevronLeft size={18} /></button>
                  <button className="vp-icon" aria-label="Ngày tiếp" disabled={dayIndex >= plan.days.length - 1} onClick={() => setSelectedDate(plan.days[dayIndex + 1].date)}><ChevronRight size={18} /></button>
                </div>
              </div>
              <nav ref={dayPicker} className="vp-day-picker" aria-label="Ngày trong thực đơn">
                {plan.days.map((day) => (
                  <button
                    key={day.date}
                    aria-pressed={day.date === selectedDay?.date}
                    onClick={() => setSelectedDate(day.date)}
                  >
                    <span>
                      {new Date(day.date + "T12:00:00").toLocaleDateString(
                        "vi-VN",
                        { weekday: "short" },
                      )}
                    </span>
                    <strong>
                      {new Date(day.date + "T12:00:00").getDate()}
                    </strong>
                    <small>
                      Tháng {new Date(day.date + "T12:00:00").getMonth() + 1}
                    </small>
                  </button>
                ))}
              </nav>
              {[selectedDay].filter(Boolean).map((day) => (
                <article className="vp-day" key={day.date}>
                  <div className="vp-plan-day-heading"><h3>
                    {new Date(day.date + "T12:00:00").toLocaleDateString(
                      "vi-VN",
                      { weekday: "long", day: "numeric", month: "numeric" },
                    )}
                  </h3>
                    <div className="vp-actions">
                      <button type="button" className="vp-text-button" onClick={() => askAbout(day.date)}>
                        <MessageCircle size={17} aria-hidden="true" /> Hỏi về ngày này
                      </button>
                      {canEdit && <button type="button" className="vp-text-button" disabled={!!busy} onClick={() => {
                        setError("");
                        setItemEditor({ date: day.date });
                      }}><Plus size={17} aria-hidden="true" /> Thêm món</button>}
                    </div>
                  </div>
                  <DayTracking
                    meals={trackedMeals}
                    resource={daily}
                    date={day.date}
                    go={go}
                  />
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
                    {trackedMeals.map((meal) => (
                      <div
                        className="vp-meal"
                        key={meal.id}
                        id={`plan-meal-${meal.id}`}
                        data-recorded={
                          !daily.loading && !daily.error && meal.recorded
                        }
                      >
                        <PlanMealVisual meal={meal} />
                        <div>
                          <span className="vp-eyebrow">
                            {mealLabels[meal.mealType] || meal.mealType}
                          </span>
                          <button onClick={() => open(meal.recipeId)}>
                            {meal.recipeTitle}
                          </button>
                          <small>
                            {amount(meal.servings)} khẩu phần ·{" "}
                            {amount(meal.nutrition?.kcal)} kcal
                          </small>
                          {recipeFacts.has(meal.recipeId) && <div className="vp-plan-recipe-facts">
                            {recipeFacts.get(meal.recipeId).saved && <span><Heart size={13} aria-hidden="true" /> Món đã lưu</span>}
                            {recipeFacts.get(meal.recipeId).preferredIngredientCount > 0 && <span><Check size={13} aria-hidden="true" />
                              {recipeFacts.get(meal.recipeId).preferredIngredientCount} nguyên liệu có sẵn
                            </span>}
                          </div>}
                        </div>
                        <div className="vp-actions">
                          {canEdit && <button
                            className="vp-icon"
                            disabled={!!busy}
                            aria-label={`Tùy chọn ${meal.recipeTitle}`}
                            onClick={() => { setError(""); setItemEditor({ date: day.date, meal }); }}
                          >
                            <MoreHorizontal size={18} aria-hidden="true" />
                            <span>Tùy chọn</span>
                          </button>}
                          <button
                            className="vp-icon"
                            disabled={
                              !!busy ||
                              daily.loading ||
                              !!daily.error ||
                              daily.data?.date !== day.date ||
                              day.date > today ||
                              !["active", "completed"].includes(plan.status) ||
                              meal.recorded
                            }
                            aria-label={`${meal.recorded && !daily.loading && !daily.error ? "Đã ghi nhận" : "Ghi nhận đã ăn"} ${meal.recipeTitle}`}
                            onClick={() =>
                              action(async () => {
                                await request("/nutrition/logs", {
                                  planItemId: meal.id,
                                  logDate: day.date,
                                });
                                daily.reload();
                              }, "Đã ghi nhận bữa ăn.")
                            }
                          >
                            <Check size={19} />
                            <span>
                              {meal.recorded && !daily.loading && !daily.error
                                ? "Đã ghi nhận"
                                : day.date > today ? "Bữa sắp tới" : "Ghi nhận bữa"}
                            </span>
                          </button>
                        </div>
                      </div>
                    ))}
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
              {shopping && shoppingOpen && (
                <Dialog
                  title="Danh sách đi chợ"
                  className="vp-sheet vp-plan-shopping"
                  busy={!!busy}
                  close={() => setShoppingOpen(false)}
                >
                  {error && <Notice error>{error}</Notice>}
                  <p className="vp-shopping-summary">
                    {
                      listOf(shopping.items || shopping).filter(
                        (item) => item.isBought,
                      ).length
                    }
                    /{listOf(shopping.items || shopping).length} nguyên liệu đã
                    mua
                  </p>
                  {listOf(shopping.items || shopping).map((item) => (
                    <label className="vp-check" key={item.id}>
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
                      {item.ingredientName || item.name} ·{" "}
                      {amount(item.quantityG ?? item.quantity)} g
                    </label>
                  ))}
                </Dialog>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
