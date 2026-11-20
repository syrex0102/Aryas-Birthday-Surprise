export interface StoppableAnimation {
  stop(): void;
}

export function stopTrackedAnimations(
  animations: Set<StoppableAnimation>,
): void {
  const active = Array.from(animations);
  animations.clear();
  active.forEach((animation) => animation.stop());
}
