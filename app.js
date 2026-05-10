(() => {
  const MAX_DESKS = 10;
  const STORAGE_KEY = 'deskbook_v1';

  // ── Persistence ──────────────────────────────────────────────────────────
  const load = () => JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  const save = (data) => localStorage.setItem(STORAGE_KEY, JSON.stringify(data));

  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).map(b => b.toString(36).padStart(2, '0')).join('').toUpperCase().slice(0, 8);

  // ── Date helpers ─────────────────────────────────────────────────────────
  const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const SLOT_LABELS = { morning: 'Morning (9 AM – 12 PM)', afternoon: 'Afternoon (1 PM – 5 PM)', 'full-day': 'Full Day' };

  const dayName = (dateStr) => DAY_NAMES[new Date(dateStr + 'T12:00:00').getDay()];
  const isWeekday = (dateStr) => { const d = new Date(dateStr + 'T12:00:00').getDay(); return d >= 1 && d <= 5; };

  const addWeeks = (dateStr, n) => {
    const d = new Date(dateStr + 'T12:00:00');
    d.setDate(d.getDate() + n * 7);
    return d.toISOString().slice(0, 10);
  };

  const today = () => new Date().toISOString().slice(0, 10);

  // ── Availability ─────────────────────────────────────────────────────────
  // Returns how many desks are occupied for a given date+slot
  const occupancy = (bookings, dateStr, slot) => {
    return bookings.filter(b => {
      if (b.date !== dateStr) return false;
      if (slot === 'morning')   return b.timeframe === 'morning'   || b.timeframe === 'full-day';
      if (slot === 'afternoon') return b.timeframe === 'afternoon' || b.timeframe === 'full-day';
      if (slot === 'full-day')  return true; // full-day conflicts with everything
      return false;
    }).length;
  };

  const hasSpace = (bookings, dateStr, slot) => {
    if (slot === 'full-day') {
      return occupancy(bookings, dateStr, 'morning') < MAX_DESKS &&
             occupancy(bookings, dateStr, 'afternoon') < MAX_DESKS;
    }
    return occupancy(bookings, dateStr, slot) < MAX_DESKS;
  };

  const isDoubleBooked = (bookings, name, dateStr, slot, excludeId = null) => {
    const norm = name.trim().toLowerCase();
    return bookings.some(b => {
      if (b.id === excludeId) return false;
      if (b.date !== dateStr) return false;
      if (b.name.trim().toLowerCase() !== norm) return false;
      if (b.timeframe === slot) return true;
      if (slot === 'full-day' || b.timeframe === 'full-day') return true;
      return false;
    });
  };

  // Returns available specific desks for date+slot
  const availableDesks = (bookings, dateStr, slot) => {
    const taken = new Set(
      bookings
        .filter(b => {
          if (b.date !== dateStr || b.deskNumber === 'any') return false;
          if (slot === 'morning')   return b.timeframe === 'morning'   || b.timeframe === 'full-day';
          if (slot === 'afternoon') return b.timeframe === 'afternoon' || b.timeframe === 'full-day';
          if (slot === 'full-day')  return true;
          return false;
        })
        .map(b => b.deskNumber)
    );
    return Array.from({ length: MAX_DESKS }, (_, i) => i + 1).filter(n => !taken.has(n));
  };

  // ── DOM refs ─────────────────────────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const form          = $('booking-form');
  const nameEl        = $('name');
  const dateEl        = $('date');
  const timeframeEl   = $('timeframe');
  const deskEl        = $('desk-number');
  const recurringEl   = $('recurring');
  const recurWeeksEl  = $('recurring-weeks');
  const recurOptEl    = $('recurring-options');
  const availBar      = $('availability-preview');
  const formError     = $('form-error');
  const successToast  = $('success-toast');
  const bookingsList  = $('bookings-list');
  const noBookings    = $('no-bookings');
  const searchEl      = $('search-name');
  const filterSlot    = $('filter-timeframe');
  const filterPeriod  = $('filter-period');
  const cancelModal   = $('cancel-modal');
  const cancelDetail  = $('cancel-detail');
  const cancelConfirm = $('cancel-confirm');
  const cancelDismiss = $('cancel-dismiss');

  // ── Min date (today) ─────────────────────────────────────────────────────
  dateEl.min = today();

  // ── Tab navigation ───────────────────────────────────────────────────────
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => { p.classList.remove('active'); p.classList.add('hidden'); });
      btn.classList.add('active');
      const panel = $('tab-' + btn.dataset.tab);
      panel.classList.remove('hidden');
      panel.classList.add('active');
      if (btn.dataset.tab === 'manage') renderBookings();
    });
  });

  // ── Recurring toggle ─────────────────────────────────────────────────────
  recurringEl.addEventListener('change', () => {
    recurOptEl.classList.toggle('hidden', !recurringEl.checked);
  });

  // ── Desk selector population ─────────────────────────────────────────────
  const refreshDeskOptions = () => {
    const dateStr = dateEl.value;
    const slot    = timeframeEl.value;
    deskEl.innerHTML = '<option value="any">Any available desk</option>';
    if (!dateStr || !slot) return;
    const bookings = load();
    availableDesks(bookings, dateStr, slot).forEach(n => {
      const opt = document.createElement('option');
      opt.value = n;
      opt.textContent = `Desk ${n}`;
      deskEl.appendChild(opt);
    });
  };

  // ── Availability preview ─────────────────────────────────────────────────
  const refreshAvailability = () => {
    const dateStr = dateEl.value;
    const slot    = timeframeEl.value;
    if (!dateStr || !slot) { availBar.classList.add('hidden'); return; }

    const bookings = load();
    let used, capacity, dotClass, msg;

    if (slot === 'full-day') {
      const mUsed = occupancy(bookings, dateStr, 'morning');
      const aUsed = occupancy(bookings, dateStr, 'afternoon');
      used = Math.max(mUsed, aUsed);
    } else {
      used = occupancy(bookings, dateStr, slot);
    }
    capacity = MAX_DESKS;
    const free = capacity - used;

    if (free === 0)     { dotClass = 'red';    msg = 'Fully booked — no desks available for this slot.'; }
    else if (free <= 3) { dotClass = 'yellow'; msg = `${free} desk${free > 1 ? 's' : ''} remaining — filling up fast!`; }
    else                { dotClass = 'green';  msg = `${free} of ${capacity} desks available.`; }

    availBar.innerHTML = `<span class="avail-dot ${dotClass}"></span>${msg}`;
    availBar.classList.remove('hidden');
  };

  dateEl.addEventListener('change', () => { refreshDeskOptions(); refreshAvailability(); });
  timeframeEl.addEventListener('change', () => { refreshDeskOptions(); refreshAvailability(); });

  // ── Form validation helpers ───────────────────────────────────────────────
  const showError = (msg) => {
    formError.textContent = msg;
    formError.classList.remove('hidden');
    successToast.classList.add('hidden');
  };
  const clearError = () => formError.classList.add('hidden');

  const markInvalid = (el) => el.classList.add('invalid');
  const clearInvalid = () => document.querySelectorAll('.invalid').forEach(e => e.classList.remove('invalid'));

  // ── Form submit ──────────────────────────────────────────────────────────
  form.addEventListener('submit', e => {
    e.preventDefault();
    clearError();
    clearInvalid();
    successToast.classList.add('hidden');

    const name      = nameEl.value.trim();
    const dateStr   = dateEl.value;
    const slot      = timeframeEl.value;
    const deskPref  = deskEl.value;
    const isRecur   = recurringEl.checked;
    const recurWeeks = parseInt(recurWeeksEl.value, 10);

    // Recurring weeks cap (prevent DoS via unbounded loop)
    if (isRecur && (isNaN(recurWeeks) || recurWeeks < 1 || recurWeeks > 52)) {
      showError('Recurring weeks must be between 1 and 52.');
      return;
    }

    // Name length check (prevent localStorage bloat)
    if (name.length > 100) {
      markInvalid(nameEl);
      showError('Name must be 100 characters or fewer.');
      return;
    }

    // Required field checks
    let hasErr = false;
    if (!name)    { markInvalid(nameEl);      hasErr = true; }
    if (!dateStr) { markInvalid(dateEl);      hasErr = true; }
    if (!slot)    { markInvalid(timeframeEl); hasErr = true; }
    if (hasErr)   { showError('Please fill in all required fields.'); return; }

    // Weekday check
    if (!isWeekday(dateStr)) {
      markInvalid(dateEl);
      showError('Bookings are only available Monday – Friday.');
      return;
    }

    // Build list of dates (1 or more for recurring)
    const dates = [dateStr];
    if (isRecur) {
      for (let w = 1; w < recurWeeks; w++) {
        const next = addWeeks(dateStr, w);
        if (isWeekday(next)) dates.push(next);
      }
    }

    const bookings = load();
    const newBookings = [];
    const skipped = [];
    const recurGroupId = isRecur ? uid() : null;

    for (const d of dates) {
      // Double booking check
      if (isDoubleBooked(bookings, name, d, slot)) {
        skipped.push({ date: d, reason: 'already booked by you' });
        continue;
      }
      // Overbooking check
      if (!hasSpace([...bookings, ...newBookings], d, slot)) {
        skipped.push({ date: d, reason: 'no desks available' });
        continue;
      }

      // Assign desk
      let deskNum = deskPref;
      if (deskPref === 'any') {
        const free = availableDesks([...bookings, ...newBookings], d, slot);
        deskNum = free.length > 0 ? free[0] : 'any';
      }

      newBookings.push({
        id: uid(),
        name,
        date: d,
        day: dayName(d),
        timeframe: slot,
        deskNumber: deskNum,
        recurring: isRecur,
        recurGroupId,
        createdAt: new Date().toISOString(),
      });
    }

    if (newBookings.length === 0) {
      showError('No bookings could be made. ' + skipped.map(s => `${s.date}: ${s.reason}`).join('; ') + '.');
      return;
    }

    save([...bookings, ...newBookings]);

    let msg = `✓ ${newBookings.length} booking${newBookings.length > 1 ? 's' : ''} confirmed for ${name}.`;
    if (skipped.length) msg += ` (${skipped.length} date${skipped.length > 1 ? 's' : ''} skipped.)`;

    successToast.textContent = msg;
    successToast.classList.remove('hidden');

    form.reset();
    recurOptEl.classList.add('hidden');
    refreshDeskOptions();
    refreshAvailability();
  });

  // ── Render bookings ───────────────────────────────────────────────────────
  const renderBookings = () => {
    const bookings = load();
    const query  = searchEl.value.trim().toLowerCase();
    const slot   = filterSlot.value;
    const period = filterPeriod.value;
    const now    = today();

    let list = bookings.filter(b => {
      if (query && !b.name.toLowerCase().includes(query)) return false;
      if (slot && b.timeframe !== slot) return false;
      if (period === 'upcoming' && b.date < now) return false;
      if (period === 'past'     && b.date >= now) return false;
      return true;
    });

    list.sort((a, b) => a.date.localeCompare(b.date));

    bookingsList.innerHTML = '';
    noBookings.classList.toggle('hidden', list.length > 0);

    list.forEach(b => {
      const isPast = b.date < now;
      const card = document.createElement('div');
      card.className = `booking-card${isPast ? ' past' : ''}${b.recurring && b.recurGroupId ? ' recurring-child' : ''}`;

      card.innerHTML = `
        <div class="booking-meta">
          <div class="booking-name">${escHtml(b.name)}</div>
          <div class="booking-tags">
            <span class="tag tag-date">📅 ${formatDate(b.date)}</span>
            <span class="tag tag-day">${escHtml(b.day)}</span>
            <span class="tag tag-slot">${SLOT_LABELS[b.timeframe] ? escHtml(SLOT_LABELS[b.timeframe]) : ''}</span>
            <span class="tag tag-desk">Desk ${b.deskNumber === 'any' ? '–' : escHtml(String(b.deskNumber))}</span>
            ${b.recurring ? '<span class="tag tag-rec">Recurring</span>' : ''}
          </div>
          <div class="booking-id">ID: ${escHtml(b.id)}</div>
        </div>
        <div class="booking-actions">
          ${!isPast ? `<button class="btn-cancel" data-id="${escHtml(b.id)}">Cancel</button>` : '<span style="font-size:12px;color:var(--text-muted)">Past</span>'}
        </div>`;

      bookingsList.appendChild(card);
    });

    // Cancel button listeners
    bookingsList.querySelectorAll('.btn-cancel').forEach(btn => {
      btn.addEventListener('click', () => openCancelModal(btn.dataset.id));
    });
  };

  // ── Filters ───────────────────────────────────────────────────────────────
  [searchEl, filterSlot, filterPeriod].forEach(el => el.addEventListener('input', renderBookings));

  // ── Cancel modal ──────────────────────────────────────────────────────────
  let pendingCancelId = null;

  const openCancelModal = (id) => {
    const bookings = load();
    const b = bookings.find(x => x.id === id);
    if (!b) return;
    pendingCancelId = id;
    cancelDetail.textContent = `Cancel ${b.name}'s booking on ${formatDate(b.date)} (${b.day}, ${SLOT_LABELS[b.timeframe]})?`;
    cancelModal.classList.remove('hidden');
  };

  cancelConfirm.addEventListener('click', () => {
    if (!pendingCancelId) return;
    const bookings = load().filter(b => b.id !== pendingCancelId);
    save(bookings);
    pendingCancelId = null;
    cancelModal.classList.add('hidden');
    renderBookings();
  });

  cancelDismiss.addEventListener('click', () => {
    pendingCancelId = null;
    cancelModal.classList.add('hidden');
  });

  cancelModal.addEventListener('click', e => {
    if (e.target === cancelModal) { pendingCancelId = null; cancelModal.classList.add('hidden'); }
  });

  // ── Utils ─────────────────────────────────────────────────────────────────
  const escHtml = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

  const formatDate = (dateStr) => {
    const d = new Date(dateStr + 'T12:00:00');
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
})();
