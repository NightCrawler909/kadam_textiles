import { createClient } from "npm:@supabase/supabase-js@2";
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-worker-secret",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};
export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}
export const adminClient = () =>
  createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
export async function authenticate(req: Request, adminOnly = false) {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) throw new Error("Unauthorized");
  const admin = adminClient();
  const {
    data: { user },
    error,
  } = await admin.auth.getUser(authorization.slice(7));
  if (error || !user) throw new Error("Unauthorized");
  const { data: profile } = await admin
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  if (!profile?.active || (adminOnly && profile.role !== "admin"))
    throw new Error("Forbidden");
  const client = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    },
  );
  return { admin, client, user, profile };
}
export function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  return json(
    {
      error:
        message === "Unauthorized"
          ? "Please sign in."
          : message === "Forbidden"
            ? "Administrator permission required."
            : message,
    },
    message === "Unauthorized" ? 401 : message === "Forbidden" ? 403 : 400,
  );
}
