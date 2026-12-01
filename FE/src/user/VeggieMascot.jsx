export function VeggieMascot({ active = false, pose, facing, walking = false }) {
  return (
    <span
      className="vp-veggie"
      data-active={active || undefined}
      data-pose={pose || undefined}
      data-facing={facing || undefined}
      data-walking={walking || undefined}
      aria-hidden="true"
    />
  );
}
