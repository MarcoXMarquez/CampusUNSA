import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api-client";
import { HugoChat } from "./HugoChat";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function send(question: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Pregunta para Hugo" }), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Enviar pregunta" }));
}

describe("HugoChat", () => {
  it("renders a clean centered empty state without suggestion chips and fills input via Usar esta pregunta", () => {
    render(<HugoChat token={null} isOnline onSignIn={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "¿En qué te ayudo?" })).toBeVisible();
    expect(screen.getByText("Reglamentos y trámites de la UNSA.")).toBeVisible();
    expect(screen.queryByText("Siempre con fuentes")).toBeNull();
    expect(screen.getByPlaceholderText("Pregúntale a Hugo")).toBeVisible();
    expect(screen.queryByRole("button", { name: "¿Cómo retiro un curso?" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Usar esta pregunta" }));
    expect(screen.getByRole("textbox", { name: "Pregunta para Hugo" })).toHaveValue(
      "¿Cómo retiro un curso?"
    );
  });

  it("answers a guide and a regulation in one conversation without a ticket action", async () => {
    render(<HugoChat token={null} isOnline onSignIn={vi.fn()} />);
    send("¿Cómo retiro un curso?");
    expect(await screen.findByText("Constancia de matrícula anterior.", { exact: false })).toBeVisible();
    send("¿Qué pasa si jalo un curso tres veces?");
    expect(await screen.findByRole("link", { name: /Art\. 14/ })).toBeVisible();
    expect(screen.getByRole("log")).toHaveTextContent("¿Cómo retiro un curso?");
    expect(screen.queryByRole("button", { name: /secretaría/i })).toBeNull();
  });

  it("queries the institutional index for other regulations and links the exact source", async () => {
    const query = vi.spyOn(api, "queryRegulations").mockResolvedValue({
      status: "answered", answer: "Verified excerpt", offer_ticket: false,
      citation: { title: "Official resolution", resolution: "0127-2020", article: "30", page: 9,
        source_url: "https://transparencia.unsa.edu.pe/example.pdf" },
    });
    render(<HugoChat token="institutional" isOnline onSignIn={vi.fn()} />);
    send("¿Cuáles son las reglas para graduarme?");
    expect(screen.getByRole("status", { name: "Buscando en las fuentes oficiales" })).toBeVisible();
    expect(await screen.findByText("Verified excerpt")).toBeVisible();
    expect(query).toHaveBeenCalledWith("institutional", "¿Cuáles son las reglas para graduarme?", expect.any(AbortSignal));
    expect(screen.getByRole("link", { name: /Art\. 30/ })).toHaveAttribute("href", "https://transparencia.unsa.edu.pe/example.pdf#page=9");
  });

  it("prefers the active index for a regulation and can fall back to its reviewed article", async () => {
    vi.spyOn(api, "queryRegulations")
      .mockResolvedValueOnce({
        status: "answered", answer: "Indexed answer for the active policy.", offer_ticket: false,
        citation: { title: "Active resolution", article: "15", page: 2, resolution: "0128-2020",
          source_url: "https://transparencia.unsa.edu.pe/active.pdf" },
      })
      .mockResolvedValueOnce({ status: "not_found", offer_ticket: true });
    render(<HugoChat token="institutional" isOnline onSignIn={vi.fn()} />);
    send("¿Qué pasa si jalo un curso tres veces?");
    expect(await screen.findByRole("link", { name: /Art\. 15/ })).toBeVisible();
    send("¿Cuántas veces puedo llevar el mismo curso?");
    expect(await screen.findByRole("link", { name: /Art\. 14/ })).toBeVisible();
  });

  it("continues answering reviewed procedures offline and retains the transcript", async () => {
    const query = vi.spyOn(api, "queryRegulations");
    render(<HugoChat token="institutional" isOnline={false} onSignIn={vi.fn()} />);
    expect(screen.getByText(/Sin conexión/)).toBeVisible();
    send("¿Cómo accedo a la biblioteca?");
    expect(await screen.findByRole("link", { name: /reglamento.*biblioteca/i })).toBeVisible();
    send("¿Cuáles son las reglas para graduarme?");
    expect(await screen.findByText(/fuentes disponibles sin conexión/i)).toBeVisible();
    expect(screen.getByRole("log")).toHaveTextContent("¿Cómo accedo a la biblioteca?");
    expect(query).not.toHaveBeenCalled();
  });

  it("offers sign-in on expiry and retries an unavailable lookup without repeating the question", async () => {
    const query = vi.spyOn(api, "queryRegulations")
      .mockRejectedValueOnce(new api.ApiRequestError("Expired", 401))
      .mockRejectedValueOnce(new api.ApiRequestError("Unavailable", 503))
      .mockResolvedValueOnce({ status: "not_found", offer_ticket: true });
    const onSignIn = vi.fn();
    render(<HugoChat token="institutional" isOnline onSignIn={onSignIn} />);
    send("¿Reglas para el grado de bachiller?");
    fireEvent.click(await screen.findByRole("button", { name: "Iniciar sesión" }));
    expect(onSignIn).toHaveBeenCalledOnce();
    send("¿Reglas oficiales para el título?");
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(/No encontré esto en los reglamentos/i)).toBeVisible();
    expect(within(screen.getByRole("log")).getAllByText("¿Reglas oficiales para el título?")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /secretaría/i })).toBeNull();
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("offers Consultar a secretaría when no evidence is found and passes the unanswered question", async () => {
    vi.spyOn(api, "queryRegulations").mockResolvedValue({ status: "not_found", offer_ticket: true });
    const onOpenSecretarial = vi.fn();
    render(
      <HugoChat
        token="institutional"
        isOnline
        onSignIn={vi.fn()}
        onOpenSecretarial={onOpenSecretarial}
      />
    );
    const question = "¿Puedo cambiar de grupo después de matricularme?";
    send(question);
    expect(await screen.findByText(/No encontré esto en los reglamentos/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Consultar a secretaría" }));
    expect(onOpenSecretarial).toHaveBeenCalledWith(question);
  });

  it("opens the + tools popover menu, closes on Escape or outside click, and invokes tool callbacks", () => {
    const onOpenGuide = vi.fn();
    const onOpenLostFound = vi.fn();
    const onOpenSecretarial = vi.fn();
    const onOpenSources = vi.fn();
    render(
      <div>
        <div data-testid="outside">Outside</div>
        <HugoChat
          token="institutional"
          isOnline
          onSignIn={vi.fn()}
          onOpenGuide={onOpenGuide}
          onOpenLostFound={onOpenLostFound}
          onOpenSecretarial={onOpenSecretarial}
          onOpenSources={onOpenSources}
        />
      </div>
    );

    const toggle = screen.getByRole("button", { name: "Abrir herramientas de Hugo" });
    expect(toggle).toHaveAttribute("aria-haspopup", "menu");
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Herramientas de Hugo" });
    expect(within(menu).getByRole("menuitem", { name: "Guía de trámites" })).toBeVisible();
    expect(within(menu).getByRole("menuitem", { name: "Objetos perdidos" })).toBeVisible();
    expect(within(menu).getByRole("menuitem", { name: "Consulta a secretaría" })).toBeVisible();
    expect(within(menu).getByRole("menuitem", { name: "Gestionar resoluciones" })).toBeVisible();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(toggle).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(toggle);
    expect(screen.getByRole("menu")).toBeVisible();
    fireEvent.pointerDown(screen.getByTestId("outside"));
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("menuitem", { name: "Consulta a secretaría" }));
    expect(onOpenSecretarial).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("marks the send button with data-keep-keyboard so tapping send does not dismiss before submit", () => {
    render(<HugoChat token="institutional" isOnline onSignIn={vi.fn()} />);
    const sendButton = screen.getByRole("button", { name: /Enviar/i });
    expect(sendButton.getAttribute("data-keep-keyboard")).toBe("true");
  });

  it("answers greetings locally without hitting /regulations/query and sends bounded history on follow-ups", async () => {
    const query = vi.spyOn(api, "queryRegulations").mockResolvedValue({
      status: "answered",
      answer: "Regla oficial de graduacion.",
      offer_ticket: false,
      citation: {
        title: "Reglamento de Grados",
        resolution: "0200-2021",
        article: "5",
        page: 2,
        source_url: "https://transparencia.unsa.edu.pe/grados.pdf",
      },
    });
    render(<HugoChat token="institutional" isOnline onSignIn={vi.fn()} />);

    send("Hola Hugo");
    expect(await screen.findByText(/reglamentos oficiales/i)).toBeVisible();
    expect(query).not.toHaveBeenCalled();

    send("¿Qué dice la resolución 0200-2021 sobre grados?");
    expect(await screen.findByText("Regla oficial de graduacion.")).toBeVisible();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][3]).toEqual([
      { role: "student", text: "Hola Hugo" },
      { role: "assistant", text: expect.stringContaining("reglamentos oficiales") },
    ]);
  });

  it("switches to compact layout without dead bottom safe-area padding when virtual keyboard is open", () => {
    const { container } = render(
      <HugoChat token="institutional" isOnline isKeyboardOpen onSignIn={vi.fn()} />
    );
    const composerWrapper = container.querySelector(".pb-2\\.5");
    expect(composerWrapper).not.toBeNull();
    expect(screen.getByRole("heading", { name: "¿En qué te ayudo?" })).toBeVisible();
  });
});
