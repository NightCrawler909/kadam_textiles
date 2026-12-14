import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { renderGatePass, WEIGHT_LAYOUT } from "./pdf.ts";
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
  const items = pass.items.sort((a: any, b: any) => a.serial_number - b.serial_number);
  const hasWeight = items.some((item: { original_weight?: string | number | null }) => item.original_weight != null);
  // Leave the original issued file in storage. Older weighted passes can be
  // rendered from their immutable item snapshot when downloaded again.
  async function readSaved(file: Blob) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasWeight) return bytes;
    const pdf = await PDFDocument.load(bytes).catch(() => null);
    return pdf?.getSubject() === WEIGHT_LAYOUT
      ? bytes
      : await renderGatePass(pass.snapshot, items);
  }
  const { data: existing } = await admin.storage
    .from("gate-passes")
    .download(path);
  if (existing) {
    if (!pass.pdf_ready)
      await admin
        .from("gate_pass_details")
        .update({ pdf_ready: true })
        .eq("id", passId);
    return { pass, bytes: await readSaved(existing) };
  }
  const bytes = await renderGatePass(
    pass.snapshot,
    items,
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
    return { pass, bytes: await readSaved(concurrent) };
  }
  const { error: updateError } = await admin
    .from("gate_pass_details")
    .update({ pdf_ready: true })
    .eq("id", passId);
  if (updateError) throw new Error("PDF saved; finalization will be retried.");
  return { pass, bytes };
}
