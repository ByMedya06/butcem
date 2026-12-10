import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const cronSecret = Deno.env.get("CRON_SECRET") ?? "";
  if (!cronSecret || req.headers.get("x-cron-secret") !== cronSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
  const privateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
  const subject = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@example.com";
  if (!serviceKey || !publicKey || !privateKey) {
    return new Response("Push secrets are missing", { status: 500 });
  }

  const db = createClient(url, serviceKey, { auth: { persistSession: false } });
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
  const settings = await db.from("notification_settings")
    .select("user_id,lead_days").eq("enabled", true);
  if (settings.error) return new Response(settings.error.message, { status: 500 });

  let sent = 0;
  const failures: string[] = [];
  for (const pref of settings.data ?? []) {
    const dueLimit = new Date(today + "T12:00:00+03:00");
    dueLimit.setDate(dueLimit.getDate() + Number(pref.lead_days || 0));
    const limit = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(dueLimit);

    const plans = await db.from("reminder_plans")
      .select("plan_id,title,due_date")
      .eq("user_id", pref.user_id).eq("enabled", true)
      .gte("due_date", today).lte("due_date", limit);
    if (plans.error) { failures.push(plans.error.message); continue; }

    const subs = await db.from("push_subscriptions")
      .select("id,endpoint,p256dh,auth").eq("user_id", pref.user_id);
    if (subs.error) { failures.push(subs.error.message); continue; }

    for (const plan of plans.data ?? []) {
      const already = await db.from("sent_reminders").select("plan_id")
        .eq("user_id", pref.user_id).eq("plan_id", plan.plan_id)
        .eq("due_date", plan.due_date).maybeSingle();
      if (already.error) { failures.push(already.error.message); continue; }
      if (already.data) continue;

      const dayDiff = Math.round((new Date(plan.due_date + "T12:00:00Z").getTime() -
        new Date(today + "T12:00:00Z").getTime()) / 86400000);
      const body = dayDiff === 0 ? "Bugün planlı bir ödemen var." :
        dayDiff === 1 ? "Yarın planlı bir ödemen var." :
        dayDiff + " gün sonra planlı bir ödemen var.";
      let delivered = false;
      for (const sub of subs.data ?? []) {
        try {
          await webpush.sendNotification({
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          }, JSON.stringify({
            title: "Bütçem · Ödeme hatırlatması",
            body,
            url: "./",
          }));
          delivered = true;
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await db.from("push_subscriptions").delete().eq("id", sub.id);
          } else {
            failures.push(String(err));
          }
        }
      }
      if (delivered) {
        const mark = await db.from("sent_reminders").insert({
          user_id: pref.user_id, plan_id: plan.plan_id, due_date: plan.due_date,
        });
        if (mark.error && !mark.error.message.includes("duplicate")) failures.push(mark.error.message);
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, sent, failures }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
