import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computeSessionDuration,
  getMotionScale,
  getSteppedIndex,
  getTransitionDirection,
  resolveEditorVisibleDays,
} from "./motion-helpers";

describe("motion-helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("--k");
  });

  it("computes directional signs for day transitions", () => {
    expect(getTransitionDirection(0, 3)).toBe(1);
    expect(getTransitionDirection(4, 1)).toBe(-1);
    expect(getTransitionDirection(2, 2)).toBe(0);
  });

  it("clamps stepped keyboard index within bounds", () => {
    expect(getSteppedIndex(0, -1, 5)).toBe(0);
    expect(getSteppedIndex(0, 1, 5)).toBe(1);
    expect(getSteppedIndex(4, 1, 5)).toBe(4);
    expect(getSteppedIndex(4, -1, 5)).toBe(3);
  });

  it("reads --k multiplier and respects prefers-reduced-motion", () => {
    expect(getMotionScale()).toBe(1);
    document.documentElement.style.setProperty("--k", "4");
    expect(getMotionScale()).toBe(4);

    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockReturnValue({ matches: true } as MediaQueryList)
    );
    expect(getMotionScale()).toBe(0);
  });

  it("formats session duration and reports invalid time ranges", () => {
    expect(computeSessionDuration("08:40", "10:20")).toEqual({
      text: "Duración 1 h 40 min",
      valid: true,
    });
    expect(computeSessionDuration("08:00", "10:00")).toEqual({
      text: "Duración 2 h",
      valid: true,
    });
    expect(computeSessionDuration("09:00", "09:50")).toEqual({
      text: "Duración 50 min",
      valid: true,
    });
    expect(computeSessionDuration("", "10:00")).toEqual({
      text: "Indica inicio y fin",
      valid: false,
    });
    expect(computeSessionDuration("10:20", "08:40")).toEqual({
      text: "La hora de fin debe ser posterior al inicio",
      valid: false,
    });
  });

  it("shows Mon-Fri by default and includes Saturday or Sunday only when sessions exist", () => {
    expect(resolveEditorVisibleDays([])).toEqual([1, 2, 3, 4, 5]);
    expect(resolveEditorVisibleDays([{ day_of_week: 1 }, { day_of_week: 3 }])).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(resolveEditorVisibleDays([{ day_of_week: 6 }])).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect(resolveEditorVisibleDays([{ day_of_week: 7 }])).toEqual([
      1, 2, 3, 4, 5, 7,
    ]);
    expect(resolveEditorVisibleDays([{ day_of_week: 6 }, { day_of_week: 7 }])).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
  });
});
