import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  BookmarkCheck,
  Clock3,
  Loader2,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Users,
} from "lucide-react";
import { Button, Notice } from "./ui";
import { request } from "./api";
import { userError } from "./data";

/** Lưu / bỏ lưu công thức AI đọc từ bài cộng đồng. Trả { saved, saveCount }. */
export async function setCommunityRecipeSaved(postId, saved) {
  const result = await request(`/community/posts/${postId}/recipe/save`, { saved }, "PUT");
  if (typeof result?.saved !== "boolean" || !Number.isInteger(result.saveCount))
    throw new Error("Chưa xác nhận được thao tác lưu. Tải lại trang để kiểm tra.");
  return result;
}

export function RecipeBody({ recipe, interactive = true }) {
  const [checked, setChecked] = useState([]);
  const ingredients = recipe.ingredients || [];
  const steps = recipe.steps || [];

  const toggle = (idx) => {
    setChecked((prev) => (prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx]));
  };

  return (
    <>
      {recipe.summary && <p className="vp-crecipe-summary">{recipe.summary}</p>}
      <div className="vp-crecipe-meta">
        {recipe.servings && <span><Users size={14} aria-hidden="true" /> {recipe.servings} khẩu phần</span>}
        {recipe.cookMinutes && <span><Clock3 size={14} aria-hidden="true" /> {recipe.cookMinutes} phút</span>}
        {ingredients.length > 0 && <span>{ingredients.length} nguyên liệu</span>}
        {steps.length > 0 && <span>{steps.length} bước</span>}
      </div>
      <div className="vp-crecipe-columns">
        <section aria-label="Nguyên liệu">
          <div className="vp-crecipe-col-head">
            <h3>Nguyên liệu</h3>
            {interactive && checked.length > 0 && (
              <button type="button" className="vp-crecipe-reset" onClick={() => setChecked([])}>
                <RotateCcw size={12} aria-hidden="true" /> {checked.length}/{ingredients.length}
              </button>
            )}
          </div>
          <ul>
            {ingredients.map((item, i) => {
              const done = interactive && checked.includes(i);
              return (
                <li key={i} className={done ? "is-checked" : undefined}>
                  {interactive ? (
                    <label className="vp-crecipe-check">
                      <input type="checkbox" checked={done} onChange={() => toggle(i)} />
                      <span>{item.name}</span>
                      {item.amount && <small>{item.amount}</small>}
                    </label>
                  ) : (
                    <>
                      <span>{item.name}</span>
                      {item.amount && <small>{item.amount}</small>}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-label="Cách làm">
          <h3>Cách làm</h3>
          <ol>
            {steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

/**
 * Công thức AI đọc từ nội dung bài viết. Chỉ để tham khảo/lưu riêng — không phải công thức trong kho VeggieAI.
 * Người xem chỉ nhận bản "ready"; tác giả thấy thêm trạng thái đang đọc / không có / lỗi và nút đọc lại.
 */
export function CommunityRecipe({ post, user, go, flash, update }) {
  const recipe = post.communityRecipe;
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const published = post.status === "published";
  const pending = recipe?.status === "pending";
  const latest = useRef({ post, update });
  latest.current = { post, update };

  useEffect(() => {
    if (!pending) return;
    let tries = 0;
    let stopped = false;
    let timer;
    const poll = async () => {
      if (stopped || ++tries > 20) return;
      try {
        const fresh = await request(`/community/posts/${post.id}`);
        if (stopped) return;
        if (fresh?.communityRecipe?.status !== "pending") {
          const { post: current, update: apply } = latest.current;
          apply({ ...current, communityRecipe: fresh?.communityRecipe ?? null });
          return;
        }
      } catch {
        /* thử lại ở lượt sau */
      }
      timer = setTimeout(poll, 3000);
    };
    timer = setTimeout(poll, 2500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [pending, post.id]);

  if (!recipe) return null;

  const run = async (key, fn) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(userError(e));
    } finally {
      lock.current = false;
      setBusy("");
    }
  };
  const toggleSave = () => {
    if (!user) return go("login");
    run("save", async () => {
      const result = await setCommunityRecipeSaved(post.id, !recipe.saved);
      update({ ...post, communityRecipe: { ...recipe, saved: result.saved, saveCount: result.saveCount } });
      flash(result.saved ? "Đã lưu vào Món đã lưu." : "Đã bỏ lưu công thức.");
    });
  };
  const reread = post.canEdit && (
    <button
      type="button"
      className="vp-text-button"
      disabled={!!busy}
      onClick={() =>
        run("extract", async () => {
          const next = await request(`/community/posts/${post.id}/recipe/extract`, {});
          if (!next?.status) throw new Error("Chưa gửi được yêu cầu đọc lại.");
          update({ ...post, communityRecipe: next });
        })
      }
    >
      <RefreshCw size={14} aria-hidden="true" /> {busy === "extract" ? "Đang gửi…" : "Đọc lại công thức"}
    </button>
  );

  if (recipe.status !== "ready") {
    return (
      <aside className="vp-crecipe vp-crecipe-status" id="post-recipe" aria-live="polite">
        {pending ? (
          <p><Loader2 size={16} className="vp-crecipe-spin" aria-hidden="true" /> Veggie đang đọc công thức trong bài…</p>
        ) : recipe.status === "failed" ? (
          <p><Sparkles size={16} aria-hidden="true" /> Chưa đọc được công thức trong bài (máy chủ AI đang bận).</p>
        ) : (
          <p><Sparkles size={16} aria-hidden="true" /> Chưa nhận diện được công thức. Ghi rõ mục “Nguyên liệu” và “Cách làm” để người đọc lưu được món.</p>
        )}
        {!pending && reread}
        {error && <Notice error>{error}</Notice>}
      </aside>
    );
  }

  return (
    <section className="vp-crecipe" id="post-recipe" aria-labelledby="post-recipe-title">
      <header>
        <div className="vp-crecipe-head-row">
          <span className="vp-crecipe-badge"><Sparkles size={14} aria-hidden="true" /> Công thức tóm tắt từ bài</span>
          {recipe.saveCount > 0 && <small className="vp-crecipe-saves">{recipe.saveCount} lượt lưu</small>}
        </div>
        <h2 id="post-recipe-title">{recipe.title || post.title}</h2>
      </header>
      <RecipeBody recipe={recipe} />
      <footer>
        {published && (
          <Button secondary={recipe.saved} disabled={!!busy} aria-pressed={recipe.saved} onClick={toggleSave}>
            {recipe.saved ? <BookmarkCheck size={17} aria-hidden="true" /> : <Bookmark size={17} aria-hidden="true" />}
            {busy === "save" ? "Đang lưu…" : recipe.saved ? "Đã lưu món" : "Lưu công thức"}
          </Button>
        )}
        <button
          type="button"
          className="vp-text-button"
          onClick={() => go(user ? "chatbot" : "login")}
        >
          <MessageCircle size={15} aria-hidden="true" /> Hỏi Veggie dinh dưỡng / đổi nguyên liệu
        </button>
        {reread}
      </footer>
      <p className="vp-crecipe-note">
        Tóm tắt tham khảo từ bài chia sẻ của thành viên, chưa nằm trong kho dinh dưỡng kiểm duyệt VeggieAI.
      </p>
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}
