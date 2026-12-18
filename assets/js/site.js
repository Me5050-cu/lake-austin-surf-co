{
  const btn = document.getElementById('menu'), nav = document.getElementById('nav');
  const setOpen = (open, refocus) => { nav.classList.toggle('open', open); btn.setAttribute('aria-expanded', open); if (!open && refocus) btn.focus(); };
  if (btn && nav) {
    btn.addEventListener('click', () => setOpen(!nav.classList.contains('open')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) setOpen(false, true); });
    document.addEventListener('click', e => { if (nav.classList.contains('open') && !btn.parentElement.contains(e.target)) setOpen(false); });
    btn.parentElement.addEventListener('focusout', e => { if (nav.classList.contains('open') && !btn.parentElement.contains(e.relatedTarget)) setOpen(false); });
  }

  // Phone call-to-action bar (#mbar; CSS shows it on narrow screens only). It slides in once the first
  // section (the hero) has scrolled away, and steps aside while a text field has focus, so it never
  // covers what the on-screen keyboard leaves visible.
  const bar = document.getElementById('mbar'), first = document.querySelector('main > section');
  if (bar && first && 'IntersectionObserver' in window) {
    let past = false, typing = false;
    const show = () => bar.classList.toggle('on', past && !typing);
    const field = el => !!el && el.matches && el.matches('input:not([type=radio]):not([type=checkbox]):not([type=button]):not([type=submit]), select, textarea, [contenteditable]');
    new IntersectionObserver(([e]) => { past = !e.isIntersecting && e.boundingClientRect.top < 0; show(); }).observe(first);
    document.addEventListener('focusin', e => { if (field(e.target)) { typing = true; show(); } });
    document.addEventListener('focusout', () => setTimeout(() => { typing = field(document.activeElement); show(); }, 0));
    bar.hidden = false;
  }

  // Booking request form: writes the request out as a message the guest can copy or email.
  // It is the whole book page when online booking is off, and the fallback inside
  // #book-fallback when it is on (book.js reveals it if the booking API is closed or down).
  // Nothing is sent to any server.
  window.lascInitRequestForm = initRequestForm;
  initRequestForm();
}
function initRequestForm() {
  const form = document.getElementById('book-form'), out = document.getElementById('book-out');
  if (form && out && !form.dataset.ready) {
    form.dataset.ready = '1';
    const hrs = document.getElementById('f-hours'), est = document.getElementById('f-est');
    const rate = Number(form.dataset.rate || 200);
    const showEst = () => { if (est) est.textContent = '$' + (rate * Number(hrs.value || 3)).toLocaleString('en-US'); };
    hrs && hrs.addEventListener('input', showEst); showEst();
    const date = document.getElementById('f-date'); if (date) { const t = new Date(); date.min = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    form.addEventListener('submit', e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      const text = `Booking request — Lake Austin Surf Co.\n\nName: ${d.name}\nEmail: ${d.email}\nPhone: ${d.phone || '—'}\nDate: ${d.date}\nPreferred time: ${d.time}\nHours: ${d.hours}\nGuests: ${d.guests}\nExperience: ${d.level}\nNotes: ${d.notes || '—'}`;
      out.textContent = text; out.style.display = 'block';
      document.getElementById('book-status').textContent = 'Your request is ready below. Email it or copy it.';
      document.getElementById('book-actions').hidden = false;
      const mail = document.getElementById('book-mail'); mail.href = mail.href.split('?')[0] + '?subject=' + encodeURIComponent('Charter request: ' + d.date) + '&body=' + encodeURIComponent(text);
      const copy = document.getElementById('book-copy'); copy.textContent = 'Copy request';
      copy.onclick = async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the text above to copy'; } };
      out.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' }); out.focus({ preventScroll: true });
    });
  }
}
