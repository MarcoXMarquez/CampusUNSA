import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CampusDirectory } from "./CampusDirectory";

vi.mock("./CampusMap", () => ({
  CampusMap: ({ selected }: { selected: { label: string } | null }) => (
    <div data-testid="map">{selected?.label ?? "all"}</div>
  ),
}));

vi.mock("@/components/nav/NavigationMap", () => ({
  NavigationMap: () => <div data-testid="nav-map" />,
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function search(value: string) {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
}

describe("CampusDirectory", () => {
  it("renders area filter chips with counts, omits Directorio oficial and Agronomia, and filters by campus", () => {
    render(<CampusDirectory isOnline onBack={vi.fn()} />);

    expect(screen.queryByText(/directorio oficial/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/agronomía/i)).not.toBeInTheDocument();

    const filterGroup = screen.getByRole("group", { name: "Filtrar por área" });
    expect(within(filterGroup).getByRole("button", { name: /Todas.*48/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(filterGroup).getByRole("button", { name: /Ingenierías.*28/i })).toBeEnabled();
    expect(within(filterGroup).getByRole("button", { name: /Biomédicas.*5/i })).toBeEnabled();
    expect(within(filterGroup).getByRole("button", { name: /Sociales.*15/i })).toBeEnabled();

    expect(screen.getAllByRole("listitem")).toHaveLength(48);

    fireEvent.click(within(filterGroup).getByRole("button", { name: /Biomédicas/i }));
    expect(within(filterGroup).getByRole("button", { name: /Biomédicas/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("map")).toHaveTextContent("Biomédicas");
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /ingeniería de sistemas/i })).not.toBeInTheDocument();
  });

  it("expands a school inline, copies address, and launches full-screen NavigationView on Como llegar", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const onNavChange = vi.fn();

    render(<CampusDirectory isOnline onBack={vi.fn()} onNavigationActiveChange={onNavChange} />);
    search("  ingenieria   SISTEMAS ");

    const schoolRow = screen.getByRole("button", { name: /ingeniería de sistemas/i });
    expect(schoolRow).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(schoolRow);
    expect(schoolRow).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("map")).toHaveTextContent("Ingeniería de Sistemas");

    fireEvent.click(screen.getByRole("button", { name: "Copiar dirección" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith("Av. Independencia con calle Paucarpata");
      expect(screen.getByRole("button", { name: "Copiado" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Cómo llegar" }));
    expect(screen.getByTestId("campus-navigation-view")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Navegar hasta el pabellón" })).toBeInTheDocument();
    expect(onNavChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByTestId("campus-navigation-view")).not.toBeInTheDocument();
    expect(onNavChange).toHaveBeenLastCalledWith(false);
  });

  it("keeps offline map and search functional while showing offline notice", () => {
    render(<CampusDirectory isOnline={false} onBack={vi.fn()} />);
    expect(screen.getByText(/sin conexión/i)).toBeInTheDocument();
    expect(screen.getByTestId("map")).toBeInTheDocument();

    search("zzzz");
    expect(screen.getByText("No hay escuelas que coincidan con tu búsqueda.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Borrar búsqueda" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(48);
  });

  it("leaves the directory through its back control", () => {
    const onBack = vi.fn();
    render(<CampusDirectory isOnline onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: "Volver a Horario" }));
    expect(onBack).toHaveBeenCalledOnce();
  });
});
