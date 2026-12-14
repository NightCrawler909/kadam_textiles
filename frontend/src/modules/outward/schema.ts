import { z } from "zod";
export const quantity = z
  .string()
  .refine(
    (v) => v === "" || /^\d{1,9}(\.\d{1,3})?$/.test(v),
    "Use a positive number with up to 3 decimal places.",
  );
export const formSchema = z.object({
  date: z.string().min(1, "Select a date."),
  party_name: z.string().trim().min(1, "Enter the party name.").max(180),
  through: z.string().max(150),
  receiver_name: z.string().max(150),
  receiver_mobile: z
    .string()
    .regex(/^[0-9+() \-]*$/, "Enter a valid mobile number.")
    .max(30),
  vehicle_number: z.string().max(50),
  items: z
    .array(
      z.object({
        stock_product_id: z.string().optional(),
        description: z.string().trim().min(1, "Enter a description.").max(1000),
        nos: quantity,
        meter: quantity,
        weight: quantity,
        remarks: z.string().max(1000),
      }),
    )
    .min(1)
    .max(200),
});
export type FormValues = z.infer<typeof formSchema>;
export const blankItem = () => ({
  stock_product_id: "",
  description: "",
  nos: "",
  meter: "",
  weight: "",
  remarks: "",
});
export function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

