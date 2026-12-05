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
      feedback: null,
      error: null,
      enable: vi.fn(),
      disable: vi.fn(),
      sendTest: vi.fn(),
    });

    render(<PushNotificationSection token="jwt" isOnline />);
    expect(screen.getByText(/Añadir a pantalla de inicio/i)).toBeTruthy();
  });

  it("allows enabling and sending a test notification on supported devices", async () => {
    const enable = vi.fn().mockResolvedValue(undefined);
    const sendTest = vi.fn().mockResolvedValue(undefined);
    mockUseWebPush.mockReturnValue({
      status: "inactive",
      busy: false,
      testing: false,
      feedback: null,
      error: null,
      enable,
      disable: vi.fn(),
      sendTest,
    });

    const { rerender } = render(<PushNotificationSection token="jwt" isOnline />);
    fireEvent.click(screen.getByRole("button", { name: /Activar alertas/i }));
    await waitFor(() => expect(enable).toHaveBeenCalledTimes(1));

    mockUseWebPush.mockReturnValue({
      status: "active",
      busy: false,
      testing: false,
      feedback: "Notificación de prueba enviada",
      error: null,
      enable,
      disable: vi.fn(),
      sendTest,
    });

    rerender(<PushNotificationSection token="jwt" isOnline />);
    fireEvent.click(screen.getByRole("button", { name: /Probar notificación/i }));
    await waitFor(() => expect(sendTest).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Notificación de prueba enviada/i)).toBeTruthy();
  });
});
