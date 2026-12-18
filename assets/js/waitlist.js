// Launch list ("Get an email when booking opens"): POST {api}/api/waitlist (booking-api/src/waitlist.js).
// The section ships hidden. It is shown only once GET /api/config answers and booking is not open, so a
// booking API that is down, or booking that is already open, never shows a form that cannot help.
(async () => {
  const box = document.querySelector('[data-wl]'), form = document.getElementById('wl-form');
  if (!box || !form) return;
  const API = box.dataset.api, $ = id => document.getElementById(id);
  async function api(path, { method = 'GET', body, timeout = 8000 } = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(API + path, { method, signal: ctl.signal, credentials: 'omit', cache: 'no-store',
        headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined });
      let data = null; try { data = await res.json(); } catch { data = null; }
      return { ok: res.ok, status: res.status, data: data || {} };
    } finally { clearTimeout(t); }
  }
  let cfg; try { const r = await api('/api/config', { timeout: 4000 }); cfg = r.ok ? r.data : null; } catch { cfg = null; }
  if (!cfg || cfg.booking_open === true) return;

  // Months: this month in Austin and the next 11 (the API takes up to 24 months out, or "flexible").
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'numeric' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  const month = $('wl-month'), flex = month.querySelector('option[value="flexible"]');
  const label = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  for (let i = 0; i < 12; i++) {
    const n = Number(parts.year) * 12 + Number(parts.month) - 1 + i, y = Math.floor(n / 12), m = n % 12 + 1;
    const o = document.createElement('option'); o.value = `${y}-${String(m).padStart(2, '0')}`; o.textContent = label.format(Date.UTC(y, m - 1, 1));
    month.insertBefore(o, flex);
  }
  // A shared price-builder link (?g=6) fills in the group size.
  const g = new URLSearchParams(location.search).get('g'); if (/^[1-6]$/.test(g || '')) $('wl-size').value = g;
  box.hidden = false;

  // Turnstile, only when the build set a site key (the page then loads Cloudflare's script).
  let token = '', widget = null;
  const key = box.dataset.sitekey, mount = $('wl-ts');
  if (key) { let tries = 0; const go = () => {
    if (!window.turnstile) { if (++tries < 50) setTimeout(go, 200); return; }
    widget = window.turnstile.render(mount, { sitekey: key, theme: 'light', size: 'flexible', callback: t => { token = t; }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; } });
  }; go(); }
  const resetTurnstile = () => { token = ''; try { if (window.turnstile && widget != null) window.turnstile.reset(widget); } catch { /* ignore */ } };

  const submit = $('wl-submit'), errBox = $('wl-error'), status = $('wl-status');
  const showError = msg => { errBox.textContent = msg; errBox.classList.add('on'); };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (submit.disabled) return;
    errBox.textContent = ''; errBox.classList.remove('on');
    const f = new FormData(form);
    const body = { email: String(f.get('email') || '').trim(), month: f.get('month'), group_size: Number(f.get('group_size')),
      first_timers: f.get('first_timers') === 'yes', kids: f.get('kids') === 'yes', heard_from: String(f.get('heard_from') || '').trim(),
      hp: f.get('hp') || '', turnstile_token: token };
    const text = submit.textContent; submit.disabled = true; submit.setAttribute('aria-busy', 'true'); submit.textContent = 'Joining…';
    let r; try { r = await api('/api/waitlist', { method: 'POST', body, timeout: 15000 }); } catch { r = null; }
    submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = text;
    if (r && r.ok && r.data.ok) {
      form.hidden = true; status.textContent = r.data.message || 'Almost done: check your email and tap the link to confirm.';
      status.focus({ preventScroll: false }); return;
    }
    resetTurnstile();
    showError((r && r.data.error && r.data.error.message) || 'The launch list could not be reached. Please try again later.');
  });
})();
