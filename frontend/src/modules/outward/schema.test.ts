import { describe, it, expect } from "vitest";
import { formSchema, quantity, blankItem } from "./schema";
describe("Register validation", () => {
  it("preserves decimal strings and allows unused numeric fields", () => {
    for (const value of ["", "0", "1.125", "999999999.999"])
      expect(quantity.parse(value)).toBe(value);
  });
  it("rejects negative, exponent, excess precision and malformed quantities", () => {
    for (const value of ["-1", "1e4", "0.0001", "NaN", "1,000", "1000000000"])
      expect(quantity.safeParse(value).success).toBe(false);
  });
  it("requires a party, date and item description", () => {
    const data = {
      date: "2026-12-13",
      party_name: "Fictional Mills",
      through: "",
      receiver_name: "",
      receiver_mobile: "",
      vehicle_number: "",
      items: [
        { ...blankItem(), description: "Yarn", nos: "2.5", weight: "45.360" },
      ],
    };
    expect(formSchema.parse(data).items[0].weight).toBe("45.360");
    expect(formSchema.safeParse({ ...data, party_name: "" }).success).toBe(
      false,
    );
    expect(
      formSchema.safeParse({ ...data, items: [blankItem()] }).success,
    ).toBe(false);
  });
});
