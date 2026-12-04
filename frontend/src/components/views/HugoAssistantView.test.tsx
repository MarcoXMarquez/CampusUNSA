import "@testing-library/jest-dom/vitest";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api-client";
import { HugoAssistantView } from "./HugoAssistantView";

function renderWorkspace(props: Partial<React.ComponentProps<typeof HugoAssistantView>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const defaultProps: React.ComponentProps<typeof HugoAssistantView> = {
    token: "institutional",
    isOnline: true,
    staff: false,
    secretarialViewer: {
      token: "institutional",
      userId: "student-1",
      staff: false,
      isOnline: true,
    },
    onSignIn: vi.fn(),
    ...props,
  };
  return render(
    <QueryClientProvider client={client}>
      <HugoAssistantView {...defaultProps} />
    </QueryClientProvider>
  );
}

describe("HugoAssistantView", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("opens tools from the + menu and hides staff library for students", () => {
    renderWorkspace({ staff: false });
    expect(screen.getByRole("heading", { name: "Hugo" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "¿En qué te ayudo?" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Abrir herramientas de Hugo" }));
    expect(screen.getByRole("menuitem", { name: "Guía de trámites" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Objetos perdidos" })).toBeVisible();
    expect(screen.getByRole("menuitem", { name: "Consulta a secretaría" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Gestionar resoluciones" })).toBeNull();

    fireEvent.click(screen.getByRole("menuitem", { name: "Guía de trámites" }));
    expect(screen.getByRole("heading", { name: "Guía de trámites" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Hugo", hidden: true }).closest("section")).toHaveClass("hidden");
  });

  it("shows Gestionar resoluciones in the + menu only when staff and authenticated", () => {
    renderWorkspace({ staff: true, token: "staff-token" });
    fireEvent.click(screen.getByRole("button", { name: "Abrir herramientas de Hugo" }));
    expect(screen.getByRole("menuitem", { name: "Gestionar resoluciones" })).toBeVisible();
  });

  it("escalates an unanswered question from Hugo into Consulta a secretaría with prefilled text and < Hugo back", async () => {
    vi.spyOn(api, "queryRegulations").mockResolvedValue({ status: "not_found", offer_ticket: true });
    vi.spyOn(api, "fetchTicketRouting").mockResolvedValue({
      faculty: "Ingeniería de Producción y Servicios",
      alternatives: [],
    });
    vi.spyOn(api, "fetchTicketQueue").mockResolvedValue([]);
    vi.spyOn(api, "fetchTicketNotifications").mockResolvedValue([]);

    renderWorkspace();
    const question = "¿Puedo cambiar de grupo después de matricularme?";
    fireEvent.change(screen.getByRole("textbox", { name: "Pregunta para Hugo" }), {
      target: { value: question },
    });
    fireEvent.click(screen.getByRole("button", { name: "Enviar pregunta" }));

    fireEvent.click(await screen.findByRole("button", { name: "Consultar a secretaría" }));

    expect(screen.getByRole("heading", { name: "Consulta a secretaría" })).toBeVisible();
    expect(screen.getByLabelText("Tu consulta")).toHaveValue(question);

    fireEvent.click(screen.getByRole("button", { name: "Hugo" }));
    expect(screen.getByRole("heading", { name: "Hugo" })).toBeVisible();
  });

  it("prompts unauthenticated guests to sign in when opening Consulta a secretaría", () => {
    const onSignIn = vi.fn();
    renderWorkspace({ token: null, secretarialViewer: null, onSignIn });

    fireEvent.click(screen.getByRole("button", { name: "Abrir herramientas de Hugo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Consulta a secretaría" }));

    expect(screen.getByRole("heading", { name: "Consulta a secretaría" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Iniciar sesión" }));
    expect(onSignIn).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Hugo" }));
    expect(screen.getByRole("heading", { name: "Hugo" })).toBeVisible();
  });
});
