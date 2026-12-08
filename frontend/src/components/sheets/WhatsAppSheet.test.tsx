import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppSheet } from "./WhatsAppSheet";
import { ApiRequestError } from "@/lib/api-client";

const mockFetchMessagingOtpStatus = vi.fn();
const mockGenerateMessagingOtp = vi.fn();
const mockVerifyMessagingOtp = vi.fn();
const mockUnlinkMessagingChannel = vi.fn();

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    fetchMessagingOtpStatus: (...args: unknown[]) =>
      mockFetchMessagingOtpStatus(...args),
    generateMessagingOtp: (...args: unknown[]) =>
      mockGenerateMessagingOtp(...args),
    verifyMessagingOtp: (...args: unknown[]) =>
      mockVerifyMessagingOtp(...args),
    unlinkMessagingChannel: (...args: unknown[]) =>
      mockUnlinkMessagingChannel(...args),
  };
});

describe("WhatsAppSheet omnichannel OTP linking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchMessagingOtpStatus.mockResolvedValue({
      whatsapp_connected: false,
      whatsapp_phone: null,
      telegram_connected: false,
      telegram_chat_id: null,
      pending_whatsapp_ttl: 0,
      pending_telegram_ttl: 0,
    });
    mockGenerateMessagingOtp.mockResolvedValue({
      channel: "whatsapp",
      otp_code: "482910",
      expires_in_seconds: 300,
      expires_at: "2026-11-15T19:00:00Z",
      deep_link_url: "https://wa.me/51954123456?text=482910",
      status: "PENDING",
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it("generates a 5-minute WhatsApp OTP on open and exposes wa.me deep link and 44px controls", async () => {
    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
        "whatsapp",
        "jwt-student-1"
      );
    });

    expect(await screen.findByText("4")).toBeTruthy();
    expect(screen.getByText(/El código expira en 5:00/i)).toBeTruthy();

    const deepLink = screen.getByRole("link", {
      name: /Enviar código por WhatsApp/i,
    });
    expect(deepLink.getAttribute("href")).toBe(
      "https://wa.me/51954123456?text=482910"
    );

    const telegramTab = screen.getByRole("tab", { name: /Telegram/i });
    expect(telegramTab.className).toContain("min-h-[44px]");

    const manualInput = screen.getByLabelText(/Código OTP de 6 dígitos/i) as HTMLInputElement;
    expect(manualInput.value).toBe("");
  });

  it("does not render hardcoded bot fallback links when deep_link_url is null and supports two-step outbound send", async () => {
    mockGenerateMessagingOtp
      .mockResolvedValueOnce({
        channel: "whatsapp",
        otp_code: "482910",
        expires_in_seconds: 300,
        expires_at: "2026-11-15T19:00:00Z",
        deep_link_url: null,
        status: "PENDING",
      })
      .mockResolvedValueOnce({
        channel: "whatsapp",
        otp_code: null,
        expires_in_seconds: 300,
        expires_at: "2026-11-15T19:00:00Z",
        deep_link_url: null,
        delivery_mode: "outbound",
        status: "PENDING",
      });

    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    expect(await screen.findByText("4")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Enviar código por WhatsApp/i })).toBeNull();

    const phoneInput = screen.getByLabelText(/Número de WhatsApp/i);
    fireEvent.change(phoneInput, { target: { value: "+51951222333" } });
    fireEvent.click(screen.getByRole("button", { name: /Enviar código a mi número/i }));

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
        "whatsapp",
        "jwt-student-1",
        "+51951222333"
      );
    });
    expect(await screen.findByText(/Código enviado/i)).toBeTruthy();
  });

  it("switches to Telegram channel tab and generates a Telegram deep link OTP", async () => {
    mockGenerateMessagingOtp
      .mockResolvedValueOnce({
        channel: "whatsapp",
        otp_code: "482910",
        expires_in_seconds: 300,
        expires_at: "2026-11-15T19:00:00Z",
        deep_link_url: "https://wa.me/51954123456?text=482910",
        status: "PENDING",
      })
      .mockResolvedValueOnce({
        channel: "telegram",
        otp_code: "739104",
        expires_in_seconds: 280,
        expires_at: "2026-11-15T19:00:00Z",
        deep_link_url: "https://t.me/CampusUNSABot?start=739104",
        status: "PENDING",
      });

    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
        "whatsapp",
        "jwt-student-1"
      );
    });

    fireEvent.click(screen.getByRole("tab", { name: /Telegram/i }));

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
        "telegram",
        "jwt-student-1"
      );
    });

    const deepLink = await screen.findByRole("link", {
      name: /Abrir bot en Telegram/i,
    });
    expect(deepLink.getAttribute("href")).toBe(
      "https://t.me/CampusUNSABot?start=739104"
    );
    expect(screen.getByText(/El código expira en 4:40/i)).toBeTruthy();
  });

  it("renders linked channel state with masked identifier and allows unlinking", async () => {
    const onStatusChange = vi.fn();
    mockFetchMessagingOtpStatus.mockResolvedValue({
      whatsapp_connected: true,
      whatsapp_phone: "+51951222333",
      telegram_connected: false,
      telegram_chat_id: null,
      pending_whatsapp_ttl: 0,
      pending_telegram_ttl: 0,
    });
    mockUnlinkMessagingChannel.mockResolvedValue({
      channel: "whatsapp",
      linked: false,
      message: "whatsapp channel unlinked",
    });

    render(
      <WhatsAppSheet
        opened={true}
        onClose={vi.fn()}
        token="jwt-student-1"
        onStatusChange={onStatusChange}
      />
    );

    expect(await screen.findByText(/WhatsApp vinculado/i)).toBeTruthy();
    expect(screen.getByText(/\+\*\*.*333/i)).toBeTruthy();
    expect(screen.getByText(/un aviso 24 horas antes/i)).toBeTruthy();
    expect(screen.queryByText(/1 hora antes/i)).toBeNull();
    expect(mockGenerateMessagingOtp).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Desvincular canal/i }));

    await waitFor(() => {
      expect(mockUnlinkMessagingChannel).toHaveBeenCalledWith(
        "whatsapp",
        "jwt-student-1"
      );
    });
    expect(onStatusChange).toHaveBeenCalled();
  });

  it("validates manual numeric OTP verification attributes and submits binding", async () => {
    mockVerifyMessagingOtp.mockResolvedValue({
      channel: "whatsapp",
      identifier: "+51951222333",
      linked: true,
      message: "Messaging channel linked successfully.",
    });

    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    await screen.findByText(/El código expira en 5:00/i);

    const identifierInput = screen.getByLabelText(/Número de WhatsApp/i);
    const otpInput = screen.getByLabelText(/Código OTP de 6 dígitos/i);

    expect(otpInput.getAttribute("inputMode")).toBe("numeric");
    expect(otpInput.getAttribute("autoComplete")).toBe("one-time-code");
    expect(otpInput.getAttribute("maxLength")).toBe("6");

    fireEvent.change(identifierInput, { target: { value: "+51951222333" } });
    fireEvent.change(otpInput, { target: { value: "482910" } });
    fireEvent.click(
      screen.getByRole("button", { name: /Verificar y vincular/i })
    );

    await waitFor(() => {
      expect(mockVerifyMessagingOtp).toHaveBeenCalledWith(
        {
          channel: "whatsapp",
          code: "482910",
          identifier: "+51951222333",
        },
        "jwt-student-1"
      );
    });

    expect(await screen.findByText(/WhatsApp vinculado/i)).toBeTruthy();
  });

  it("displays accessible error alerts and non-blocking offline notice", async () => {
    mockGenerateMessagingOtp.mockRejectedValueOnce(
      new ApiRequestError("Too many OTP requests. Please wait before generating another code.", 429)
    );

    render(
      <WhatsAppSheet
        opened={true}
        onClose={vi.fn()}
        token="jwt-student-1"
        isOnline={false}
      />
    );

    expect(
      await screen.findByText(/Sin conexión · mostrando último estado/i)
    ).toBeTruthy();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Too many OTP requests/i);
  });

  it("enforces resend cooldown and regenerates OTP cleanly after countdown", async () => {
    vi.useFakeTimers();

    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockGenerateMessagingOtp).toHaveBeenCalledTimes(1);

    const resendBtn = screen.getByRole("button", {
      name: /Nuevo código en/i,
    }) as HTMLButtonElement;
    expect(resendBtn.disabled).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(30000);
    });

    const activeResendBtn = screen.getByRole("button", {
      name: /Generar nuevo código/i,
    }) as HTMLButtonElement;
    expect(activeResendBtn.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(activeResendBtn);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mockGenerateMessagingOtp).toHaveBeenCalledTimes(2);
  });

  it("supports Cancelar, Cerrar (X), Escape, swipe-down dismissal, and resets inputs across channel tabs", async () => {
    const onClose = vi.fn();
    mockGenerateMessagingOtp
      .mockResolvedValueOnce({
        channel: "whatsapp",
        otp_code: "482910",
        expires_in_seconds: 300,
        expires_at: "2026-12-06T20:00:00Z",
        deep_link_url: "https://wa.me/51954123456?text=482910",
        status: "PENDING",
      })
      .mockResolvedValueOnce({
        channel: "telegram",
        otp_code: "739104",
        expires_in_seconds: 300,
        expires_at: "2026-12-06T20:00:00Z",
        deep_link_url: "https://t.me/CampusUNSABot?start=739104",
        status: "PENDING",
      });

    render(
      <WhatsAppSheet opened={true} onClose={onClose} token="jwt-student-1" />
    );

    const identifierInput = (await screen.findByLabelText(/Número de WhatsApp/i)) as HTMLInputElement;
    fireEvent.change(identifierInput, { target: { value: "+51951222333" } });
    expect(identifierInput.value).toBe("+51951222333");

    fireEvent.click(screen.getByRole("tab", { name: /Telegram/i }));
    const telegramInput = (await screen.findByLabelText(/ID de chat de Telegram/i)) as HTMLInputElement;
    expect(telegramInput.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    fireEvent.keyDown(window, { key: "Escape" });

    const dialog = screen.getByRole("dialog", { name: /Asistente de Mensajería/i });
    const handle = dialog.querySelector('[data-sheet-handle="true"]') as HTMLElement;
    expect(handle).toBeTruthy();
    fireEvent.touchStart(handle, { touches: [{ clientX: 120, clientY: 80 }] });
    fireEvent.touchMove(handle, { touches: [{ clientX: 120, clientY: 220 }] });
    fireEvent.touchEnd(handle);

    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it("keeps the full OTP verification layout with inline skeleton while generating instead of collapsing to a short spinner modal", async () => {
    let resolveOtp: ((value: unknown) => void) | null = null;
    mockGenerateMessagingOtp.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOtp = resolve;
      })
    );

    render(
      <WhatsAppSheet opened={true} onClose={vi.fn()} token="jwt-student-1" />
    );

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
        "whatsapp",
        "jwt-student-1"
      );
    });

    expect(screen.getByText(/Confirmación manual/i)).toBeTruthy();
    expect(screen.getByLabelText(/Número de WhatsApp/i)).toBeTruthy();
    expect(screen.getByLabelText(/Código OTP de 6 dígitos/i)).toBeTruthy();
    expect(screen.getByRole("status", { name: /Generando código seguro/i })).toBeTruthy();

    await act(async () => {
      resolveOtp?.({
        channel: "whatsapp",
        otp_code: "219422",
        expires_in_seconds: 300,
        expires_at: "2026-12-06T20:00:00Z",
        deep_link_url: "https://wa.me/51954123456?text=219422",
        status: "PENDING",
      });
    });

    expect(await screen.findByText("9")).toBeTruthy();
    expect(screen.getByText(/El código expira en 5:00/i)).toBeTruthy();
  });

  it("syncs initialChannel on open without triggering a stale WhatsApp OTP request when opening Telegram", async () => {
    mockGenerateMessagingOtp.mockResolvedValueOnce({
      channel: "telegram",
      otp_code: "739104",
      expires_in_seconds: 300,
      expires_at: "2026-12-06T20:00:00Z",
      deep_link_url: "https://t.me/CampusUNSABot?start=739104",
      status: "PENDING",
    });

    const { rerender } = render(
      <WhatsAppSheet
        opened={false}
        initialChannel="whatsapp"
        onClose={vi.fn()}
        token="jwt-student-1"
      />
    );

    rerender(
      <WhatsAppSheet
        opened={true}
        initialChannel="telegram"
        onClose={vi.fn()}
        token="jwt-student-1"
      />
    );

    const telegramTab = screen.getByRole("tab", { name: /Telegram/i });
    expect(telegramTab.getAttribute("aria-selected")).toBe("true");

    await waitFor(() => {
      expect(mockGenerateMessagingOtp).toHaveBeenCalledTimes(1);
    });
    expect(mockGenerateMessagingOtp).toHaveBeenCalledWith(
      "telegram",
      "jwt-student-1"
    );
  });
});
