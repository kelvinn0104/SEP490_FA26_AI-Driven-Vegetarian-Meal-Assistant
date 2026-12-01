export function VeggieMascot({ active = false, pose }) {
  return <span className="vp-veggie" data-active={active || undefined} data-pose={pose} aria-hidden="true" />;
}
