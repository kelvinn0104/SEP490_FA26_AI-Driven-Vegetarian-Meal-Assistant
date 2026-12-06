import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, CookingPot, Shuffle } from "lucide-react";
import { amount, listOf, safeImage } from "./data";
import { VeggieMascot } from "./VeggieMascot";

export function RecipeRoll({ resource, open }) {
  const titleId = useId();
  const [pick, setPick] = useState(null);
  const [rolling, setRolling] = useState(false);
  const retryTimer = useRef(null);
  const recipes = listOf(resource.data).filter((recipe) => recipe?.id && recipe.title);
  const photo = pick && safeImage(pick.imageUrl);
  const busy = rolling || resource.loading;
  useEffect(() => () => clearTimeout(retryTimer.current), []);

  function roll() {
    if (busy || !recipes.length) return;
    const other = recipes.filter((recipe) => recipe.id !== pick?.id);
    const options = other.length ? other : recipes;
    const next = options[Math.floor(Math.random() * options.length)];
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPick(next);
      return;
    }
    setRolling(true);
    retryTimer.current = setTimeout(() => {
      setPick(next);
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
              {pick.kcalPerServing > 0 && <span>{amount(pick.kcalPerServing)} kcal / phần</span>}
            </div>
          ) : (
            <p>{resource.error ? "Chưa tải được kho món." : resource.loading ? "Đang tải kho món…" : recipes.length
              ? "Chọn ngẫu nhiên từ kho công thức." : "Kho món chưa có công thức."}</p>
          )}
        </div>
        <div className="vp-roll-actions">
          <button className="vp-button" type="button" onClick={resource.error ? resource.reload : roll}
            disabled={busy || (!resource.error && (!recipes.length || (pick && recipes.length === 1)))}>
            <Shuffle size={18} aria-hidden="true" />
            {resource.error ? "Tải lại kho" : pick ? "Bốc món khác" : "Bốc một món"}
          </button>
          {pick && !rolling && <button className="vp-roll-open" type="button" onClick={() => open(pick.id)}>
            Xem cách nấu <ArrowUpRight size={17} aria-hidden="true" />
          </button>}
        </div>
      </div>
      <div className="vp-roll-stage" aria-hidden="true">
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
