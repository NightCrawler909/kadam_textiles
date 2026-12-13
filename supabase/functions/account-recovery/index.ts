import { adminClient, cors, json } from "../_shared/auth.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  try {
    const { email } = await req.json();
    if (typeof email !== "string" || email.length > 254 || !email.includes("@"))
      return json({ error: "Enter a valid email." }, 400);
    const admin = adminClient();
    const { data: recipient, error } = await admin.rpc("claim_recovery", {
      address: email.trim(),
    });
    if (error) throw error;
    if (!recipient) return json({ ok: true });
    const { data, error: linkError } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: recipient,
    });
    if (linkError || !data.properties.hashed_token)
      throw new Error("Recovery unavailable");
    const url =
      "https://kadam-textiles.onrender.com/#recovery_hash=" +
      encodeURIComponent(data.properties.hashed_token);
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": Deno.env.get("BREVO_API_KEY")!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: {
          email: Deno.env.get("BREVO_SENDER_EMAIL"),
          name: Deno.env.get("BREVO_SENDER_NAME"),
        },
        to: [{ email: recipient }],
        subject: "Reset your Kadam workspace password",
        textContent:
          "Use this one-time link to choose a new password for your Kadam workspace. If you did not request this, ignore this message.\n\n" +
          url,
        headers: { "X-Mailin-Track-Click": "0" },
      }),
    });
    if (!response.ok) throw new Error("Mail unavailable");
    return json({ ok: true });
  } catch {
    return json(
      {
        error: "Recovery email unavailable. Please try again in five minutes.",
      },
      503,
    );
  }
});
