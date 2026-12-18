// Price builder (what-it-costs.html, charters.html). Loaded only on pages that carry [data-pb].
// The builder ships hidden and is shown here, so without JavaScript nothing half-works: the cost
// page's table has every figure. Rates and limits come from the page (content.mjs), never from here.
// A link with ?h=4&g=6 opens with those numbers. Nothing is sent to any server.
(() => {
  'use strict';
  const usd = n => '$' + n.toLocaleString('en-US');
  for (const root of document.querySelectorAll('[data-pb]')) {
    const lo = Number(root.dataset.lo), hi = Number(root.dataset.hi), max = Number(root.dataset.max);
    const hours = root.dataset.hours.split(',').map(Number);
    const form = root.querySelector('form'), q = s => root.querySelector(s);
    if (!form || !(lo > 0 && hi >= lo && max > 0 && hours.length)) continue;
    const pick = (name, v) => { const r = form.querySelector(`input[name="${name}"][value="${v}"]`); if (r) r.checked = true; };
    const read = () => ({ h: Number(form.elements.h.value), g: Number(form.elements.g.value) });

    // Same sums as split() in content.mjs: ranges, per-person shares rounded to the dollar.
    const figures = ({ h, g }) => {
      const a = lo * h, b = hi * h, exact = a % g === 0 && b % g === 0;
      return { boat: `${usd(a)}–${usd(b)}`, each: `${exact ? '' : 'about '}${usd(Math.round(a / g))}–${usd(Math.round(b / g))}` };
    };
    const shareUrl = ({ h, g }) => {
      const u = new URL(root.dataset.share, document.baseURI);
      u.search = `?h=${h}&g=${g}`; u.hash = 'price-builder';
      return u.href;
    };

    const params = new URLSearchParams(location.search);
    const ph = Number(params.get('h')), pg = Number(params.get('g'));
    if (hours.includes(ph)) pick('h', ph);
    if (Number.isInteger(pg) && pg >= 1 && pg <= max) pick('g', pg);

    const msg = q('[data-pb-msg]'), linkBox = q('.pb-link'), linkIn = q('[data-pb-url]');
    const render = (announce) => {
      const s = read(), f = figures(s);
      q('[data-pb-boat]').textContent = f.boat;
      q('[data-pb-each-k]').textContent = s.g === 1 ? 'Just you' : `Each, split ${s.g} ways`;
      q('[data-pb-each]').textContent = f.each;
      if (announce) q('[data-pb-live]').textContent = `${s.h} hours, ${s.g} ${s.g === 1 ? 'guest' : 'guests'}: ${f.boat} for the boat${s.g === 1 ? '' : `, ${f.each} each`}.`;
      msg.textContent = ''; linkBox.hidden = true;
      return s;
    };
    form.addEventListener('change', () => {
      const s = render(true);
      // Keep the address bar shareable too; the page's own path stays as it is.
      try { history.replaceState(null, '', `${location.pathname}?h=${s.h}&g=${s.g}${location.hash}`); } catch { /* file:// or sandboxed */ }
    });
    form.addEventListener('submit', e => e.preventDefault());

    q('[data-pb-share]').addEventListener('click', async () => {
      const s = read(), f = figures(s), url = shareUrl(s);
      const text = `Lake Austin wake surf charter, ${s.h} hours for ${s.g}: ${f.boat} for the boat${s.g === 1 ? '' : `, ${f.each} each`}, before gratuity and any park or ramp fees.`;
      if (navigator.share) {
        try { await navigator.share({ title: document.title, text, url }); return; }
        catch (e) { if (e && e.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(url); msg.textContent = 'Link copied. Paste it into your group chat.'; return; }
      catch { /* no clipboard access: show the link to copy by hand */ }
      linkIn.value = url; linkBox.hidden = false; linkIn.focus(); linkIn.select();
      msg.textContent = 'Copy this link and send it to your group.';
    });

    render(false);
    root.hidden = false;
  }
})();
