/**
 * Decoration for the empty Ask Arnold panel (decision 0095): Arnold, a robot, bench pressing a loaded barbell.
 * A white drawing on a transparent background, shown faint like the Invitations card's envelope. It grows into
 * whatever height is left, and is hidden when the window is short (under 47rem tall), because a squeezed copy
 * would only show a clipped sliver. In light mode the drawing is inverted to black
 * (`.arnold-art` in index.css) so it still shows on a white panel.
 */
export function RobotBenchPress() {
  return (
    <div aria-hidden className="arnold-rise relative mx-auto mt-2 min-h-40 w-full max-w-[18rem] flex-1 [@media(max-height:47rem)]:hidden">
      <img src="/images/arnold-bench-press.webp" alt="" width={640} height={512} loading="lazy" decoding="async"
        className="arnold-art absolute inset-0 size-full select-none object-contain object-center opacity-[0.08]" draggable={false} />
    </div>
  );
}
