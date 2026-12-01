import { useState } from "react";
import { X, Leaf, RotateCcw, Play, ExternalLink } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { amount, splitRecipeInstructions } from "./data";
import { Dialog } from "./ui";

export function KitchenView({ recipe, servings, onClose }) {
  const [checked, setChecked] = useState([]);
  const ingredients = Array.isArray(recipe.ingredients)
    ? recipe.ingredients
    : [];
  const factor = servings / (Number(recipe.servings) || 1);
  const { steps, videos } = splitRecipeInstructions(recipe.instructions);
  return (
    <Dialog
      title={recipe.title}
      close={onClose}
      className="vp-kitchen"
      heading={false}
    >
      <div className="vp-kitchen-inner">
        <header>
          <div>
            <span className="vp-eyebrow">
              <Leaf size={14} /> Trong bếp
            </span>
            <h1>{recipe.title}</h1>
            <p>{servings} khẩu phần</p>
          </div>
          <button
            className="vp-icon"
            onClick={onClose}
            aria-label="Đóng chế độ nấu ăn"
          >
            <X size={21} />
          </button>
        </header>
        <div className="vp-kitchen-columns">
          <section className="vp-kitchen-ingredients">
            <div className="vp-section-heading">
              <h2>Chuẩn bị</h2>
              {ingredients.length > 0 && (
                <span aria-live="polite">
                  {checked.length}/{ingredients.length}
                </span>
              )}
            </div>
            {ingredients.length > 0 && (
              <progress
                value={checked.length}
                max={ingredients.length}
                aria-label="Nguyên liệu đã chuẩn bị"
              />
            )}
            {ingredients.length ? (
              ingredients.map((item, i) => (
                <label
                  className={`vp-check ${checked.includes(i) ? "is-ready" : ""}`}
                  key={item.ingredientId || i}
                >
                  <input
                    type="checkbox"
                    checked={checked.includes(i)}
                    onChange={(e) =>
                      setChecked((previous) =>
                        e.target.checked
                          ? [...previous, i]
                          : previous.filter((v) => v !== i),
                      )
                    }
                  />
                  <span>
                    {item.name || item.ingredientName}
                    <small>
                      {amount(item.quantityG ?? item.quantity, factor)}{" "}
                      {item.unit || "g"}
                    </small>
                  </span>
                </label>
              ))
            ) : (
              <p>Công thức chưa có định lượng nguyên liệu.</p>
            )}
            {checked.length > 0 && (
              <button className="vp-text-button" onClick={() => setChecked([])}>
                <RotateCcw size={14} />
                Đánh dấu lại từ đầu
              </button>
            )}
          </section>
          <section className="vp-kitchen-method">
            <h2>Cách nấu</h2>
            <div className="vp-prose">
              {steps ? (
                <ReactMarkdown>{steps}</ReactMarkdown>
              ) : (
                <p>Chưa có hướng dẫn nấu cho công thức này.</p>
              )}
            </div>
            {videos.length > 0 && (
              <div className="vp-kitchen-videos">
                <small>Video hướng dẫn tham khảo</small>
                <div>
                  {videos.map((v) => (
                    <a key={v.youtubeId} href={v.url} target="_blank" rel="noopener noreferrer">
                      <Play size={13} fill="currentColor" aria-hidden="true" />
                      <span>{v.title}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </Dialog>
  );
}
