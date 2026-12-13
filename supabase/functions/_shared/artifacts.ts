import { renderGatePass } from "./pdf.ts";
import { adminClient } from "./auth.ts";
export async function ensurePdf(
  admin: ReturnType<typeof adminClient>,
  passId: number,
) {
  const { data: pass, error } = await admin
    .from("gate_pass_details")
    .select("*,items:gate_pass_items(*)")
    .eq("id", passId)
    .single();
  if (error || !pass) throw new Error("Gate pass not found.");
  const path = pass.pdf_storage_path;
  const { data: existing } = await admin.storage
    .from("gate-passes")
    .download(path);
  if (existing) {
    if (!pass.pdf_ready)
      await admin
        .from("gate_pass_details")
        .update({ pdf_ready: true })
        .eq("id", passId);
    return { pass, bytes: new Uint8Array(await existing.arrayBuffer()) };
  }
  const bytes = await renderGatePass(
    pass.snapshot,
    pass.items.sort((a: any, b: any) => a.serial_number - b.serial_number),
  );
  const { error: uploadError } = await admin.storage
    .from("gate-passes")
    .upload(path, bytes, { contentType: "application/pdf", upsert: false });
  if (uploadError) {
    const { data: concurrent } = await admin.storage
      .from("gate-passes")
      .download(path);
    if (!concurrent)
      throw new Error(
        "PDF storage is unavailable. The gate pass is saved and will be retried.",
      );
    return { pass, bytes: new Uint8Array(await concurrent.arrayBuffer()) };
  }
  const { error: updateError } = await admin
    .from("gate_pass_details")
    .update({ pdf_ready: true })
    .eq("id", passId);
  if (updateError) throw new Error("PDF saved; finalization will be retried.");
  return { pass, bytes };
}
