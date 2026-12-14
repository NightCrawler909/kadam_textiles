import { ensureReceipt } from "../_shared/receipt.ts";
import {
  adminClient,
  authenticate,
  cors,
  json,
  failure,
} from "../_shared/auth.ts";
import { ensurePdf } from "../_shared/artifacts.ts";
import { emailHtml, base64 } from "../_shared/email.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const admin = adminClient();
    const workerSecret = req.headers.get("x-worker-secret");
    if (workerSecret) {
      const { data, error } = await admin.rpc("authorize_worker", {
        candidate: workerSecret,
      });
      if (error || data !== true) throw new Error("Unauthorized");
    } else await authenticate(req, true);
    const key = Deno.env.get("BREVO_API_KEY"),
      sender = Deno.env.get("BREVO_SENDER_EMAIL"),
      senderName = Deno.env.get("BREVO_SENDER_NAME");
    if (
      !key ||
      !sender ||
      !senderName ||
      !Deno.env.get("ADMIN_NOTIFICATION_EMAIL")
    )
      return json(
        { error: "Email configuration is incomplete. Jobs remain queued." },
        503,
      );
    const { data: jobs, error } = await admin.rpc("claim_email_jobs", {
      batch_size: 5,
    });
    if (error) throw new Error("Email queue is unavailable.");
    let sent = 0,
      failed = 0;
    for (const job of jobs || []) {
      let began = false;
      try {
        let attachments: { name: string; content: string }[] | undefined;
        if (job.event_key.startsWith("inward:")) {
          const id = job.payload.inward.id;
          attachments = [
            {
              name: "Inward_" + id + ".pdf",
              content: base64(await ensureReceipt(admin, id)),
            },
          ];
        } else if (job.pdf_storage_path) {
          const { pass, bytes } = await ensurePdf(admin, job.gate_pass_id);
          attachments = [
            {
              name: `GatePass_${pass.snapshot.gp_number}_${pass.snapshot.date}.pdf`,
              content: base64(bytes),
            },
          ];
        }
        const { data: locked, error: lockError } = await admin.rpc(
          "begin_email_send",
          { job_id: job.id, lease: job.lease_token },
        );
        if (lockError || !locked) continue;
        began = true;
        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": key,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({
            sender: { email: sender, name: senderName },
            to: [job.recipient, ...(job.additional_recipients ?? [])].map((email: string) => ({ email })),
            subject: job.subject,
            htmlContent: emailHtml(job.subject, job.payload, job.event_key),
            attachment: attachments,
            headers: { IdempotencyKey: job.id, "X-Kadam-Event": job.event_key },
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result.messageId) {
          const { error: finishError } = await admin.rpc("finish_email_job", {
            job_id: job.id,
            lease: job.lease_token,
            success: true,
            message_id: String(result.messageId),
          });
          if (finishError)
            throw new Error(
              "Delivery acknowledged but queue finalization failed",
            );
          sent++;
        } else {
          // Never expose provider response bodies, credentials or recipient metadata in logs.
          const uncertain =
            response.status >= 500 ||
            response.ok ||
            result.code === "duplicate_parameter";
          await admin.rpc("finish_email_job", {
            job_id: job.id,
            lease: job.lease_token,
            success: false,
            error_code: uncertain
              ? "Provider delivery result is uncertain. Reconcile before retry."
              : `Brevo rejected request (HTTP ${response.status}).`,
            uncertain,
            retryable: response.status === 429,
          });
          failed++;
        }
      } catch {
        await admin.rpc("finish_email_job", {
          job_id: job.id,
          lease: job.lease_token,
          success: false,
          error_code: began
            ? "Delivery outcome unknown. Check Brevo before retrying."
            : "PDF or queue preparation failed. Safe retry scheduled.",
          uncertain: began,
          retryable: !began,
        });
        failed++;
      }
    }
    return json({ processed: jobs?.length || 0, sent, failed });
  } catch (error) {
    return failure(error);
  }
});
