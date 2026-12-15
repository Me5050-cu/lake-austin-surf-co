// Lake Austin Surf Co. online booking (booking-system-spec.md 1b, API contract 3a).
// Loaded only on book.html and book-confirmed.html, and only in builds made with --api.
// Rules: every price comes from the server in cents; dates stay 'YYYY-MM-DD' strings and are
// never parsed with new Date('YYYY-MM-DD'); the browser never sends an amount.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const app = $('book-app'), confirmBox = $('bk-confirm');
  const root = app || confirmBox;
  if (!root) return;
  const API = (root.dataset.api || '').replace(/\/+$/, '');
  const EMAIL = root.dataset.email || '';   // empty until the owner has a working inbox (content.mjs contact)
  const store = (() => { try { const k = '__t'; sessionStorage.setItem(k, k); sessionStorage.removeItem(k); return sessionStorage; } catch { return null; } })();
  const sget = k => { try { return store ? JSON.parse(store.getItem(k)) : null; } catch { return null; } };
  const sset = (k, v) => { try { store && store.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
  const sdel = k => { try { store && store.removeItem(k); } catch { /* ignore */ } };
  const HOLD_KEY = ref => 'lasc_hold_' + ref, IDEM_KEY = 'lasc_idem';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- helpers --------------------------------------------------------------
  async function api(path, { method = 'GET', body, timeout = 10000 } = {}) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(API + path, { method, signal: ctl.signal, credentials: 'omit', cache: 'no-store',
        headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined });
      let data = null; try { data = await res.json(); } catch { data = null; }
      return { ok: res.ok, status: res.status, data: data || {} };
    } finally { clearTimeout(t); }
  }
  const money = c => { const n = Number(c) / 100; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: Number(c) % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
  const ymd = s => { const [y, m, d] = String(s).split('-').map(Number); return { y, m, d }; };
  const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d));               // safe: no wall-clock parsing
  const fmt = (o) => new Intl.DateTimeFormat('en-US', Object.assign({ timeZone: 'UTC' }, o));
  const dayLong = s => { const { y, m, d } = ymd(s); return fmt({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(utc(y, m, d)); };
  const dayShort = s => { const { y, m, d } = ymd(s); return fmt({ weekday: 'short', month: 'short', day: 'numeric' }).format(utc(y, m, d)); };
  const monthLabel = mo => { const [y, m] = mo.split('-').map(Number); return fmt({ month: 'long', year: 'numeric' }).format(utc(y, m, 1)); };
  const addMonths = (mo, n) => { const [y, m] = mo.split('-').map(Number); const t = utc(y, m + n, 1); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`; };
  const pad = n => String(n).padStart(2, '0');
  const todayIn = tz => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; } };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); }));
  const el = (tag, attrs = {}, text) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; e.setAttribute(k, v === true ? '' : v); } if (text != null) e.textContent = text; return e; };
  const setState = (node, text, kind) => { node.textContent = ''; node.className = 'bk-state' + (kind ? ' is-' + kind : ''); if (kind === 'busy') node.appendChild(el('span', { class: 'spin', 'aria-hidden': 'true' })); node.appendChild(document.createTextNode(text)); };
  const mailLink = () => EMAIL ? el('a', { href: 'mailto:' + EMAIL }, EMAIL) : document.createTextNode('us');
  const safeCheckoutUrl = u => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname)) ? x.href : null; } catch { return null; } };

  if (confirmBox) return initConfirm();
  initBooking();

  // ---- book.html ------------------------------------------------------------
  async function initBooking() {
    const status = $('bk-status'), ui = $('bk-ui'), fallback = $('book-fallback'), notice = $('bk-notice');
    const showFallback = (why) => {
      app.hidden = true; if (fallback) fallback.hidden = false;
      if (window.lascInitRequestForm) window.lascInitRequestForm();
      if (why && notice) { notice.textContent = why; notice.hidden = false; }
    };

    // Coming back from Stripe Checkout with Back/cancel: free the held slot right away.
    const params = new URLSearchParams(location.search);
    const released = params.get('released');
    if (released) { history.replaceState(null, '', location.pathname + location.hash); await handleReleased(released); }

    let cfg;
    try { const r = await api('/api/config', { timeout: 4000 }); cfg = r.ok ? r.data : null; } catch { cfg = null; }
    if (!cfg || cfg.booking_open !== true) return showFallback(cfg ? '' : 'Online booking is not reachable right now, so here is the request form instead.');

    const tz = cfg.tz || 'America/Chicago';
    const minH = Math.max(1, Number(cfg.min_hours) || 3), maxH = Math.max(minH, Number(cfg.max_hours) || minH);
    const maxGuests = Math.min(6, Math.max(1, Number(cfg.max_guests) || 6));   // never more than 6
    const today = todayIn(tz), thisMonth = today.slice(0, 7), lastMonth = addMonths(thisMonth, 12);
    const st = { hours: minH, month: thisMonth, date: null, start: null, days: {}, cache: new Map(), loading: false, token: '' };

    // static parts
    const hoursBox = $('bk-hours');
    for (let h = minH; h <= maxH; h++) {
      const b = el('button', { type: 'button', class: 'chip', 'data-h': h, 'aria-pressed': String(h === st.hours) }, `${h} hours`);
      b.addEventListener('click', () => { if (st.hours === h) return; st.hours = h; [...hoursBox.children].forEach(c => c.setAttribute('aria-pressed', String(Number(c.dataset.h) === h))); st.start = null; loadMonth(st.month); });
      hoursBox.appendChild(b);
    }
    const guestsSel = $('b-guests');
    for (let g = 1; g <= maxGuests; g++) guestsSel.appendChild(el('option', { value: g, selected: g === Math.min(maxGuests, 4) }, `${g} ${g === 1 ? 'guest' : 'guests'}`));
    if (cfg.policy_version) $('bk-policy-v').textContent = ` (version ${cfg.policy_version})`;
    $('bk-prev').addEventListener('click', () => loadMonth(addMonths(st.month, -1)));
    $('bk-next').addEventListener('click', () => loadMonth(addMonths(st.month, 1)));
    initTurnstile();


    async function fetchMonth(mo) {
      const key = mo + '|' + st.hours;
      if (st.cache.has(key)) return st.cache.get(key);
      try {
        const r = await api(`/api/availability?month=${mo}&hours=${st.hours}`, { timeout: 8000 });
        if (!r.ok) return null;
        const days = (r.data && r.data.days) || {};
        st.cache.set(key, days); setTimeout(() => st.cache.delete(key), 30000);
        return days;
      } catch { return null; }
    }

    async function loadMonth(mo, quiet) {
      if (mo < thisMonth || mo > lastMonth) return;
      st.month = mo; st.loading = true;
      $('bk-month').textContent = monthLabel(mo);
      $('bk-prev').disabled = mo <= thisMonth; $('bk-next').disabled = mo >= lastMonth;
      const grid = $('bk-grid'); grid.setAttribute('aria-busy', 'true');
      if (!quiet) setState(status, `Loading ${monthLabel(mo)}…`, 'busy');
      const days = await fetchMonth(mo);
      st.loading = false; grid.removeAttribute('aria-busy');
      if (days === null) {
        setState(status, 'Could not load open dates. Check your connection and try again.', 'error');
        const retry = el('button', { type: 'button', class: 'linkish' }, 'Try again'); retry.addEventListener('click', () => loadMonth(mo));
        const alt = el('button', { type: 'button', class: 'linkish' }, 'send a request instead'); alt.addEventListener('click', () => showFallback(''));
        status.append(' ', retry, ' or ', alt, '.');
        return;
      }
      st.days = days;
      const n = Object.keys(days).length;
      setState(status, n ? `${monthLabel(mo)}: ${n} ${n === 1 ? 'day has' : 'days have'} open ${st.hours}-hour trips.` : `No open ${st.hours}-hour trips in ${monthLabel(mo)}. Try another month or trip length.`, n ? '' : 'empty');
      if (st.date && !days[st.date]) { st.date = null; st.start = null; }
      if (st.date && st.start && !(days[st.date].starts || []).some(s => s.start === st.start)) st.start = null;
      renderGrid(); renderTimes(); renderSummary();
    }

    function renderGrid() {
      const grid = $('bk-grid'); grid.textContent = '';
      const [y, m] = st.month.split('-').map(Number);
      const lead = utc(y, m, 1).getUTCDay(), count = new Date(Date.UTC(y, m, 0)).getUTCDate();
      for (let i = 0; i < lead; i++) grid.appendChild(el('span', { class: 'day pad', 'aria-hidden': 'true' }));
      let focusDate = null;
      for (let d = 1; d <= count; d++) {
        const date = `${st.month}-${pad(d)}`, info = st.days[date], open = !!info;
        const b = el('button', { type: 'button', class: 'day' + (open ? '' : ' off'), 'data-date': date, tabindex: '-1',
          'aria-pressed': open ? String(date === st.date) : false, 'aria-disabled': open ? false : 'true',
          'aria-label': `${dayLong(date)}, ${open ? `open, ${money(info.total_cents)}` : 'no open times'}` });
        b.appendChild(el('span', { class: 'dn' }, String(d)));
        if (open) b.appendChild(el('span', { class: 'dp', 'aria-hidden': 'true' }, money(info.total_cents)));
        if (date === today) b.classList.add('today');
        grid.appendChild(b);
        if (!focusDate && (date === st.date || (!st.date && open))) focusDate = date;
      }
      const tab = grid.querySelector(`[data-date="${focusDate || st.month + '-01'}"]`); if (tab) tab.tabIndex = 0;
    }

    const grid = $('bk-grid');
    grid.addEventListener('click', e => { const b = e.target.closest('button.day'); if (b) pickDay(b.dataset.date, true); });
    grid.addEventListener('keydown', e => {
      const b = e.target.closest('button.day'); if (!b) return;
      const d = Number(b.dataset.date.slice(8)); const [y, m] = st.month.split('-').map(Number);
      const count = new Date(Date.UTC(y, m, 0)).getUTCDate(), dow = utc(y, m, d).getUTCDay();
      const moves = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -dow, End: 6 - dow };
      if (e.key in moves) {
        e.preventDefault();
        const nd = Math.min(count, Math.max(1, d + moves[e.key]));
        const next = grid.querySelector(`[data-date="${st.month}-${pad(nd)}"]`);
        grid.querySelectorAll('button.day').forEach(x => { x.tabIndex = -1; }); next.tabIndex = 0; next.focus();
      } else if (e.key === 'PageUp' || e.key === 'PageDown') {
        e.preventDefault(); loadMonth(addMonths(st.month, e.key === 'PageUp' ? -1 : 1)).then(() => { const f = grid.querySelector('[tabindex="0"]'); if (f) f.focus(); });
      }
    });

    function pickDay(date, fromUser) {
      if (!st.days[date]) { if (fromUser) setState(status, `${dayLong(date)} has no open ${st.hours}-hour trips.`, 'empty'); return; }
      st.date = date; st.start = null;
      grid.querySelectorAll('button.day').forEach(x => { if (x.getAttribute('aria-disabled') !== 'true') x.setAttribute('aria-pressed', String(x.dataset.date === date)); x.tabIndex = x.dataset.date === date ? 0 : -1; });
      renderTimes(); renderSummary();
      const n = st.days[date].starts.length;
      setState(status, `${dayLong(date)}: ${n} start ${n === 1 ? 'time' : 'times'}. Pick one below.`);
      const wrap = $('bk-times-wrap'); const r = wrap.getBoundingClientRect();
      if (fromUser && r.top > innerHeight - 80) wrap.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }

    function renderTimes() {
      const wrap = $('bk-times-wrap'), box = $('bk-times'); box.textContent = '';
      const info = st.date && st.days[st.date];
      wrap.hidden = !info; if (!info) return;
      $('bk-day-label').textContent = `${dayLong(st.date)} · ${st.hours} hours`;
      for (const s of info.starts || []) {
        const b = el('button', { type: 'button', class: 'chip time', 'aria-pressed': String(s.start === st.start), 'aria-label': `${s.label} to ${s.end_label}` });
        b.appendChild(el('span', { class: 't1' }, s.label)); b.appendChild(el('span', { class: 't2', 'aria-hidden': 'true' }, 'until ' + s.end_label));
        b.addEventListener('click', () => { st.start = s.start; [...box.children].forEach(c => c.setAttribute('aria-pressed', String(c === b))); renderSummary(); setState(status, `${s.label} start picked. Trip total ${money(info.total_cents)}.`); clearError(); });
        box.appendChild(b);
      }
    }

    function renderSummary() {
      const dl = $('bk-sum'), empty = $('bk-sum-empty'); dl.textContent = '';
      const info = st.date && st.days[st.date];
      const s = info && (info.starts || []).find(x => x.start === st.start);
      const rows = [['Trip', `${st.hours} hours, private charter`]];
      if (info) rows.push(['Date', dayShort(st.date)]);
      if (s) rows.push(['Time', `${s.label} to ${s.end_label}`]);
      if (info) {
        rows.push(['Rate', `${money(info.rate_cents)} an hour`], ['Trip total', money(info.total_cents)]);
        if (info.deposit_cents != null && info.deposit_cents < info.total_cents) rows.push(['Deposit due today', money(info.deposit_cents)], ['Balance due later', money(info.balance_cents)]);
        else rows.push(['Due today', money(info.deposit_cents != null ? info.deposit_cents : info.total_cents)]);
      }
      for (const [k, v] of rows) { const row = el('div', { class: /due today/i.test(k) ? 'hl' : null }); row.append(el('dt', {}, k), el('dd', {}, v)); dl.appendChild(row); }
      dl.hidden = !info; empty.hidden = !!info;
      if (info) dl.appendChild(el('p', { class: 'small muted' }, 'Prices are for the whole boat, before gratuity.'));
    }

    // ---- Turnstile (only when the build set a site key) ----
    function initTurnstile() {
      const key = app.dataset.sitekey, mount = $('bk-turnstile'); if (!key) { mount.hidden = true; return; }
      let tries = 0;
      const go = () => {
        if (!window.turnstile) { if (++tries < 50) return setTimeout(go, 200); setState(status, 'The spam check did not load. Reload the page to try again.', 'error'); return; }
        st.widget = window.turnstile.render(mount, { sitekey: key, theme: 'light', size: 'flexible', callback: t => { st.token = t; }, 'expired-callback': () => { st.token = ''; }, 'error-callback': () => { st.token = ''; } });
      };
      go();
    }
    const resetTurnstile = () => { st.token = ''; try { if (window.turnstile && st.widget != null) window.turnstile.reset(st.widget); } catch { /* ignore */ } };

    // ---- submit: POST /api/holds then go to Stripe Checkout ----
    const form = $('bk-details'), submit = $('bk-submit'), errBox = $('bk-error');
    // Keep typed details for this tab only, so a cancelled checkout does not mean retyping them.
    const DETAILS_KEY = 'lasc_details', FIELDS = ['name', 'email', 'phone', 'guests', 'experience', 'notes'];
    const saved = sget(DETAILS_KEY);
    if (saved) for (const k of FIELDS) if (saved[k] && form.elements[k]) form.elements[k].value = saved[k];
    const showError = (msg, ...nodes) => { errBox.textContent = msg; nodes.forEach(n => errBox.append(n)); errBox.classList.add('on'); };
    const clearError = () => { errBox.textContent = ''; errBox.classList.remove('on'); };
    form.addEventListener('submit', async e => {
      e.preventDefault(); clearError();
      if (!st.date || !st.start) { showError('Pick a date and a start time first.'); (st.date ? $('bk-times') : grid).querySelector('button')?.focus(); return; }
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (app.dataset.sitekey && !st.token) { showError('Please finish the "verify you are human" check above the button.'); return; }
      const f = Object.fromEntries(new FormData(form));
      sset(DETAILS_KEY, Object.fromEntries(FIELDS.map(k => [k, f[k] || ''])));
      const sig = [st.date, st.start, st.hours, f.guests, (f.email || '').trim().toLowerCase()].join('|');
      let idem = sget(IDEM_KEY); if (!idem || idem.sig !== sig) { idem = { key: uuid(), sig }; sset(IDEM_KEY, idem); }
      const body = { idem_key: idem.key, date: st.date, start: st.start, hours: st.hours, guests: Number(f.guests),
        name: f.name.trim(), email: f.email.trim(), phone: f.phone.trim(), experience: f.experience, notes: (f.notes || '').trim(),
        policy_version: cfg.policy_version, policy_accepted: $('b-agree').checked, turnstile_token: st.token, hp: f.hp || '' };
      submit.disabled = true; submit.setAttribute('aria-busy', 'true'); const label = submit.textContent; submit.textContent = 'Holding your time…';
      setState(status, 'Holding your time…', 'busy');
      let r;
      try { r = await api('/api/holds', { method: 'POST', body, timeout: 20000 }); } catch { r = null; }
      const done = () => { submit.disabled = false; submit.removeAttribute('aria-busy'); submit.textContent = label; };
      if (r && (r.status === 201 || r.status === 200) && r.data.ref && r.data.checkout_url) {
        const url = safeCheckoutUrl(r.data.checkout_url);
        if (!url) { done(); resetTurnstile(); return showError('Something went wrong starting checkout. Nothing was charged. Please email ', mailLink(), '.'); }
        if (r.data.manage_token) sset(HOLD_KEY(r.data.ref), { ref: r.data.ref, manage_token: r.data.manage_token, at: Date.now() });
        sset('lasc_last_ref', r.data.ref);
        setState(status, 'Your time is held. Taking you to secure checkout…', 'ok');
        location.assign(url);
        return;
      }
      done(); resetTurnstile();
      const code = r && r.data && r.data.error && r.data.error.code;
      if (!r) { setState(status, ''); return showError('We could not reach the booking system. Check your connection and try again. Nothing was charged.'); }
      if (r.status === 409 && code === 'TAKEN') {
        sdel(IDEM_KEY);
        const fresh = r.data.fresh;
        st.cache.clear();
        if (fresh && fresh.date === st.date && st.days[st.date]) { st.days[st.date] = Object.assign({}, st.days[st.date], { starts: fresh.starts || [] }); if (!st.days[st.date].starts.length) delete st.days[st.date]; }
        st.start = null; renderGrid(); renderTimes(); renderSummary();
        setState(status, 'That time was just taken.', 'error');
        return showError(fresh && fresh.starts && fresh.starts.length ? 'Sorry, someone just booked that time. The open start times are updated above.' : 'Sorry, someone just booked that time and the day is now full. Please pick another date.');
      }
      if (r.status === 409) { sdel(IDEM_KEY); setState(status, ''); return showError('Your earlier checkout expired. Press "Continue to secure payment" again to start a fresh one.'); }
      if (r.status === 422) { setState(status, ''); return showError((r.data.error && r.data.error.message) || 'Please check your details and try again.'); }
      if (r.status === 429) { setState(status, ''); return showError('Too many tries in a short time. Please wait a few minutes, or email ', mailLink(), '.'); }
      if (r.status === 503 || (r.data && r.data.fallback)) { sdel(IDEM_KEY); return showFallback(code === 'PAYMENTS_UNAVAILABLE' ? 'Online payment is not available right now and nothing was charged. You can still send a request below.' : 'Online booking just closed. You can still send a request below.'); }
      setState(status, ''); showError('Something went wrong. Nothing was charged. Please try again, or email ', mailLink(), '.');
    });

    // ---- start ----
    ui.hidden = false;
    // Find the first month with open dates (it may be off-season now), up to 8 months ahead.
    setState(status, 'Loading open dates…', 'busy');
    let first = thisMonth;
    for (let i = 0; i < 8; i++) {
      const mo = addMonths(thisMonth, i), r = await fetchMonth(mo);
      if (r === null) break;
      if (Object.keys(r).length) { first = mo; break; }
    }
    loadMonth(first, true);

    async function handleReleased(ref) {
      if (!/^[A-Za-z0-9-]{4,40}$/.test(ref)) return;
      const hold = sget(HOLD_KEY(ref));
      sdel(IDEM_KEY);
      const say = (text, extra) => { notice.textContent = text; if (extra) notice.append(' ', extra); notice.hidden = false; };
      if (!hold || !hold.manage_token) return say('Checkout was cancelled, so nothing was booked. Any unpaid hold is released automatically. You can pick a time again below.');
      let r; try { r = await api(`/api/holds/${encodeURIComponent(ref)}/release`, { method: 'POST', body: { manage_token: hold.manage_token }, timeout: 8000 }); } catch { r = null; }
      if (r && r.ok && r.data.confirmed) {
        const a = el('a', { href: `book-confirmed.html?ref=${encodeURIComponent(ref)}` }, 'See your booking');
        return say('Your payment already went through, so your trip is booked.', a);
      }
      sdel(HOLD_KEY(ref));
      if (r && r.ok && r.data.released) { return say('Checkout was cancelled and nothing was charged. That time is open again, so you can pick it or another one below.'); }
      say('Checkout was cancelled, so nothing was booked. The unpaid hold is released automatically within a few minutes.');
    }
  }

  // ---- book-confirmed.html: poll status every 2 s for up to 60 s ------------
  async function initConfirm() {
    const status = $('bk-c-status'), sum = $('bk-c-sum'), more = $('bk-c-more'), h1 = document.querySelector('h1');
    const p = new URLSearchParams(location.search);
    const ref = (p.get('ref') || sget('lasc_last_ref') || '').trim(), cs = p.get('cs') || '';
    const hold = ref && sget(HOLD_KEY(ref));
    const contact = (lead) => { setState(status, lead + ' Questions? Email ', 'info'); status.append(mailLink(), ref ? ` and include your booking reference, ${ref}.` : '.'); more.hidden = false; };
    // The status lookup needs the manage token that book.html saved in this tab. Stripe can send
    // a guest back in another tab or browser (an in-app browser, a bank app's 3-D Secure step),
    // where there is no token, so tell a guest who just paid what happens next.
    const noToken = () => cs
      ? contact('Thanks. If you just paid, your booking is being finished and a confirmation email is on its way to the address you entered. You do not need to pay again. This page can show booking details only in the browser tab where you started checkout.')
      : contact('We can\'t check this booking from this browser. If you paid, your confirmation email has all the details.');
    if (!ref || !/^[A-Za-z0-9-]{4,40}$/.test(ref) || !hold || !hold.manage_token) return noToken();
    setState(status, 'Finishing your booking. This usually takes a few seconds…', 'busy');
    const started = Date.now();
    const tick = async () => {
      let r; try { r = await api(`/api/bookings/${encodeURIComponent(ref)}/status`, { method: 'POST', body: { manage_token: hold.manage_token, cs }, timeout: 8000 }); } catch { r = null; }
      const s = r && r.ok && r.data.status;
      if (s === 'confirmed') return showConfirmed(r.data.summary || {});
      if (r && (r.status === 401 || r.status === 403 || r.status === 404)) return contact('We can\'t check this booking from this browser. If you paid, your confirmation email has all the details.');
      if (s && s !== 'hold') {
        if (s === 'expired' || s === 'cancelled') return contact('This checkout did not finish, so the time was not booked. If you see a charge on your card, email us and we will sort it out.');
        return contact('Your payment needs a quick manual check before the booking is final. We will email you, and you do not need to pay again.');
      }
      if (Date.now() - started >= 60000) return contact('We are still waiting for your payment to come through. You do not need to pay again. Your confirmation email will arrive as soon as it does.');
      setTimeout(tick, 2000);
    };
    tick();

    function showConfirmed(m) {
      sdel(IDEM_KEY); sdel('lasc_details');
      if (h1) h1.textContent = 'You are booked';
      setState(status, `${m.first_name ? `Thanks, ${m.first_name}. ` : ''}Your trip is confirmed and a confirmation email is on its way.`, 'ok');
      const rows = [['Reference', ref], ['Date', m.date_label], ['Time', m.time_label], ['Length', m.hours ? `${m.hours} hours` : null], ['Guests', m.guests],
        ['Deposit paid', m.deposit_cents != null ? money(m.deposit_cents) : null], ['Balance due later', m.balance_cents ? money(m.balance_cents) : null]];
      for (const [k, v] of rows) if (v != null && v !== '') { const row = el('div'); row.append(el('dt', {}, k), el('dd', {}, String(v))); sum.appendChild(row); }
      sum.hidden = false; more.hidden = false;
    }
  }
})();
