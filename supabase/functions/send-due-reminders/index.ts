import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

function nextOccurrenceDate(plan: { due_date: string; start_date?: string; frequency: string; every_n: number; month_end?: boolean }) {
  const [year, month, dueDay] = plan.due_date.split("-").map(Number);
  // Gün, ilk tarihten alınır; kısa aylar sonraki ayları kaydırmaz.
  const day = plan.start_date ? Number(plan.start_date.split("-")[2]) : dueDay;
  const step = Math.max(1, Number(plan.every_n || 1));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (plan.frequency === "daily") date.setUTCDate(date.getUTCDate() + step);
  else if (plan.frequency === "weekly") date.setUTCDate(date.getUTCDate() + 7 * step);
  else if (plan.frequency === "monthly") {
    const targetMonth = month - 1 + step;
    const targetYear = year + Math.floor(targetMonth / 12);
    const monthIndex = ((targetMonth % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(targetYear, monthIndex + 1, 0)).getUTCDate();
    date.setUTCFullYear(targetYear, monthIndex, plan.month_end ? lastDay : Math.min(day, lastDay));
  } else if (plan.frequency === "yearly") {
    const targetYear = year + step;
    const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
    date.setUTCFullYear(targetYear, month - 1, Math.min(day, lastDay));
  } else return null;
  return date.toISOString().slice(0, 10);
}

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
      .select("plan_id,title,start_date,due_date,frequency,every_n,end_date,occurrence_limit,completed_occurrences,month_end")
      .eq("user_id", pref.user_id).eq("enabled", true)
      .lte("due_date", limit);
    if (plans.error) { failures.push(plans.error.message); continue; }

    const subs = await db.from("push_subscriptions")
      .select("id,endpoint,p256dh,auth").eq("user_id", pref.user_id);
    if (subs.error) { failures.push(subs.error.message); continue; }

    for (const plan of plans.data ?? []) {
      // Kaçırılmış bir tarih planı sonsuza dek susturmasın: bildirimsiz ileri al.
      if (plan.due_date < today) {
        let due: string | null = plan.due_date, done = Number(plan.completed_occurrences || 0);
        for (let i = 0; due && due < today && i < 1000; i++) {
          due = plan.frequency === "once" ? null : nextOccurrenceDate({ ...plan, due_date: due });
          done++;
        }
        const enabled = !!due && (!plan.end_date || due <= plan.end_date) &&
          (!Number(plan.occurrence_limit || 0) || done < Number(plan.occurrence_limit));
        const skip = await db.from("reminder_plans").update({
          due_date: enabled ? due : plan.due_date, completed_occurrences: done, enabled,
          updated_at: new Date().toISOString(),
        }).eq("user_id", pref.user_id).eq("plan_id", plan.plan_id);
        if (skip.error) failures.push(skip.error.message);
        if (!enabled || due! > limit) continue;
        plan.due_date = due!;
        plan.completed_occurrences = done;
      }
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

        const completed = Number(plan.completed_occurrences || 0) + 1;
        const nextDate = plan.frequency === "once" ? null : nextOccurrenceDate(plan);
        const withinCount = !Number(plan.occurrence_limit || 0) || completed < Number(plan.occurrence_limit);
        const withinEnd = !plan.end_date || (!!nextDate && nextDate <= plan.end_date);
        const keepEnabled = !!nextDate && withinCount && withinEnd;
        const advance = await db.from("reminder_plans").update({
          due_date: keepEnabled ? nextDate : plan.due_date,
          completed_occurrences: completed,
          enabled: keepEnabled,
          updated_at: new Date().toISOString(),
        }).eq("user_id", pref.user_id).eq("plan_id", plan.plan_id);
        if (advance.error) failures.push(advance.error.message);
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, sent, failures }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
