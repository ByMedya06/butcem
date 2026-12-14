/* Bütçem – Supabase bağlantısı (yalnızca bildirim altyapısı) */
(() => {
  const URL = 'https://ayqwcifjbsvzbdqxfxbq.supabase.co';
  const KEY = 'sb_publishable_ti3D_UmpAu0nTncFS4TuqQ_iZZjEmpn';
  let client;
  let pending;
  const VAPID_PUBLIC_KEY = "BAe4oXNY0ZMeLJoUmrsfLA8yiRB64MGAz8bZ3_X-dgbtNhShT5ZnBEpZ4QIBbJ3Ea0CmQTTvuATaVRyTZndJugc";
  const vapidBytes = value => { const pad = "=".repeat((4 - value.length % 4) % 4); const raw = atob((value + pad).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, ch => ch.charCodeAt(0)); };
  async function connect() {
    if (!window.supabase || !window.supabase.createClient) throw new Error('Supabase kitaplığı yüklenemedi. İnternet bağlantını kontrol et.');
    if (!client) client = window.supabase.createClient(URL, KEY, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: false }
    });
    if (pending) return pending;
    pending = (async () => {
      let { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        const result = await client.auth.signInAnonymously();
        if (result.error) throw result.error;
        data = result.data;
      }
      if (!data.session && !data.user) throw new Error('Anonim oturum oluşturulamadı.');
      window.butcemCloudConnected = true;
      return data.session ? data.session.user : data.user;
    })();
    try { return await pending; } finally { pending = null; }
  }
  async function enableNotifications() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) throw new Error("Bu ortam Web Push bildirimlerini desteklemiyor. Bütçem’i Ana Ekran simgesinden aç.");
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Bildirim izni verilmedi. iPhone ayarlarından Bütçem bildirimlerine izin ver.");
    const user = await connect();
    const registration = await navigator.serviceWorker.register("./sw.js");
    await navigator.serviceWorker.ready;
    let sub = await registration.pushManager.getSubscription();
    if (!sub) sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidBytes(VAPID_PUBLIC_KEY) });
    const json = sub.toJSON();
    const { error: subError } = await client.from("push_subscriptions").upsert({
      user_id: user.id, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, updated_at: new Date().toISOString()
    }, { onConflict: "user_id,endpoint" });
    if (subError) throw subError;
    const { error: settingsError } = await client.from("notification_settings").upsert({
      user_id: user.id, enabled: true, lead_days: Number(S.settings.remindDays || 0), timezone: "Europe/Istanbul", updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (settingsError) throw settingsError;
    await syncPlans();
    return true;
  }
  async function syncPlans() {
    if (!client || !window.butcemCloudConnected || !S) return;
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    const user = authData && authData.user;
    if (!user) return;
    const { data: prefs, error: prefError } = await client.from("notification_settings").select("enabled").eq("user_id", user.id).maybeSingle();
    if (prefError) throw prefError;
    if (!prefs || !prefs.enabled) return;
    // Uygulamadaki "kaç gün önceden" ayarı sunucuya da yansısın.
    const { error: leadError } = await client.from("notification_settings").update({ lead_days: Number(S.settings.remindDays || 0), updated_at: new Date().toISOString() }).eq("user_id", user.id);
    if (leadError) throw leadError;
    const { data: existing, error: existingError } = await client.from("reminder_plans")
      .select("plan_id,start_date,due_date,frequency,every_n,end_date,occurrence_limit,completed_occurrences,month_end,enabled")
      .eq("user_id", user.id);
    if (existingError) throw existingError;
    const previous = new Map((existing || []).map(x => [x.plan_id, x]));
    const rows = S.plans.map(p => {
      const local = {
        user_id: user.id, plan_id: String(p.id), title: String(p.name || "Planlı ödeme").slice(0, 120),
        start_date: p.start, due_date: nextDate(p), frequency: p.freq, every_n: Math.max(1, Number(p.every || 1)),
        end_date: p.end || null, occurrence_limit: Number(p.count || 0), month_end: !!p.monthEnd,
        completed_occurrences: Number(p.done || 0), enabled: !!nextDate(p), updated_at: new Date().toISOString()
      };
      const old = previous.get(local.plan_id);
      const sameRule = old && old.start_date === local.start_date && old.frequency === local.frequency &&
        Number(old.every_n) === local.every_n && old.end_date === local.end_date &&
        Number(old.occurrence_limit) === local.occurrence_limit && !!old.month_end === local.month_end;
      if (sameRule && Number(p.done || 0) <= Number(old.completed_occurrences || 0)) {
        local.due_date = old.due_date;
        local.completed_occurrences = old.completed_occurrences;
        local.enabled = old.enabled;
      }
      return local;
    }).filter(x => x.due_date);
    const keepIds = rows.map(x => x.plan_id);
    if (keepIds.length) {
      const { error: delError } = await client.from("reminder_plans").delete().eq("user_id", user.id).not("plan_id", "in", "(" + keepIds.join(",") + ")");
      if (delError) throw delError;
      const { error } = await client.from("reminder_plans").upsert(rows, { onConflict: "user_id,plan_id" });
      if (error) throw error;
    } else {
      const { error: delError } = await client.from("reminder_plans").delete().eq("user_id", user.id);
      if (delError) throw delError;
    }
  }
  window.butcemCloud = { connect, enableNotifications, syncPlans };
  Object.assign(actions, {
    cloudConnect: async () => {
      toast('Güvenli bağlantı kuruluyor…');
      try {
        const user = await connect();
        toast('Bağlantı kuruldu. Bildirim ayarları için hazırız.');
        render();
      } catch (e) {
        console.error('Bütçem Supabase bağlantısı:', e);
        toast('Bağlantı kurulamadı: ' + (e.message || 'Bilinmeyen hata'));
      }
    }
    ,
    cloudNotifications: async () => {
      toast("Bildirim izni isteniyor…");
      try {
        await enableNotifications();
        toast("Bildirim izni etkin. Planlar eşitlendi.");
      } catch (e) {
        console.error("Bütçem bildirim kurulumu:", e);
        toast("Bildirim kurulamadı: " + (e.message || "Bilinmeyen hata"));
      }
    }
  });
})();
