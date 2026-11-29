import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SetupCredentialsStep } from "./SetupCredentialsStep";
import { AUTH_MESSAGES } from "@/lib/messages/auth-messages";

describe("SetupCredentialsStep", () => {
  const onCompleted = vi.fn();
  const onLogout = vi.fn();
  const baseUser = {
    id: "usr-1",
    email: "mamanipro@unsa.edu.pe",
    role: "student",
    username: null,
    has_password: false,
    full_name: "Mamani Pro",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("validates username format, password length, and password confirmation", async () => {
    render(
      <SetupCredentialsStep
        token="jwt-token"
        user={baseUser}
        onCompleted={onCompleted}
        onLogout={onLogout}
      />
    );

    // Invalid username
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.usernameLabel), {
      target: { value: "a" },
    });
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.setupCredentialsSubmit }));
    expect(await screen.findByText(AUTH_MESSAGES.invalidUsernameError)).toBeDefined();

    // Weak password
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.usernameLabel), {
      target: { value: "mamanipro" },
    });
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.passwordLabel), {
      target: { value: "short" },
    });
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.confirmPasswordLabel), {
      target: { value: "short" },
    });
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.setupCredentialsSubmit }));
    expect(await screen.findByText(AUTH_MESSAGES.weakPasswordError)).toBeDefined();

    // Mismatching password confirmation
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.passwordLabel), {
      target: { value: "ValidPassword123" },
    });
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.confirmPasswordLabel), {
      target: { value: "DifferentPass123" },
    });
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.setupCredentialsSubmit }));
    expect(await screen.findByText(AUTH_MESSAGES.passwordMismatchError)).toBeDefined();
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it("submits credentials to POST /auth/credentials and invokes onCompleted", async () => {
    const updatedUser = { ...baseUser, username: "mamani.pro", has_password: true };
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify(updatedUser), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <SetupCredentialsStep
        token="jwt-token"
        user={baseUser}
        onCompleted={onCompleted}
        onLogout={onLogout}
      />
    );

    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.usernameLabel), {
      target: { value: "Mamani.Pro" },
    });
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.passwordLabel), {
      target: { value: "ValidPassword123" },
    });
    fireEvent.change(screen.getByLabelText(AUTH_MESSAGES.confirmPasswordLabel), {
      target: { value: "ValidPassword123" },
    });
    fireEvent.click(screen.getByRole("button", { name: AUTH_MESSAGES.setupCredentialsSubmit }));

    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledWith(updatedUser);
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain("/auth/credentials");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      username: "mamani.pro",
      password: "ValidPassword123",
    });
  });
});
