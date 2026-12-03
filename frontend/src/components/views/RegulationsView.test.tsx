import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api-client";
import { regulationsMessages as m } from "@/lib/messages/regulations-messages";
import { RegulationsView } from "./RegulationsView";

const common = { isOnline: true, token: "test-token", onBack: vi.fn(), onSignIn: vi.fn() };
afterEach(() => { vi.restoreAllMocks(); });

describe("Regulations source management", () => {
  it("keeps PDF publication controls and the empty collection accessible", async () => {
    vi.spyOn(api, "listRegulations").mockResolvedValue([]);
    render(<RegulationsView {...common} />);
    expect(screen.getByRole("heading", { name: m.library })).toHaveFocus();
    expect(screen.getByLabelText(m.pdf)).toHaveAttribute("accept", "application/pdf,.pdf");
    expect(await screen.findByText(m.listEmpty)).toBeInTheDocument();
  });

  it("offers to reconnect an expired institutional session", async () => {
    vi.spyOn(api, "listRegulations").mockRejectedValue(new api.ApiRequestError("Expired", 401));
    const onSignIn = vi.fn();
    render(<RegulationsView {...common} onSignIn={onSignIn} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(m.expired);
    fireEvent.click(screen.getByRole("button", { name: m.signIn }));
    expect(onSignIn).toHaveBeenCalledOnce();
  });
});
