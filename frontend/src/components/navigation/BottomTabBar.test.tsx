import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BottomTabBar } from "./BottomTabBar";

describe("BottomTabBar liquid glass navigation dock", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders floating liquid-glass capsule dock with 5 accessible controls and elevated crimson + FAB", () => {
    const onSelectTab = vi.fn();
    const onOpenNewTask = vi.fn();

    const { container } = render(
      <BottomTabBar
        activeTab="tareas"
        onSelectTab={onSelectTab}
        onOpenNewTask={onOpenNewTask}
      />
    );

    const dock = container.querySelector(".liquid-glass-dock");
    expect(dock).not.toBeNull();
    expect(dock?.className).toContain("rounded-full");

    const svgFilter = container.querySelector("#campus-liquid-glass-dock");
    expect(svgFilter).not.toBeNull();

    const tareasBtn = screen.getByRole("button", { name: "Tareas" });
    const horarioBtn = screen.getByRole("button", { name: "Horario" });
    const createBtn = screen.getByRole("button", { name: "Crear nueva tarea" });
    const hugoBtn = screen.getByRole("button", { name: "Hugo" });
    const tuBtn = screen.getByRole("button", { name: "Tú" });

    expect(tareasBtn.getAttribute("aria-current")).toBe("page");
    expect(horarioBtn.getAttribute("aria-current")).toBeNull();

    // Central + FAB elevates above dock rim with solid crimson fill, subtle border, soft shadow, and press scale
    expect(createBtn.className).toContain("-translate-y-4");
    expect(createBtn.className).toContain("rounded-full");
    expect(createBtn.className).toContain("bg-brand-cta");
    expect(createBtn.className).toContain("shadow-layer-fab");
    expect(createBtn.className).toContain("active:scale-95");

    fireEvent.click(horarioBtn);
    expect(onSelectTab).toHaveBeenCalledWith("horario");

    fireEvent.click(hugoBtn);
    expect(onSelectTab).toHaveBeenCalledWith("hugo");

    fireEvent.click(tuBtn);
    expect(onSelectTab).toHaveBeenCalledWith("ajustes");

    fireEvent.click(createBtn);
    expect(onOpenNewTask).toHaveBeenCalledTimes(1);
  });

  it("moves the single shared lens to the selected tab and leaves the create slot independent", () => {
    render(
      <BottomTabBar
        activeTab="horario"
        onSelectTab={vi.fn()}
        onOpenNewTask={vi.fn()}
      />
    );

    const horarioBtn = screen.getByRole("button", { name: "Horario" });
    const tareasBtn = screen.getByRole("button", { name: "Tareas" });

    expect(horarioBtn.getAttribute("aria-current")).toBe("page");
    expect(horarioBtn.className).toContain("text-brand-action");
    expect(horarioBtn.className).toContain("transition-colors");
    const lens = document.querySelector("[data-dock-lens]");
    expect(document.querySelectorAll("[data-dock-lens]")).toHaveLength(1);
    expect(lens?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("navigation").style.getPropertyValue("--dock-lens-column")).toBe("1");
    expect(horarioBtn.className).not.toContain("bg-brand-action");
    expect(horarioBtn.className).not.toContain("ring-");
    expect(tareasBtn.className).toContain("text-ink-secondary");
    expect(tareasBtn.className).not.toContain("bg-");
  });

  it("keeps a touch preview when implicit capture transfers from the tab to the dock", () => {
    const selectTab = vi.fn();
    const { container } = render(
      <BottomTabBar activeTab="tareas" onSelectTab={selectTab} onOpenNewTask={vi.fn()} />,
    );
    const nav = screen.getByRole("navigation");
    const track = container.querySelector("[data-dock-lens]");
    if (!track) throw new Error("Missing dock lens track");
    const bounds = new DOMRect(10, 10, 350, 70);
    vi.spyOn(track, "getBoundingClientRect").mockReturnValue(bounds);
    vi.spyOn(nav, "getBoundingClientRect").mockReturnValue(bounds);
    Object.defineProperty(nav, "setPointerCapture", { value: vi.fn() });

    const tareas = screen.getByRole("button", { name: "Tareas" });
    const hugo = screen.getByRole("button", { name: "Hugo" });
    const dispatch = (target: HTMLElement, type: string, clientX: number) => {
      const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY: 40 });
      Object.defineProperties(event, {
        isPrimary: { value: true },
        pointerId: { value: 1 },
      });
      fireEvent(target, event);
    };
    dispatch(tareas, "pointerdown", 45);
    dispatch(tareas, "pointermove", 90);
    dispatch(tareas, "lostpointercapture", 90);
    dispatch(nav, "pointermove", 255);

    expect(hugo.getAttribute("data-dock-preview")).toBe("true");
    expect(tareas.getAttribute("aria-current")).toBe("page");
    expect(selectTab).not.toHaveBeenCalled();
    dispatch(nav, "pointerup", 255);
    expect(selectTab).toHaveBeenCalledExactlyOnceWith("hugo");
  });

  it("disables gentle SVG turbulence animation when prefers-reduced-motion is reduce", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation(
        (query: string): MediaQueryList =>
          ({
            matches: query === "(prefers-reduced-motion: reduce)",
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
          }) as unknown as MediaQueryList
      )
    );

    try {
      const { container } = render(
        <BottomTabBar
          activeTab="tareas"
          onSelectTab={vi.fn()}
          onOpenNewTask={vi.fn()}
        />
      );

      expect(container.querySelector("#campus-liquid-glass-dock")).not.toBeNull();
      expect(
        container.querySelector("#campus-liquid-glass-dock animate")
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hides the dock cleanly when hiddenByKeyboard is true", () => {
    const { container, rerender } = render(
      <BottomTabBar
        activeTab="hugo"
        onSelectTab={vi.fn()}
        onOpenNewTask={vi.fn()}
        hiddenByKeyboard={false}
      />
    );

    const footer = container.querySelector("footer") as HTMLElement;
    expect(footer.getAttribute("data-keyboard-hidden")).toBe("false");
    expect(footer.className).not.toContain("hidden");

    rerender(
      <BottomTabBar
        activeTab="hugo"
        onSelectTab={vi.fn()}
        onOpenNewTask={vi.fn()}
        hiddenByKeyboard={true}
      />
    );

    expect(footer.getAttribute("data-keyboard-hidden")).toBe("true");
    expect(footer.getAttribute("aria-hidden")).toBe("true");
    expect(footer.className).toContain("hidden");
  });

  it("renders circular user avatar in the Tu tab and falls back to UserCircle on error or absence", () => {
    const { rerender } = render(
      <BottomTabBar
        activeTab="ajustes"
        onSelectTab={vi.fn()}
        onOpenNewTask={vi.fn()}
        userAvatarUrl="https://example.com/avatar.webp"
      />
    );

    const tuBtn = screen.getByRole("button", { name: "Tú" });
    const img = tuBtn.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("src")).toBe("https://example.com/avatar.webp");
    expect(img?.parentElement?.className).toContain("border-brand-action");

    fireEvent.error(img as HTMLImageElement);
    expect(tuBtn.querySelector("img")).toBeNull();
    expect(tuBtn.querySelector("svg")).not.toBeNull();

    rerender(
      <BottomTabBar
        activeTab="tareas"
        onSelectTab={vi.fn()}
        onOpenNewTask={vi.fn()}
        userAvatarUrl={null}
      />
    );
    expect(screen.getByRole("button", { name: "Tú" }).querySelector("img")).toBeNull();
    expect(screen.getByRole("button", { name: "Tú" }).querySelector("svg")).not.toBeNull();
  });
});
