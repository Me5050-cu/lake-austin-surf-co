{
  const btn = document.getElementById('menu'), nav = document.getElementById('nav');
  if (btn && nav) btn.addEventListener('click', () => {
    const open = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', open);
  });

  // Booking request: no booking system is connected yet, so the form writes the request
  // out as a message the guest can copy or email.
  const form = document.getElementById('book-form'), out = document.getElementById('book-out');
  if (form && out) {
    const hrs = document.getElementById('f-hours'), est = document.getElementById('f-est');
    const rate = Number(form.dataset.rate || 200);
    const showEst = () => { if (est) est.textContent = '$' + (rate * Number(hrs.value || 3)).toLocaleString('en-US'); };
    hrs && hrs.addEventListener('input', showEst); showEst();
    form.addEventListener('submit', e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(form));
      const text = `Booking request — Lake Austin Surf Co.\n\nName: ${d.name}\nEmail: ${d.email}\nPhone: ${d.phone || '—'}\nDate: ${d.date}\nPreferred start: ${d.time}\nHours: ${d.hours}\nGuests: ${d.guests}\nExperience: ${d.level}\nNotes: ${d.notes || '—'}`;
      out.textContent = text; out.style.display = 'block';
      const copy = document.getElementById('book-copy'); copy.hidden = false;
      copy.onclick = async () => { try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select the text above to copy'; } };
      out.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }
}
