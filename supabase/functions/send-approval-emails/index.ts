import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { renderBodyFromLines, renderMicroFinanceEmailTemplate } from "../_shared/emailTemplate.ts";
import { getFromEmail } from "../_shared/emailConfig.ts";

type QueueRow = {
  id: string;
  recipient_email: string;
  subject: string;
  body: string;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    const EMAIL_FROM = getFromEmail();
    const DISPATCH_AUTH_TOKEN = Deno.env.get("DISPATCH_AUTH_TOKEN");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return new Response(JSON.stringify({ error: "Missing Supabase env vars" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (!RESEND_API_KEY) {
      return new Response(JSON.stringify({ error: "Missing email provider env vars" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (DISPATCH_AUTH_TOKEN) {
      const authHeader = req.headers.get("authorization");
      const provided = authHeader?.replace(/^Bearer\s+/i, "").trim();
      if (!provided || provided !== DISPATCH_AUTH_TOKEN) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }
    }

    const payload = await req.json().catch(() => ({}));
    const limit = Number.isFinite(payload?.limit) ? Math.max(1, Math.min(100, Number(payload.limit))) : 50;

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false }
    });

    const { data: pending, error: pendingError } = await supabase
      .from("email_notification_queue")
      .select("id, recipient_email, subject, body")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(limit);

    if (pendingError) {
      return new Response(JSON.stringify({ error: pendingError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    const rows = (pending ?? []) as QueueRow[];

    let sent = 0;
    let failed = 0;

    for (const row of rows) {
      try {
        const resendResponse = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: EMAIL_FROM,
            to: [row.recipient_email],
            subject: row.subject,
            text: row.body,
            html: renderMicroFinanceEmailTemplate({
              subject: row.subject,
              title: row.subject,
              bodyHtml: renderBodyFromLines([row.body]),
            }),
          })
        });

        const resendJson = await resendResponse.json().catch(() => ({}));

        if (!resendResponse.ok) {
          const errorMessage = typeof resendJson?.message === "string" ? resendJson.message : "Email send failed";

          await supabase
            .from("email_notification_queue")
            .update({
              status: "failed",
              last_error: errorMessage,
              updated_at: new Date().toISOString()
            })
            .eq("id", row.id);

          failed += 1;
          continue;
        }

        await supabase
          .from("email_notification_queue")
          .update({
            status: "sent",
            provider_message_id: resendJson?.id ?? null,
            sent_at: new Date().toISOString(),
            last_error: null,
            updated_at: new Date().toISOString()
          })
          .eq("id", row.id);

        sent += 1;
      } catch (e) {
        await supabase
          .from("email_notification_queue")
          .update({
            status: "failed",
            last_error: e instanceof Error ? e.message : "Unexpected email send error",
            updated_at: new Date().toISOString()
          })
          .eq("id", row.id);

        failed += 1;
      }
    }

    return new Response(JSON.stringify({ processed: rows.length, sent, failed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unexpected error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
});
