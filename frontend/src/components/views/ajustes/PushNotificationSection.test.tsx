import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PushNotificationSection } from "./PushNotificationSection";

const mockUseWebPush = vi.fn();

vi.mock("@/hooks/useWebPush", () => ({
  useWebPush: (args: unknown) => mockUseWebPush(args),
}));

describe("PushNotificationSection", () => {
  beforeEach(() => {
    mockUseWebPush.mockReset();
  });

  it("shows iOS Add to Home Screen guidance when opened in regular iOS Safari", () => {
    mockUseWebPush.mockReturnValue({
      status: "ios-install-required",
      busy: false,
      testing: false,
      savingPreferences: false,
      preferences: { remind_24h: true, remind_1h: true, remind_15m: true },
      feedback: null,
      error: null,
      enable: vi.fn(),
      disable: vi.fn(),
      sendTest: vi.fn(),
      toggleWindow: vi.fn(),
    });

    render(<PushNotificationSection token="jwt" isOnline />);
    expect(screen.getByText(/Añadir a pantalla de inicio/i)).toBeTruthy();
  });

  it("allows enabling, toggling reminder windows, and sending a test notification", async () => {
    const enable = vi.fn().mockResolvedValue(undefined);
    const sendTest = vi.fn().mockResolvedValue(undefined);
    const toggleWindow = vi.fn().mockResolvedValue(undefined);
    mockUseWebPush.mockReturnValue({
      status: "inactive",
      busy: false,
      testing: false,
      savingPreferences: false,
      preferences: { remind_24h: true, remind_1h: true, remind_15m: true },
      feedback: null,
      error: null,
      enable,
      disable: vi.fn(),
      sendTest,
      toggleWindow,
    });

    const { rerender } = render(<PushNotificationSection token="jwt" isOnline />);
    fireEvent.click(screen.getByRole("button", { name: /Activar alertas/i }));
    await waitFor(() => expect(enable).toHaveBeenCalledTimes(1));

    mockUseWebPush.mockReturnValue({
      status: "active",
      busy: false,
      testing: false,
      savingPreferences: false,
      preferences: { remind_24h: true, remind_1h: false, remind_15m: true },
      feedback: "Notificación de prueba enviada",
      error: null,
      enable,
      disable: vi.fn(),
      sendTest,
      toggleWindow,
    });

    rerender(<PushNotificationSection token="jwt" isOnline />);
    const chip24 = screen.getByRole("button", { name: "24 h" });
    const chip1 = screen.getByRole("button", { name: "1 h" });
    expect(chip24.getAttribute("aria-pressed")).toBe("true");
    expect(chip1.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(chip1);
    await waitFor(() => expect(toggleWindow).toHaveBeenCalledWith("remind_1h"));

    fireEvent.click(screen.getByRole("button", { name: /Probar notificación/i }));
    await waitFor(() => expect(sendTest).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Notificación de prueba enviada/i)).toBeTruthy();
  });
});
