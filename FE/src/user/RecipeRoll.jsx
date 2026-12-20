import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, CookingPot, Shuffle, Undo2 } from "lucide-react";
import { amount, listOf, safeImage } from "./data";
import { VeggieMascot } from "./VeggieMascot";

export function RecipeRoll({ resource, open }) {
  const titleId = useId();
  const [history, setHistory] = useState([]);
  const [rolling, setRolling] = useState(false);
  const retryTimer = useRef(null);
  const recipes = listOf(resource.data).filter((recipe) => recipe?.id && recipe.title);
  const pick = recipes.find(item => item.id === history[0]);
  const preview = recipes.filter(item => safeImage(item.imageUrl)).slice(0, 3);
  const photo = safeImage((pick || preview[0])?.imageUrl);
  const reveal = (id) => setHistory(old => [id, ...old].slice(0, 6));
  const busy = rolling || resource.loading;
  useEffect(() => () => clearTimeout(retryTimer.current), []);

  function roll() {
    if (busy || !recipes.length) return;
    const other = recipes.filter((recipe) => recipe.id !== pick?.id);
    const unseen = other.filter(item => !history.includes(item.id));
    const options = unseen.length ? unseen : other.length ? other : recipes;
    const next = options[Math.floor(Math.random() * options.length)];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      reveal(next.id);
      return;
    }
    setRolling(true);
    retryTimer.current = setTimeout(() => {
      reveal(next.id);
      setRolling(false);
    }, 440);
  }

  return (
    <section className="vp-recipe-roll" data-rolling={rolling || undefined} aria-labelledby={titleId}>
      <div className="vp-roll-copy">
        <h2 id={titleId}>Hôm nay ăn gì?</h2>
        <div className="vp-roll-result" role="status">
          {rolling ? <p>Veggie đang chọn món…</p> : pick ? (
            <div key={pick.id} className="vp-roll-reveal">
              <strong>{pick.title}</strong>
              {pick.kcalPerServing > 0 && <span>{amount(pick.kcalPerServing)} kcal cho 1 người</span>}
            </div>
          ) : (
            <p>{resource.error ? "Chưa tải được kho món." : resource.loading ? "Đang tải kho món…" : recipes.length
              ? "Thử để Veggie chọn giúp bạn một món." : "Kho món chưa có công thức."}</p>
          )}
        </div>
        <div className="vp-roll-actions">
          <button className="vp-button" type="button" onClick={resource.error ? resource.reload : roll}
            disabled={busy || (!resource.error && (!recipes.length || (pick && recipes.length === 1)))}>
            <Shuffle size={18} aria-hidden="true" />
            {resource.error ? "Tải lại kho" : pick ? "Bốc món khác" : "Bốc một món"}
          </button>
          {history.length > 1 && !rolling && <button type="button" className="vp-roll-back" title="Quay lại món trước"
            aria-label="Quay lại món trước" onClick={() => setHistory(old => old.slice(1))}>
            <Undo2 size={18} aria-hidden="true" />
          </button>}
          {pick && !rolling && <button className="vp-roll-open" type="button" onClick={() => open(pick.id)}>
            Xem cách nấu <ArrowUpRight size={17} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <div className="vp-roll-stage" aria-hidden="true">
        {!pick && preview.slice(1).map((item, i) => (
          <img key={item.id} className={'vp-roll-side side-' + i} src={safeImage(item.imageUrl)} alt=""
            loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />
        ))}
        <div className="vp-roll-plate" key={pick?.id ?? "empty"} data-picked={!!pick || undefined}>
          {photo ? <img src={photo} alt="" width="240" height="240" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} /> : null}
          <CookingPot size={38} strokeWidth={1.35} />
        </div>
        <span className="vp-roll-lid" />
        <div className="vp-roll-mascot"><VeggieMascot active={rolling} pose={pick && !rolling ? "happy" : undefined} /></div>
      </div>
    </section>
  );
}
