import { it, expect, vi } from "vitest";
import { api, rpc } from "./supabaseApi";
import { demoEmail, demoPassword, inDemo } from "./demo";
vi.mock("../utils/supabase", () => ({ supabase: {} }));
it("runs a private demo with partial receipts and clears it at logout", async () => {
  const login = () =>
    api("/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: demoEmail, password: demoPassword }),
    });
  await login();
  expect((await api("/dashboard")).pending).toBe(1);
  const p = await rpc("settlement_document", { pass_id: 1 });
  const receive = (n: string) =>
    rpc("record_inward", {
      pass_id: 1,
      payload: {
        inward_date: p.snapshot.date,
        items: [{ gate_pass_item_id: 1, received_nos: n }],
      },
    });
  expect((await receive("4")).balances[0].remaining_nos).toBe("6");
  await expect(receive("7")).rejects.toThrow();
  await api("/auth/logout", { method: "POST" });
  expect(inDemo()).toBe(false);
  await login();
  expect(
    (await rpc("settlement_document", { pass_id: 1 })).history,
  ).toHaveLength(0);
  await api("/auth/logout", { method: "POST" });
});
