import { useState } from "react";
import { CookingPot, Bookmark, Check, ArrowLeft, Play, ExternalLink, MessageCircle } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { KitchenView } from "./KitchenView";
import { useResource, Button, State, RecipeImage } from "./ui";
import { amount, userError, categoryLabel, isTestContent, splitRecipeInstructions } from "./data";
import { request } from "./api";
export function RecipeDetail({ id, go, user, flash, returnPlanId, returnDate }) {
  const resource = useResource(
    (signal) =>
      id
        ? request(
            `/Recipes/${encodeURIComponent(id)}`,
            undefined,
            undefined,
            signal,
          ).then((recipe) => {
            if (isTestContent(recipe) || recipe?.status !== "published")
              throw new Error("Công thức này chưa sẵn sàng.");
            return recipe;
          })
        : Promise.reject(new Error("Liên kết thiếu mã công thức.")),
    [id, user?.id],
  );
  const [servings, setServings] = useState(null);
  const [cooking, setCooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [favorite, setFavorite] = useState(null);
  const recipe = resource.data;
  const saved = favorite ?? (recipe?.isFavorite === true);
  const base = Number(recipe?.servings) || 1;
  const factor = (servings || base) / base;
  const save = async () => {
    if (!user) return go("login");
    setSaving(true);
    try {
      await request(`/recipes/${encodeURIComponent(id)}/favorite`, undefined, saved ? "DELETE" : "POST");
      setFavorite(!saved);
      flash(saved ? "Đã bỏ lưu món." : "Đã lưu món vào bộ sưu tập.");
    } catch (e) {
      flash(userError(e));
    } finally {
      setSaving(false);
    }
  };
  const nutrients = [
    ["Năng lượng", recipe?.kcalPerServing, "kcal"],
    ["Đạm", recipe?.proteinG, "g"],
    ["Tinh bột", recipe?.carbG, "g"],
    ["Chất béo", recipe?.fatG, "g"],
    ["Sắt", recipe?.ironMg, "mg"],
    ["Vitamin B12", recipe?.b12Mcg, "µg"],
    ["Canxi", recipe?.calciumMg, "mg"],
    ["Kẽm", recipe?.zincMg, "mg"],
  ];
  const planQuery = returnDate ? { date: returnDate } : {};
  const backHref = returnPlanId ? `/planner?${new URLSearchParams({ id: returnPlanId, ...planQuery })}` : "/discover";
  return (
    <div className="vp-detail">
      <a className="vp-back" href={backHref} onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (returnPlanId) go("planner", returnPlanId, planQuery);
        else go("discover");
      }}>
        <ArrowLeft size={17} aria-hidden="true" />
        {returnPlanId ? "Về thực đơn" : "Công thức chay"}
      </a>
      <State resource={resource} heading="h1">
        {recipe && (
          <>
            <div className="vp-detail-top">
              <RecipeImage key={id} recipe={recipe} priority width="640" height="480" />
              <div className="vp-recipe-intro">
                <span className="vp-recipe-category">
                  {categoryLabel(recipe.category) || "Công thức chay"}
                </span>
                <h1>{recipe.title}</h1>
                {recipe.description && <p>{recipe.description}</p>}
                <div className="vp-recipe-facts">
                  <label className="vp-recipe-portions">
                    Số khẩu phần
                    <input
                      name="servings"
                      autoComplete="off"
                      inputMode="numeric"
                      type="number"
                      min="1"
                      max="20"
                      value={servings || base}
                      onChange={(e) =>
                        setServings(
                          Math.max(
                            1,
                            Math.min(20, Number(e.target.value) || 1),
                          ),
                        )
                      }
                    />
                  </label>

                  <div>
                    <small>Mỗi khẩu phần</small>
                    <strong>
                      {amount(recipe.kcalPerServing)}{recipe.kcalPerServing != null && <small> kcal</small>}
                    </strong>
                  </div>
                </div>
                <div className="vp-actions">
                  <Button
                    onClick={() => setCooking(true)}
                    disabled={!recipe.instructions}
                  >
                    <CookingPot size={18} aria-hidden="true" />
                    Vào bếp
                  </Button>
                  <Button secondary disabled={saving} aria-pressed={saved} onClick={save}>
                    {saved ? <Check size={17} aria-hidden="true" /> : <Bookmark size={17} aria-hidden="true" />}
                    {saving ? "Đang cập nhật…" : saved ? "Đã lưu" : "Lưu món"}
                  </Button>
                </div>
              </div>
            </div>
            <nav className="vp-recipe-jumps" aria-label="Trong công thức">
              <a href="#nguyen-lieu">Nguyên liệu</a>
              <a href="#cach-lam">Cách làm</a>
              <a href="#dinh-duong">Dinh dưỡng</a>
            </nav>
            <div className="vp-detail-columns">
              <section>
                <div className="vp-section-heading vp-recipe-section-title">
                  <h2 id="nguyen-lieu">Nguyên liệu</h2>
                  {!!recipe.ingredients?.length && <span>{recipe.ingredients.length} loại</span>}
                </div>
                {recipe.ingredients?.length ? (
                  <ul className="vp-ingredient-list">
                    {recipe.ingredients.map((item, i) => (
                      <li key={i}>
                        {/^https:\/\/fdc\.nal\.usda\.gov\/food-details\/\d+\/nutrients$/.test(item.dataSource || "")
                          ? <a href={item.dataSource} target="_blank" rel="noreferrer" title="Nguồn USDA FoodData Central">{item.name || item.ingredientName}</a>
                          : item.name || item.ingredientName}
                        <span>
                          {item.quantityG == null && item.quantity == null
                            ? "—"
                            : `${amount(item.quantityG ?? item.quantity, factor)} ${item.unit || "g"}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    Định lượng nguyên liệu chưa được cung cấp. Không tự điều
                    chỉnh nguyên liệu theo số khẩu phần.
                  </p>
                )}
                <h2 id="cach-lam">Cách làm</h2>
                {recipe.instructions ? (() => {
                  const { steps, videos } = splitRecipeInstructions(recipe.instructions);
                  return (
                    <>
                      <div className="vp-prose">
                        <ReactMarkdown>{steps}</ReactMarkdown>
                      </div>
                      {videos.length > 0 && (
                        <section className="vp-ref-videos" aria-label="Video hướng dẫn tham khảo">
                          <h3>Video hướng dẫn tham khảo</h3>
                          <div className="vp-ref-video-list">
                            {videos.map((v) => (
                              <a
                                key={v.youtubeId}
                                className="vp-ref-video-card"
                                href={v.url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <span className="vp-ref-video-thumb">
                                  <img
                                    src={`https://i.ytimg.com/vi/${v.youtubeId}/mqdefault.jpg`}
                                    alt=""
                                    width="320"
                                    height="180"
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />
                                  <i aria-hidden="true"><Play size={14} fill="currentColor" /></i>
                                </span>
                                <span className="vp-ref-video-copy">
                                  <strong>{v.title}</strong>
                                  <small>Xem trên YouTube <ExternalLink size={12} aria-hidden="true" /></small>
                                </span>
                              </a>
                            ))}
                          </div>
                        </section>
                      )}
                    </>
                  );
                })() : (
                  <p>Chưa có hướng dẫn cho công thức này.</p>
                )}
              </section>
              <aside className="vp-panel">
                <h2 id="dinh-duong">Dinh dưỡng</h2>
                <p aria-live="polite">Tổng cho {amount(servings || base)} khẩu phần</p>
                <dl className="vp-nutrients">
                  {nutrients.slice(0, 4).map(([label, value, unit]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>
                        {amount(value, servings || base)} <small>{unit}</small>
                      </dd>
                    </div>
                  ))}
                </dl>
                <details className="vp-micronutrients">
                  <summary>Xem vi chất</summary>
                  <dl className="vp-nutrients">
                    {nutrients.slice(4).map(([label, value, unit]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>
                          {amount(value, servings || base)}{" "}
                          <small>{unit}</small>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
                <button
                  type="button"
                  className="vp-text-button vp-detail-ask-veggie"
                  onClick={() => go(user ? "chatbot" : "login")}
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  Hỏi Veggie đổi nguyên liệu / biến tấu
                </button>
                <small>
                  Dấu — nghĩa là chưa có dữ liệu. Kiểm tra nguyên liệu và dị ứng
                  của bạn trước khi nấu.
                </small>
              </aside>
            </div>
          </>
        )}
      </State>
      {cooking && recipe && (
        <KitchenView
          recipe={recipe}
          servings={servings || base}
          onClose={() => setCooking(false)}
        />
      )}
    </div>
  );
}
