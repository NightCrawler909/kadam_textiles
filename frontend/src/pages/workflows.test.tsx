import { afterEach, describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import Auth from "./Auth";
import OutwardForm from "../modules/outward/OutwardForm";
import GatePassReview from "./GatePassReview";
import { api } from "../services/api";
vi.mock("../services/api", () => ({
  api: vi.fn(),
  rpc: vi.fn(async()=>[]),
  setCsrf: vi.fn(),
  download: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
describe("Employee workflows", () => {
  it("signs in a provisioned employee using email", async () => {
    vi.mocked(api).mockResolvedValue({ username: "employee", csrf: "test" });
    const onLogin = vi.fn();
    render(<Auth setup={false} tokenRequired={false} onLogin={onLogin} />);
    await userEvent.type(
      screen.getByLabelText("Email"),
      "employee@example.com",
    );
    await userEvent.type(
      screen.getByLabelText("Password"),
      "long-test-password",
    );
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(onLogin).toHaveBeenCalledWith("employee"));
    expect(api).toHaveBeenCalledWith("/auth/login", expect.anything());
  });
  it("toggles password visibility on the auth form", async () => {
    render(<Auth setup={false} tokenRequired={false} onLogin={vi.fn()} />);
    const input = screen.getByLabelText("Password") as HTMLInputElement;
    expect(input.type).toBe("password");
    await userEvent.click(
      screen.getByRole("button", { name: "Show password" }),
    );
    expect(input.type).toBe("text");
    await userEvent.click(
      screen.getByRole("button", { name: "Hide password" }),
    );
    expect(input.type).toBe("password");
  });
  it("saves a Weft record with multiple rows and skips untouched register lines", async () => {
    vi.mocked(api).mockResolvedValue({ id: 12 });
    const router = createMemoryRouter(
      [
        { path: "/weft/new", element: <OutwardForm kind="weft" /> },
        { path: "/records/:id", element: <p>Saved record</p> },
      ],
      { initialEntries: ["/weft/new"] },
    );
    render(<RouterProvider router={router} />);
    await userEvent.type(
      screen.getByLabelText("Party Name *"),
      "Fictional Weavers",
    );
    await userEvent.type(
      screen.getByLabelText("description row 1"),
      "Cotton yarn",
    );
    await userEvent.type(screen.getByLabelText("nos row 1"), "2.500");
    await userEvent.click(screen.getByRole("button", {name:"Add item row"}));
    await userEvent.type(
      screen.getByLabelText("description row 2"),
      "Packing cones",
    );
    await userEvent.click(screen.getByRole("button", { name: /^Save Entry$/ }));
    await screen.findByText("Saved record");
    const options = vi.mocked(api).mock.calls[0][1]!;
    const payload = JSON.parse(options.body as string);
    expect(payload.outward_type).toBe("weft");
    expect(payload.items).toHaveLength(2);
    expect(payload.items[0].nos).toBe("2.500");
  });
  it("keeps entries on screen when saving fails", async () => {
    vi.mocked(api).mockRejectedValue(new Error("Connection interrupted"));
    const router = createMemoryRouter([
      { path: "/", element: <OutwardForm kind="material" /> },
    ]);
    render(<RouterProvider router={router} />);
    await userEvent.type(
      screen.getByLabelText("Party Name *"),
      "Fictional Mill",
    );
    await userEvent.type(
      screen.getByLabelText("description row 1"),
      "Loom part",
    );
    await userEvent.click(screen.getByRole("button", { name: /^Save Entry$/ }));
    await screen.findByText("Connection interrupted");
    expect(
      (screen.getByLabelText("Party Name *") as HTMLInputElement).value,
    ).toBe("Fictional Mill");
  });
  it("maps quantities into review and accepts Return before PDF preview", async () => {
    vi.mocked(api)
      .mockResolvedValueOnce({
        id: 1,
        gp_number: "117",
        date: "2026-12-13",
        party_name: "Fictional Mill",
        updated_at: "version",
        gate_pass_id: null,
        items: [{ description: "Beam", nos: "2.5", remarks: "Service" }],
      })
      .mockResolvedValueOnce(new Blob(["pdf"], { type: "application/pdf" }));
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
    const router = createMemoryRouter(
      [{ path: "/records/:id/gate-pass", element: <GatePassReview /> }],
      { initialEntries: ["/records/1/gate-pass"] },
    );
    render(<RouterProvider router={router} />);
    await screen.findByLabelText("Quantity 1");
    expect(
      (screen.getByLabelText("Quantity 1") as HTMLInputElement).value,
    ).toBe("2.5");
    await userEvent.selectOptions(
      screen.getByLabelText("Return type 1"),
      "Return",
    );
    await userEvent.click(screen.getByRole("button", { name: "Preview PDF" }));
    await screen.findByTitle("Gate pass PDF preview");
    const payload = JSON.parse(vi.mocked(api).mock.calls[1][1]!.body as string);
    expect(payload.items[0].return_type).toBe("Return");
  });
});

