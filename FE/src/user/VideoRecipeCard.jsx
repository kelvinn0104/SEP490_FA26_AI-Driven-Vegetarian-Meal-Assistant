import { useState } from "react";
import { AlertTriangle, Clock3, ExternalLink, Leaf, Lightbulb, Play, Sparkles, Users, X } from "lucide-react";

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

/** Giây → "m:ss" hoặc "h:mm:ss". */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Link xem video từ giây thứ `at` trên YouTube. */
export const videoAt = (videoId, at) =>
  `https://www.youtube.com/watch?v=${videoId}${Number.isInteger(at) && at > 0 ? `&t=${at}s` : ""}`;

/**
 * Công thức Veggie tóm tắt từ video YouTube người dùng gửi trong chat:
 * thẻ video (bấm để xem ngay trong chat), bảng nguyên liệu + các bước (bấm mốc thời gian để tua tới bước đó),
 * cảnh báo nguyên liệu không chay / dị ứng và mẹo từ video.
 */
export function VideoRecipeCard({ recipe }) {
  const [player, setPlayer] = useState(null); // { start, key } khi đang mở player
  if (!recipe || recipe.status !== "ready" || !VIDEO_ID.test(recipe.videoId ?? "")) return null;

  const play = (start = 0) => setPlayer({ start, key: Date.now() });
  const ingredients = (Array.isArray(recipe.ingredients) ? recipe.ingredients : []).filter((item) => item?.name);
  const steps = (Array.isArray(recipe.steps) ? recipe.steps : []).filter((step) => step?.text);
  const nonVeg = ingredients.filter((item) => item?.vegetarian === false).length;
  const warnings = Array.isArray(recipe.allergyWarnings) ? recipe.allergyWarnings : [];
  const tips = Array.isArray(recipe.tips) ? recipe.tips : [];
  const fromDescription = recipe.source === "description" || recipe.source === "rule";
  const title = recipe.title || recipe.videoTitle || "Công thức từ video";

  return (
    <section className="vp-crecipe vp-vrecipe" aria-label={`Công thức tóm tắt từ video: ${title}`}>
      <header>
        <div className="vp-crecipe-head-row">
          <span className="vp-crecipe-badge"><Sparkles size={14} aria-hidden="true" /> Công thức tóm tắt từ video</span>
          <span className={`vp-vrecipe-veg ${nonVeg ? "warn" : ""}`}>
            <Leaf size={13} aria-hidden="true" /> {nonVeg ? `${nonVeg} nguyên liệu không chay` : "Toàn bộ nguyên liệu chay"}
          </span>
        </div>
        <h2>{title}</h2>
      </header>

      <div className="vp-vrecipe-video">
        {player ? (
          <div className="vp-vrecipe-frame">
            <iframe
              key={player.key}
              src={`https://www.youtube-nocookie.com/embed/${recipe.videoId}?autoplay=1&rel=0&start=${player.start}`}
              title={recipe.videoTitle || "Video YouTube"}
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
            <button type="button" className="vp-icon vp-vrecipe-close" aria-label="Đóng video" onClick={() => setPlayer(null)}>
              <X size={16} />
            </button>
          </div>
        ) : (
          <button type="button" className="vp-vrecipe-thumb" onClick={() => play(0)} aria-label="Xem video ngay trong chat">
            <img src={recipe.thumbnailUrl} alt="" loading="lazy" />
            <span><Play size={22} aria-hidden="true" /></span>
          </button>
        )}
        <div className="vp-vrecipe-source">
          <strong>{recipe.videoTitle || "Video YouTube"}</strong>
          <small>
            {[recipe.channelTitle, Number.isInteger(recipe.durationSeconds) ? clock(recipe.durationSeconds) : null]
              .filter(Boolean).join(" · ")}
          </small>
          <a href={videoAt(recipe.videoId, 0)} target="_blank" rel="noopener noreferrer">
            Mở trên YouTube <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </div>

      {recipe.summary && <p className="vp-crecipe-summary">{recipe.summary}</p>}
      <div className="vp-crecipe-meta">
        {recipe.servings > 0 && <span><Users size={14} aria-hidden="true" /> {recipe.servings} khẩu phần</span>}
        {recipe.cookMinutes > 0 && <span><Clock3 size={14} aria-hidden="true" /> {recipe.cookMinutes} phút</span>}
        <span>{ingredients.length} nguyên liệu</span>
        <span>{steps.length} bước</span>
      </div>

      <h3>Bảng nguyên liệu</h3>
      <div className="vp-chat-table vp-vrecipe-table" tabIndex={0} role="region" aria-label="Bảng nguyên liệu">
        <table>
          <thead>
            <tr>
              <th scope="col">Nguyên liệu</th>
              <th scope="col">Định lượng</th>
              <th scope="col">Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            {ingredients.map((item, i) => (
              <tr key={i} className={item.vegetarian === false ? "is-nonveg" : undefined}>
                <td>{item.name}</td>
                <td>{item.amount || "—"}</td>
                <td>
                  {item.vegetarian === false ? (
                    <>
                      <span className="vp-vrecipe-tag">Không chay</span>
                      {item.substitute && <> → {item.substitute}</>}
                    </>
                  ) : (
                    <span className="vp-vrecipe-ok">Chay</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Cách làm</h3>
      <ol className="vp-vrecipe-steps">
        {steps.map((step, i) => {
          const at = Number.isInteger(step.startSeconds) && step.startSeconds >= 0 ? step.startSeconds : null;
          return (
            <li key={i}>
              <span>{step.text}</span>
              {at !== null && (
                <a
                  className="vp-vrecipe-time"
                  href={videoAt(recipe.videoId, at)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Xem bước ${i + 1} trong video từ ${clock(at)}`}
                  onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    play(at);
                  }}
                >
                  <Play size={11} aria-hidden="true" /> {clock(at)}
                </a>
              )}
            </li>
          );
        })}
      </ol>

      {recipe.vegetarianNote && (
        <p className="vp-vrecipe-note"><Leaf size={15} aria-hidden="true" /> {recipe.vegetarianNote}</p>
      )}
      {warnings.length > 0 && (
        <div className="vp-vrecipe-alert" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <ul>{warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      {tips.length > 0 && (
        <div className="vp-vrecipe-tips">
          <h3><Lightbulb size={15} aria-hidden="true" /> Mẹo từ video</h3>
          <ul>{tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
        </div>
      )}
      <p className="vp-crecipe-note">
        {fromDescription
          ? "AI chưa xem được video nên Veggie tóm tắt từ phần mô tả — định lượng hoặc bước làm có thể chưa đủ. "
          : ""}
        Tóm tắt tham khảo bằng AI, chưa nằm trong kho dinh dưỡng đã kiểm duyệt của VeggieAI.
      </p>
    </section>
  );
}
