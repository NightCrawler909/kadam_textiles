import { authenticate, cors, json, failure } from "../_shared/auth.ts";
import { z } from "npm:zod@4";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { admin, client } = await authenticate(req, true);
    const body = await req.json();
    const values = z
      .object({
        employee_name: z.string().trim().min(1).max(150),
        role: z.enum(["admin", "employee"]),
        active: z.boolean(),
      })
      .parse(body);
    if (body.action === "create") {
      const email = z.email().parse(body.email);
      const password = z.string().min(12).max(128).parse(body.password);
      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (error)
        throw new Error(
          "Unable to create employee. The email may already be registered.",
        );
      const { error: profileError } = await client.rpc("set_employee_profile", {
        user_arg: data.user.id,
        name_arg: values.employee_name,
        role_arg: values.role,
        active_arg: values.active,
      });
      if (profileError) {
        await admin.auth.admin.deleteUser(data.user.id);
        throw new Error(profileError.message);
      }
      return json({ ok: true });
    }
    if (body.action === "update") {
      const id = z.uuid().parse(body.id);
      const { error } = await client.rpc("set_employee_profile", {
        user_arg: id,
        name_arg: values.employee_name,
        role_arg: values.role,
        active_arg: values.active,
      });
      if (error) throw new Error(error.message);
      // RLS checks active status on every operation, including already-issued JWTs.
      return json({ ok: true });
    }
    throw new Error("Unknown employee operation.");
  } catch (error) {
    return failure(error);
  }
});
