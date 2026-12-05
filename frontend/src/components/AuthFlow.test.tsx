import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthFlow } from "./AuthFlow";
import { AUTH_MESSAGES, ONBOARDING_SLIDES } from "@/lib/messages/auth-messages";

describe("AuthFlow Component", () => {
  const mockOnSuccess = vi.fn();
  const mockOnCancel = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders Onboarding step 1 initially with CampusUNSA title, penguin hero, and SIGUIENTE button", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} onCancel={mockOnCancel} />);

    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[0].title, level: 1 })).toBeDefined();
    expect(screen.getByText(ONBOARDING_SLIDES[0].description)).toBeDefined();
    expect(screen.getByAltText("Pingüino de Campus UNSA")).toBeDefined();
    expect(screen.getByRole("button", { name: /siguiente/i })).toBeDefined();
    expect(screen.getByRole("button", { name: AUTH_MESSAGES.skipButton })).toBeDefined();
  });

  it("advances sequentially through all 4 onboarding steps and routes welcome CTAs to signup and signin", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} onCancel={mockOnCancel} />);

    // Step 1 -> Step 2
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[1].title, level: 1 })).toBeDefined();
    expect(screen.getByText(ONBOARDING_SLIDES[1].description)).toBeDefined();

    // Step 2 -> Step 3
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[2].title, level: 1 })).toBeDefined();
    expect(screen.getByText(ONBOARDING_SLIDES[2].description)).toBeDefined();

    // Step 3 -> Step 4 (Welcome screen without Saltar)
    fireEvent.click(screen.getByRole("button", { name: /siguiente/i }));
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[3].title, level: 1 })).toBeDefined();
    expect(screen.queryByRole("button", { name: AUTH_MESSAGES.skipButton })).toBeNull();
    expect(screen.getByRole("button", { name: AUTH_MESSAGES.welcomeCreateAccountButton })).toBeDefined();
    expect(screen.getByRole("button", { name: AUTH_MESSAGES.welcomeHaveAccountButton })).toBeDefined();

    // "Crear mi cuenta" opens Sign Up
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.welcomeCreateAccountButton }));
    expect(screen.getByText(AUTH_MESSAGES.signUpGreeting)).toBeDefined();
    expect(localStorage.getItem("campusunsa_onboarding_seen")).toBe("1");

    // Back -> Welcome -> "Ya tengo una cuenta" opens Sign In
    fireEvent.click(screen.getByText(AUTH_MESSAGES.backButton));
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.welcomeHaveAccountButton }));
    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
    expect(screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder)).toBeDefined();
    expect(screen.getByPlaceholderText(AUTH_MESSAGES.passwordPlaceholder)).toBeDefined();
    expect(screen.getByText(AUTH_MESSAGES.googleButton)).toBeDefined();
  });

  it("supports horizontal touch swipe gestures between onboarding slides", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} />);
    const main = screen.getByRole("main");

    fireEvent.touchStart(main, { touches: [{ clientX: 280, clientY: 300 }] });
    fireEvent.touchEnd(main, { changedTouches: [{ clientX: 120, clientY: 305 }] });
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[1].title, level: 1 })).toBeDefined();

    fireEvent.touchStart(main, { touches: [{ clientX: 120, clientY: 300 }] });
    fireEvent.touchEnd(main, { changedTouches: [{ clientX: 280, clientY: 304 }] });
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[0].title, level: 1 })).toBeDefined();
  });

  it("navigates directly between onboarding steps via pagination dots and supports skip button", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} onCancel={mockOnCancel} />);

    // Click Dot for Step 3 directly
    const dotStep3 = screen.getByLabelText("Paso 3");
    fireEvent.click(dotStep3);
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[2].title, level: 1 })).toBeDefined();

    // Click Saltar to go straight to login
    const skipBtn = screen.getByRole("button", { name: AUTH_MESSAGES.skipButton });
    fireEvent.click(skipBtn);
    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
  });

  it("navigates back to Onboarding step 4 when Atras is clicked on SignIn card", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} onCancel={mockOnCancel} initialStep="auth" />);

    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
    fireEvent.click(screen.getByText(AUTH_MESSAGES.backButton));
    expect(screen.getByRole("heading", { name: ONBOARDING_SLIDES[3].title, level: 1 })).toBeDefined();
  });

  it("toggles between Sign In and Sign Up modes cleanly in reference card", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
    expect(screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder)).toBeDefined();
    expect(screen.queryByRole("button", { name: AUTH_MESSAGES.cancelButton })).toBeNull();

    // Toggle to Sign Up (2-step Google verification flow)
    fireEvent.click(screen.getByText(AUTH_MESSAGES.switchToSignUpAction));
    expect(screen.getByText(AUTH_MESSAGES.signUpGreeting)).toBeDefined();
    expect(screen.getByText(AUTH_MESSAGES.signUpVerificationTitle)).toBeDefined();
    expect(screen.queryByPlaceholderText(AUTH_MESSAGES.passwordPlaceholder)).toBeNull();
    expect(screen.getByText(AUTH_MESSAGES.googleButton)).toBeDefined();

    // Toggle back to Sign In
    fireEvent.click(screen.getByText(AUTH_MESSAGES.switchToSignInAction));
    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
    expect(screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder)).toBeDefined();
  });

  it("omits Cancel button on onboarding slides when onCancel is omitted and persists onboarding seen", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} />);

    expect(screen.queryByRole("button", { name: AUTH_MESSAGES.cancelButton })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.skipButton }));

    expect(screen.getByText(AUTH_MESSAGES.signInGreeting)).toBeDefined();
    expect(localStorage.getItem("campusunsa_onboarding_seen")).toBe("1");
  });

  it("authenticates institutional user using bound username without @unsa.edu.pe suffix", async () => {
    const mockAuthResponse = {
      access_token: "jwt-username-login-token",
      token_type: "bearer",
      user: {
        id: "usr-mock-2",
        email: "mamanipro@unsa.edu.pe",
        username: "mamanipro",
        has_password: true,
        role: "student",
        full_name: "Mamani Pro",
      },
    };

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockAuthResponse,
    });
    global.fetch = fetchMock;

    render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

    fireEvent.change(screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder), {
      target: { value: "mamanipro" },
    });
    fireEvent.change(screen.getByPlaceholderText(AUTH_MESSAGES.passwordPlaceholder), {
      target: { value: "Seguridad2026!" },
    });
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.signInSubmit }));

    await waitFor(() => {
      expect(mockOnSuccess).toHaveBeenCalledWith("jwt-username-login-token", mockAuthResponse.user);
    });
    const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(sentBody.identifier).toBe("mamanipro");
    expect(localStorage.getItem("campusunsa_onboarding_seen")).toBe("1");
  });

  it("validates that email ends with @unsa.edu.pe", async () => {
    render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

    const emailInput = screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder);
    const passwordInput = screen.getByPlaceholderText(AUTH_MESSAGES.passwordPlaceholder);
    const submitBtn = screen.getByRole("button", { name: AUTH_MESSAGES.signInSubmit });

    fireEvent.change(emailInput, { target: { value: "estudiante@gmail.com" } });
    fireEvent.change(passwordInput, { target: { value: "secreta123" } });
    fireEvent.click(submitBtn);

    expect(await screen.findByText(AUTH_MESSAGES.invalidDomainError)).toBeDefined();
    expect(mockOnSuccess).not.toHaveBeenCalled();
  });

  it("authenticates institutional user and triggers onSuccess with token", async () => {
    const mockAuthResponse = {
      access_token: "jwt-mock-test-token-12345",
      token_type: "bearer",
      user: {
        id: "usr-mock-1",
        email: "mmarquezhe@unsa.edu.pe",
        role: "student",
        full_name: "Marco Marquez",
      },
    };

    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockAuthResponse,
    });

    render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

    const emailInput = screen.getByPlaceholderText(AUTH_MESSAGES.emailPlaceholder);
    const passwordInput = screen.getByPlaceholderText(AUTH_MESSAGES.passwordPlaceholder);
    const submitBtn = screen.getByRole("button", { name: AUTH_MESSAGES.signInSubmit });

    fireEvent.change(emailInput, { target: { value: "mmarquezhe@unsa.edu.pe" } });
    fireEvent.change(passwordInput, { target: { value: "Seguridad2026!" } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mockOnSuccess).toHaveBeenCalledWith("jwt-mock-test-token-12345", mockAuthResponse.user);
    });
    expect(localStorage.getItem("campusunsa_token")).toBe("jwt-mock-test-token-12345");
  });

  it("uses explicit OAuth code popup and recovers cleanly after cancelling and switching to sign-up", async () => {
    const previousClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";

    const requestCodeMock = vi.fn();
    const captured: { config: GoogleCodeClientConfig | null } = { config: null };

    const initCodeClientMock = vi.fn((config: GoogleCodeClientConfig) => {
      captured.config = config;
      return { requestCode: requestCodeMock };
    });
    const oneTapPromptMock = vi.fn();

    window.google = {
      accounts: {
        id: {
          initialize: vi.fn(),
          prompt: oneTapPromptMock,
          renderButton: vi.fn(),
        },
        oauth2: {
          initCodeClient: initCodeClientMock,
        },
      },
    };

    const mockAuthResponse = {
      access_token: "jwt-google-code-token",
      token_type: "bearer",
      user: {
        id: "usr-google-1",
        email: "estudiante@unsa.edu.pe",
        role: "student",
        full_name: "Estudiante UNSA",
      },
    };
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => mockAuthResponse,
    });
    global.fetch = fetchMock;

    try {
      render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

      // First click in Sign In mode
      fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.googleButton }));
      expect(initCodeClientMock).toHaveBeenCalledTimes(1);
      expect(requestCodeMock).toHaveBeenCalledTimes(1);
      expect(oneTapPromptMock).not.toHaveBeenCalled();
      expect(captured.config).toMatchObject({
        client_id: "test-google-client-id.apps.googleusercontent.com",
        scope: "openid email profile",
        ux_mode: "popup",
        hd: "unsa.edu.pe",
        select_account: true,
      });

      // Simulate user cancelling / closing the Google popup
      act(() => {
        captured.config?.error_callback?.({ type: "popup_closed" });
      });
      expect(screen.queryByRole("alert")).toBeNull();

      // Switch to Sign Up mode ("Registrate aqui") and click Continue with Google again
      fireEvent.click(screen.getByText(AUTH_MESSAGES.switchToSignUpAction));
      fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.googleButton }));

      expect(initCodeClientMock).toHaveBeenCalledTimes(2);
      expect(requestCodeMock).toHaveBeenCalledTimes(2);
      expect(oneTapPromptMock).not.toHaveBeenCalled();

      // Complete the second OAuth attempt
      await act(async () => {
        captured.config?.callback({ code: "fresh-oauth-code-789" });
      });

      await waitFor(() => {
        expect(mockOnSuccess).toHaveBeenCalledWith("jwt-google-code-token", mockAuthResponse.user);
      });
      const sentBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      expect(sentBody).toEqual({
        code: "fresh-oauth-code-789",
        redirect_uri: "postmessage",
      });
    } finally {
      if (previousClientId === undefined) {
        delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
      } else {
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = previousClientId;
      }
      delete window.google;
    }
  });

  it("displays an actionable alert when the browser blocks the Google sign-in popup", async () => {
    const previousClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";

    const captured: { onError?: (err: GoogleClientError) => void } = {};
    window.google = {
      accounts: {
        oauth2: {
          initCodeClient: vi.fn((config: GoogleCodeClientConfig) => {
            captured.onError = config.error_callback;
            return { requestCode: vi.fn() };
          }),
        },
      },
    };

    try {
      render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);
      fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.googleButton }));
      act(() => {
        captured.onError?.({ type: "popup_failed_to_open" });
      });

      expect(await screen.findByText(AUTH_MESSAGES.googlePopupBlockedError)).toBeDefined();
      expect(mockOnSuccess).not.toHaveBeenCalled();
    } finally {
      if (previousClientId === undefined) {
        delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
      } else {
        process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = previousClientId;
      }
      delete window.google;
    }
  });

  it("renders iOS remember-me switch in sign-in and numbered 2-step primary Google CTA in sign-up", () => {
    render(<AuthFlow onSuccess={mockOnSuccess} initialStep="auth" />);

    // Single CAMPUS UNSA brand heading (no redundant header badge)
    expect(screen.getAllByText(AUTH_MESSAGES.welcomeBadge)).toHaveLength(1);

    // Remember me iOS switch toggles aria-checked cleanly
    const rememberSwitch = screen.getByRole("switch", {
      name: AUTH_MESSAGES.rememberMeLabel,
    });
    expect(rememberSwitch.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(rememberSwitch);
    expect(rememberSwitch.getAttribute("aria-checked")).toBe("false");

    // Sign-in Google button uses secondary surface-card styling
    const signInGoogleBtn = screen.getByRole("button", {
      name: AUTH_MESSAGES.googleButton,
    });
    expect(signInGoogleBtn.className).toContain("bg-surface-card");

    // Switch to Sign Up: numbered steps 1 and 2 + primary crimson Google CTA
    fireEvent.click(screen.getByText(AUTH_MESSAGES.switchToSignUpAction));
    expect(screen.getByText("1")).toBeDefined();
    expect(screen.getByText("2")).toBeDefined();
    expect(screen.getByText(AUTH_MESSAGES.signUpVerificationStep1)).toBeDefined();
    expect(screen.getByText(AUTH_MESSAGES.signUpVerificationStep2)).toBeDefined();

    const signUpGoogleBtn = screen.getByRole("button", {
      name: AUTH_MESSAGES.googleButton,
    });
    expect(signUpGoogleBtn.className).toContain("bg-brand-cta");
    expect(signUpGoogleBtn.className).toContain("text-white");
  });
});
