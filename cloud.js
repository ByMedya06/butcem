/* Bütçem – Supabase bağlantısı (yalnızca bildirim altyapısı) */
(() => {
  const URL = 'https://ayqwcifjbsvzbdqxfxbq.supabase.co';
  const KEY = 'sb_publishable_ti3D_UmpAu0nTncFS4TuqQ_iZZjEmpn';
  let client;
  let pending;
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
  window.butcemCloud = { connect };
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
  });
})();
