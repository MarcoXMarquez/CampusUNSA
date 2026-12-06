/**
 * Pure helpers for sober iOS motion calculations and schedule editor state.
 */

export function getTransitionDirection(
  prevIndex: number,
  nextIndex: number
): -1 | 0 | 1 {
  if (nextIndex > prevIndex) return 1;
  if (nextIndex < prevIndex) return -1;
  return 0;
}

export function getSteppedIndex(
  currentIndex: number,
  delta: -1 | 1,
  length: number
): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(length - 1, currentIndex + delta));
}

export function getMotionScale(): number {
  if (typeof window === "undefined") return 1;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return 0;
  }
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--k")
    .trim();
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
}

function parseMinutes(value: string): number | null {
  const parts = value.split(":");
  if (parts.length !== 2) return null;
  const hours = Number.parseInt(parts[0], 10);
  const mins = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  return hours * 60 + mins;
}

export function computeSessionDuration(
  startTime: string,
  endTime: string
): { text: string; valid: boolean } {
  if (!startTime || !endTime) {
    return { text: "Indica inicio y fin", valid: false };
  }
  const start = parseMinutes(startTime);
  const end = parseMinutes(endTime);
  if (start === null || end === null) {
    return { text: "Indica inicio y fin", valid: false };
  }
  const diff = end - start;
  if (diff <= 0) {
    return {
      text: "La hora de fin debe ser posterior al inicio",
      valid: false,
    };
  }
  const hours = Math.floor(diff / 60);
  const minutes = diff % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} h`);
  if (minutes > 0) parts.push(`${minutes} min`);
  return {
    text: `Duración ${parts.join(" ")}`,
    valid: true,
  };
}

export function resolveEditorVisibleDays(
  blocks: ReadonlyArray<{ day_of_week: number }>
): number[] {
  const days = [1, 2, 3, 4, 5];
  if (blocks.some((block) => block.day_of_week === 6)) {
    days.push(6);
  }
  if (blocks.some((block) => block.day_of_week === 7)) {
    days.push(7);
  }
  return days;
}
