import { ensureReceipt } from "../_shared/receipt.ts";
import { authenticate, cors, json, failure } from "../_shared/auth.ts";
import { renderGatePass } from "../_shared/pdf.ts";
import { ensurePdf } from "../_shared/artifacts.ts";
import { z } from "npm:zod@4";
const quantity = z.union([z.string().regex(/^\d{1,9}(\.\d{1,3})?$/), z.null()]);
const review = z.object({
  source_updated_at: z.string(),
  items: z
    .array(
      z.object({
        outward_item_id: z.number().int().positive(),
        description: z.string().trim().min(1).max(1000),
        quantity,
        return_type: z.enum(["Return", "Non-Return"]),
        remark: z.string().max(1000),
      }),
    )
    .min(1)
    .max(200),
});
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { admin, client } = await authenticate(req);
    const body = await req.json();
    if (body.action === "receipt") {
      const bytes = await ensureReceipt(admin, body.receipt_id);
      return new Response(new Uint8Array(bytes).buffer, {
        headers: {
          ...cors,
          "Content-Type": "application/pdf",
          "Cache-Control": "no-store",
          "Content-Disposition":
            "attachment; filename=Inward_" + body.receipt_id + ".pdf",
        },
      });
    }
    if (body.action === "download") {
      const { pass, bytes } = await ensurePdf(admin, Number(body.pass_id));
      return new Response(new Uint8Array(bytes).buffer, {
        headers: {
          ...cors,
          "Content-Type": "application/pdf",
          "Cache-Control": "no-store",
          "Content-Disposition": `attachment; filename="GatePass_${pass.snapshot.gp_number}_${pass.snapshot.date}.pdf"`,
        },
      });
    }
    const payload = review.parse(body.payload);
    if (body.action === "preview") {
      const { data: entry, error } = await client.rpc("entry_document", {
        entry: Number(body.entry_id),
      });
      if (error) throw new Error(error.message);
      if (
        new Date(entry.updated_at).getTime() !==
        new Date(payload.source_updated_at).getTime()
      )
        throw new Error("Outward changed. Reload the preview.");
      if (
        payload.items.length !== entry.items.length ||
        new Set(payload.items.map((i) => i.outward_item_id)).size !==
          entry.items.length ||
        payload.items.some(
          (i) => !entry.items.some((o: any) => o.id === i.outward_item_id),
        )
      )
        throw new Error("Review every original item exactly once.");
      const { data: company } = await admin
        .from("company_settings")
        .select("*")
        .eq("id", 1)
        .single();
      const { data: settings } = await admin
        .from("application_settings")
        .select("prototype")
        .eq("id", 1)
        .single();
      if (!company || !settings)
        throw new Error("Company settings are unavailable.");
      if (!company.confirmed && !settings.prototype)
        throw new Error("Confirm issuer details in Settings.");
      const { data: originalItems, error: itemError } = await admin
        .from("outward_items")
        .select("id,weight")
        .eq("entry_id", Number(body.entry_id))
        .eq("active", true);
      if (itemError || !originalItems || originalItems.length !== payload.items.length)
        throw new Error("Unable to verify original item weights.");
      const weights = new Map(
        originalItems.map((item) => [Number(item.id), item.weight]),
      );
      const renderItems = payload.items.map((item) => {
        if (!weights.has(item.outward_item_id))
          throw new Error("Gate pass item no longer matches the outward entry.");
        return {
          ...item,
          original_weight: weights.get(item.outward_item_id),
        };
      });
      const bytes = await renderGatePass(
        { ...entry, company, demo: settings.prototype },
        renderItems,
      );
      return new Response(new Uint8Array(bytes).buffer, {
        headers: {
          ...cors,
          "Content-Type": "application/pdf",
          "Cache-Control": "no-store",
        },
      });
    }
    if (body.action !== "generate")
      throw new Error("Unknown gate-pass operation.");
    const requestKey = z.uuid().parse(body.request_id);
    const { data: pass, error } = await client.rpc("prepare_gate_pass", {
      entry_arg: Number(body.entry_id),
      payload,
      request_key: requestKey,
    });
    if (error) throw new Error(error.message);
    // Durable queue can repair generation/storage if this request is interrupted.
    try {
      await ensurePdf(admin, pass.id);
    } catch {
      return json({ ...pass, pdf_pending: true });
    }
    return json(pass);
  } catch (error) {
    return failure(error);
  }
});

