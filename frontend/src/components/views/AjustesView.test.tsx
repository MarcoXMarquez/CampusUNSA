import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AjustesView } from "./AjustesView";
import type { UserProfile } from "@/lib/api-client";

const baseUser: UserProfile = {
  id: "user-1",
  email: "mmarquezhe@unsa.edu.pe",
  role: "student",
  username: "marquez.mh",
  has_password: true,
  full_name: "Marco Marquez",
  avatar_url: null,
};

function renderTuView(
  overrides: Partial<React.ComponentProps<typeof AjustesView>> = {}
) {
  return render(
    <AjustesView
      user={baseUser}
      token="jwt-token"
      isOnline
      classroomConnected
      classroomSyncStatus="CONNECTED"
      moodleIcalConnected
      moodleIcalSyncStatus="CONNECTED"
      onLinkClassroom={vi.fn()}
      onSubscribeMoodleIcal={vi.fn().mockResolvedValue(undefined)}
      onClearTasks={vi.fn().mockResolvedValue(undefined)}
      onClearCourses={vi.fn().mockResolvedValue(undefined)}
      onLogout={vi.fn()}
      onOpenLogin={vi.fn()}
      onOpenSecretariat={vi.fn()}
      onUpdateProfile={vi.fn().mockResolvedValue(baseUser)}
      onChangePassword={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />
  );
}

describe("AjustesView (Tu personal profile hub)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the Tu profile header, grouped menu cards, and omits removed campus and diagnostics sections", () => {
    renderTuView();

    expect(screen.getByRole("heading", { name: "Tú", level: 1 })).toBeDefined();
    expect(screen.getByText("Marco Marquez")).toBeDefined();
    expect(screen.getByText("@marquez.mh")).toBeDefined();
    expect(screen.getByText("mmarquezhe@unsa.edu.pe")).toBeDefined();

    expect(screen.getByText("Conexiones")).toBeDefined();
    expect(screen.getByText("Preferencias")).toBeDefined();
    expect(screen.getByText("Plataformas académicas")).toBeDefined();
    expect(screen.getByText("Mensajería vinculada")).toBeDefined();
    expect(screen.getByRole("button", { name: "Secretaría" })).toBeDefined();
    expect(screen.getByText("Notificaciones y apariencia")).toBeDefined();
    expect(screen.getByRole("button", { name: /Cuenta y datos/i })).toBeDefined();

    expect(screen.queryByText("Campus Ingenierias")).toBeNull();
    expect(screen.queryByText("FastAPI Core")).toBeNull();
  });

  it("navigates across sub-screens and returns via < Tu", () => {
    renderTuView();

    fireEvent.click(screen.getByText("Plataformas académicas"));
    expect(screen.getByText("Google Classroom")).toBeDefined();
    expect(screen.getByText("DUTIC · Aula Virtual")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Tú" }));
    expect(screen.getByRole("heading", { name: "Tú", level: 1 })).toBeDefined();

    fireEvent.click(screen.getByText("Mensajería vinculada"));
    expect(screen.getByText("Conecta tus canales con Hugo")).toBeDefined();
    expect(screen.getByRole("button", { name: "Vincular con código OTP" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Tú" }));

    fireEvent.click(screen.getByText("Notificaciones y apariencia"));
    expect(screen.getByRole("slider", { name: "Intensidad de Liquid Glass" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Tú" }));

    fireEvent.click(screen.getByRole("button", { name: /Cuenta y datos/i }));
    expect(screen.getByText("Datos sincronizados")).toBeDefined();
    expect(screen.getByText("Cerrar sesión")).toBeDefined();
  });

  it("opens confirmation sheet before clearing synced tasks or signing out", async () => {
    const onClearTasks = vi.fn().mockResolvedValue(undefined);
    const onLogout = vi.fn();
    renderTuView({ onClearTasks, onLogout });

    fireEvent.click(screen.getByRole("button", { name: /Cuenta y datos/i }));
    fireEvent.click(screen.getByText("Borrar tareas sincronizadas"));
    expect(onClearTasks).not.toHaveBeenCalled();

    const clearDialog = screen.getByRole("dialog", { name: "Borrar tareas sincronizadas" });
    expect(clearDialog).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Borrar tareas" }));
    await waitFor(() => expect(onClearTasks).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(onLogout).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "¿Cerrar sesión?" })).toBeDefined();
    const confirmButtons = screen.getAllByRole("button", { name: "Cerrar sesión" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("invokes onOpenSecretariat when Secretaria row is clicked", () => {
    const onOpenSecretariat = vi.fn();
    renderTuView({ onOpenSecretariat });

    fireEvent.click(screen.getByRole("button", { name: "Secretaría" }));
    expect(onOpenSecretariat).toHaveBeenCalledTimes(1);
  });

  it("opens Editar perfil sheet and submits updated full_name and username", async () => {
    const onUpdateProfile = vi.fn().mockResolvedValue({
      ...baseUser,
      full_name: "Marco A. Marquez",
      username: "marco.unsa",
    });
    renderTuView({ onUpdateProfile });

    fireEvent.click(screen.getByRole("button", { name: "Editar foto y perfil" }));
    const dialog = screen.getByRole("dialog", { name: "Editar perfil" });
    expect(dialog).toBeDefined();

    const nameInput = screen.getByLabelText("Nombre visible");
    const usernameInput = screen.getByLabelText("Nombre de usuario");
    fireEvent.change(nameInput, { target: { value: "Marco A. Marquez" } });
    fireEvent.change(usernameInput, { target: { value: "@marco.unsa" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(onUpdateProfile).toHaveBeenCalledWith({
        full_name: "Marco A. Marquez",
        username: "marco.unsa",
        avatar_url: null,
      });
    });
  });

  it("opens Cambiar contrasena sheet from Cuenta y datos, validates mismatch, and submits password change", async () => {
    const onChangePassword = vi.fn().mockResolvedValue(undefined);
    renderTuView({ onChangePassword });

    fireEvent.click(screen.getByRole("button", { name: /Cuenta y datos/i }));
    fireEvent.click(screen.getByText("Cambiar contraseña"));

    expect(screen.getByRole("dialog", { name: "Cambiar contraseña" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("Contraseña actual"), {
      target: { value: "OldPass123!" },
    });
    fireEvent.change(screen.getByLabelText("Nueva contraseña"), {
      target: { value: "NewPass456!" },
    });
    fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña"), {
      target: { value: "Mismatch789!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(screen.getByRole("alert").textContent).toContain("no coinciden");
    expect(onChangePassword).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Confirmar nueva contraseña"), {
      target: { value: "NewPass456!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() => {
      expect(onChangePassword).toHaveBeenCalledWith({
        current_password: "OldPass123!",
        new_password: "NewPass456!",
      });
    });
  });

  it("shows Moodle last synced timestamp, sync error with Retry, and imports a local .ics file from Plataformas", async () => {
    const onRetryMoodleSync = vi.fn().mockResolvedValue(undefined);
    const onImportMoodleIcal = vi.fn().mockResolvedValue(3);
    renderTuView({
      moodleIcalConnected: true,
      moodleIcalSyncStatus: "CONNECTED",
      moodleLastSyncedAt: "2026-12-06T16:30:00Z",
      moodleSyncError: "DUTIC no respondió a tiempo.",
      onRetryMoodleSync,
      onImportMoodleIcal,
    });

    fireEvent.click(screen.getByText("Plataformas académicas"));

    expect(screen.getByText(/Última sinc\./i)).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain("DUTIC no respondió a tiempo.");

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(onRetryMoodleSync).toHaveBeenCalledTimes(1));

    const fileInput = screen.getByLabelText("Importar archivo .ics de DUTIC") as HTMLInputElement;
    const icsText = "BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR";
    const file = new File([icsText], "icalexport.ics", { type: "text/calendar" });
    Object.defineProperty(file, "text", {
      value: () => Promise.resolve(icsText),
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      expect(onImportMoodleIcal).toHaveBeenCalledWith(icsText);
    });
  });
});
