/* ==================================================================
 * Invitation body: countdown, calendar, maps, photo album, RSVP,
 * falling petals, confetti and background music.
 * ================================================================== */

/* ▸▸  Edit the wedding details here ------------------------------- */
const CONFIG = {
  couple: 'Mohamed & Hana',
  // Ceremony start, Egypt time (UTC+2 in January)
  date: '2027-01-01T17:00:00+02:00',
  durationHours: 6,
  timeZone: 'Africa/Cairo',
  venue: 'Plein Air',
  mapsUrl: 'https://maps.app.goo.gl/BfEC3nndLmNWSq5d7?g_st=aw',
  driveUrl: 'https://drive.google.com/drive/folders/1N664r7W4rri-Kx0myZUTK6z0jF4z3uU5',
  // Optional: path to an mp3 (e.g. 'music.mp3'). Empty = built-in gentle melody.
  musicUrl: '',
};
/* ---------------------------------------------------------------- */

(() => {
  const $ = (sel) => document.querySelector(sel);
  const stage = document.getElementById('stage');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const start = new Date(CONFIG.date);
  const end = new Date(start.getTime() + CONFIG.durationHours * 3600e3);

  /* ---------------------------------------------------------------- */
  /* Text derived from the config                                     */
  /* ---------------------------------------------------------------- */
  const fmt = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: CONFIG.timeZone, ...opts }).format(start);
  const two = (n) => String(n).padStart(2, '0');
  const dd = fmt({ day: '2-digit' }), mm = fmt({ month: '2-digit' }), yyyy = fmt({ year: 'numeric' });
  const text = {
    weekday: fmt({ weekday: 'long' }),
    dateLong: fmt({ day: 'numeric', month: 'long', year: 'numeric' }),
    time: new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timeZone, hour: 'numeric', minute: '2-digit' }).format(start),
    venue: CONFIG.venue,
    dateShort: dd + ' · ' + mm + ' · ' + yyyy,
    dateDots: dd + '.' + mm + '.' + yyyy,
  };
  document.querySelectorAll('[data-text]').forEach((node) => {
    const value = text[node.dataset.text];
    if (value) node.textContent = value;
  });

  /* ---------------------------------------------------------------- */
  /* Links: maps, drive, calendar                                     */
  /* ---------------------------------------------------------------- */
  $('#mapsLink').href = CONFIG.mapsUrl;
  $('#driveLink').href = CONFIG.driveUrl;

  const utc = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const title = CONFIG.couple + "'s Wedding";
  const details = 'We would be honoured to celebrate with you.\nLocation: ' + CONFIG.mapsUrl;

  $('#gcalLink').href = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
    '&text=' + encodeURIComponent(title) +
    '&dates=' + utc(start) + '/' + utc(end) +
    '&details=' + encodeURIComponent(details) +
    '&location=' + encodeURIComponent(CONFIG.venue);

  const icsEscape = (v) => v.replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  $('#icsBtn').addEventListener('click', () => {
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Wedding Invitation//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + utc(start) + '-wedding@invitation',
      'DTSTAMP:' + utc(new Date()),
      'DTSTART:' + utc(start),
      'DTEND:' + utc(end),
      'SUMMARY:' + icsEscape(title),
      'LOCATION:' + icsEscape(CONFIG.venue),
      'DESCRIPTION:' + icsEscape(details),
      'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(title), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wedding.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  // In-app browsers (Instagram, WhatsApp…) sometimes block map links, so offer a copy fallback.
  const copyBtn = $('#mapsCopy');
  const copyLabel = copyBtn.textContent;
  const copied = (ok) => {
    copyBtn.textContent = ok ? 'Link copied. Paste it into your browser or maps app' : CONFIG.mapsUrl;
    if (ok) setTimeout(() => { copyBtn.textContent = copyLabel; }, 3500);
  };
  copyBtn.addEventListener('click', () => {
    const legacy = () => {
      const t = document.createElement('textarea');
      t.value = CONFIG.mapsUrl;
      t.setAttribute('readonly', '');
      t.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(t);
      t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
      copied(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(CONFIG.mapsUrl).then(() => copied(true), legacy);
    } else {
      legacy();
    }
  });

  /* ---------------------------------------------------------------- */
  /* Countdown                                                        */
  /* ---------------------------------------------------------------- */
  const cd = { d: $('#cdD'), h: $('#cdH'), m: $('#cdM'), s: $('#cdS') };
  let cdTimer = 0;

  function setNum(node, value) {
    if (node.textContent === value) return;
    node.textContent = value;
    if (!reducedMotion) {
      node.classList.remove('tick');
      void node.offsetWidth;
      node.classList.add('tick');
    }
  }

  function tick() {
    const left = start.getTime() - Date.now();
    if (left <= 0) {
      clearInterval(cdTimer);
      const today = Date.now() < end.getTime();
      $('#countdown').innerHTML = '<p class="count__done">' +
        (today ? 'Today is the day' : 'Thank you for celebrating with us') + '</p>';
      return;
    }
    const s = Math.floor(left / 1000);
    setNum(cd.d, two(Math.floor(s / 86400)));
    setNum(cd.h, two(Math.floor((s % 86400) / 3600)));
    setNum(cd.m, two(Math.floor((s % 3600) / 60)));
    setNum(cd.s, two(s % 60));
  }
  tick();
  cdTimer = setInterval(tick, 1000);

  /* ---------------------------------------------------------------- */
  /* Scroll reveal                                                    */
  /* ---------------------------------------------------------------- */
  function startReveals() {
    const items = document.querySelectorAll('[data-fx]');
    if (reducedMotion || !('IntersectionObserver' in window)) {
      items.forEach((n) => n.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
    items.forEach((n) => io.observe(n));
  }

  // On desktop, let the mouse wheel scroll the invitation even when over the side margins.
  window.addEventListener('wheel', (e) => {
    if (!stage.classList.contains('is-open') || stage.contains(e.target)) return;
    stage.scrollBy({ top: e.deltaY, left: 0 });
  }, { passive: true });

  // Keyboard scrolling (arrows, Page Up/Down, Space, Home/End) even if focus has left the page.
  window.addEventListener('keydown', (e) => {
    if (!stage.classList.contains('is-open') || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const active = document.activeElement;
    // A focused page scrolls natively; only step in when focus has drifted to <body>.
    if (active && active !== document.body) return;
    const page = stage.clientHeight * 0.85;
    const moves = {
      ArrowDown: 70, ArrowUp: -70, PageDown: page, PageUp: -page,
      ' ': e.shiftKey ? -page : page, Home: -stage.scrollHeight, End: stage.scrollHeight,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    stage.scrollBy({ top: moves[e.key], behavior: 'smooth' });
  });

  /* ---------------------------------------------------------------- */
  /* Falling petals                                                   */
  /* ---------------------------------------------------------------- */
  const PETAL_COLORS = [
    ['#F3D8BA', '#E6B084'],
    ['#F6E2CC', '#DDA17F'],
    ['#FBEBDD', '#EDCCA3'],
    ['#D3E0D6', '#9FB5A5'],
  ];

  function startPetals() {
    if (reducedMotion) return;
    const host = $('#petals');
    const count = 16;
    for (let i = 0; i < count; i++) {
      const p = document.createElement('span');
      const [c1, c2] = PETAL_COLORS[i % PETAL_COLORS.length];
      const dur = 11 + Math.random() * 9;
      p.className = 'petal';
      p.style.cssText = [
        '--x:' + (Math.random() * 100).toFixed(1) + '%',
        '--size:' + (8 + Math.random() * 9).toFixed(1) + 'px',
        '--dur:' + dur.toFixed(1) + 's',
        '--delay:' + (-Math.random() * dur).toFixed(1) + 's',
        '--drift:' + (Math.random() * 120 - 60).toFixed(0) + 'px',
        '--r0:' + (Math.random() * 360).toFixed(0) + 'deg',
        '--r1:' + (Math.random() * 360 + 180).toFixed(0) + 'deg',
        '--o:' + (0.55 + Math.random() * 0.35).toFixed(2),
        '--c1:' + c1,
        '--c2:' + c2,
      ].join(';');
      p.appendChild(document.createElement('i'));
      host.appendChild(p);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Confetti burst                                                   */
  /* ---------------------------------------------------------------- */
  const Confetti = (() => {
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    const COLORS = ['#DDA17F', '#E6B084', '#EDCCA3', '#B3C8B9', '#849380', '#C9A66B', '#F8EFE8'];
    let parts = [];
    let raf = 0;
    let last = 0;

    function fit() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function heart(s) {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(-s * 1.1, -s * 0.35, -s * 0.45, -s * 1.05, 0, -s * 0.45);
      ctx.bezierCurveTo(s * 0.45, -s * 1.05, s * 1.1, -s * 0.35, 0, s * 0.35);
      ctx.fill();
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
      parts = parts.filter((p) => p.life > 0);
      for (const p of parts) {
        p.vx *= Math.pow(0.35, dt);
        p.vy = p.vy * Math.pow(0.35, dt) + 900 * dt * p.g;
        p.x += (p.vx + Math.sin(p.t * p.wf) * p.wa) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        p.t += dt;
        p.life -= dt / p.ttl;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life * 2.5);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(p.t * p.flip)));
        ctx.fillStyle = p.c;
        if (p.shape === 0) {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 1) {
          heart(p.s * 0.9);
        } else if (p.shape === 2) {
          ctx.fillRect(-p.s * 0.5, -p.s * 0.3, p.s, p.s * 0.6);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.s * 0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(frame);
      else { raf = 0; ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight); }
    }

    function burst(x, y, n) {
      if (reducedMotion) return;
      if (!raf) fit();
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
        const v = 420 + Math.random() * 760;
        parts.push({
          x, y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          g: 0.22 + Math.random() * 0.2,
          rot: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 10,
          s: 4 + Math.random() * 6,
          c: COLORS[(Math.random() * COLORS.length) | 0],
          shape: Math.random() < 0.18 ? 1 : (Math.random() * 4) | 0,
          wa: 20 + Math.random() * 40,
          wf: 2 + Math.random() * 4,
          flip: 3 + Math.random() * 6,
          t: Math.random() * 3,
          ttl: 2.2 + Math.random() * 1.6,
          life: 1,
        });
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    }

    return { burst };
  })();

  /* ---------------------------------------------------------------- */
  /* Background music (generated in the browser, no audio file needed) */
  /* ---------------------------------------------------------------- */
  const Music = (() => {
    let ac = null, master = null, wet = null, audioEl = null;
    let playing = false, timer = 0, nextTime = 0, bar = 0;
    const BEAT = 60 / 64;
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    // Fmaj7 – Dm7 – Bbmaj7 – Csus/C, voiced gently in the middle register
    const CHORDS = [
      { bass: 53, arp: [65, 69, 72, 76] },
      { bass: 50, arp: [62, 65, 69, 72] },
      { bass: 46, arp: [62, 65, 69, 70] },
      { bass: 48, arp: [60, 65, 67, 72] },
    ];
    const MELODY = [
      [[0, 81], [1.5, 79], [3, 77]],
      [[0.5, 76], [2, 77], [3, 81]],
      [[0, 82], [1.5, 81], [3, 77]],
      [[0, 79], [2, 76], [3, 77]],
      [[0, 81], [2, 84], [3, 82]],
      [[0, 81], [1.5, 77], [3, 74]],
      [[0, 74], [1.5, 77], [3, 81]],
      [[0, 79], [2, 77], [3.5, 76]],
    ];

    // The reverb tail is generated ahead of time so nothing heavy runs during the opening.
    // (Noise has no pitch, so it can be reused at whatever sample rate the device uses.)
    const IR_RATE = 44100;
    let irData = null;
    function impulse() {
      if (irData) return irData;
      const len = Math.floor(IR_RATE * 2.4);
      irData = [new Float32Array(len), new Float32Array(len)];
      for (let ch = 0; ch < 2; ch++) {
        const d = irData[ch];
        for (let i = 0; i < len; i++) {
          const k = 1 - i / len;
          d[i] = (Math.random() * 2 - 1) * k * k * Math.sqrt(k);
        }
      }
      return irData;
    }
    // Build the whole audio graph (suspended) while the guest is still looking at the envelope,
    // so the tap only has to resume it. Nothing audible happens until play().
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 600));
    idle(() => {
      impulse();
      if (!CONFIG.musicUrl) ensure();
    });

    function ensure() {
      if (ac) return true;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      ac = new Ctx();
      master = ac.createGain();
      master.gain.value = 0;
      const tone = ac.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 3200;
      master.connect(tone);
      tone.connect(ac.destination);

      // Soft hall reverb from a decaying noise impulse (pre-computed while the page was idle)
      const data = impulse();
      const ir = ac.createBuffer(2, data[0].length, ac.sampleRate);
      ir.getChannelData(0).set(data[0]);
      ir.getChannelData(1).set(data[1]);
      const verb = ac.createConvolver();
      verb.buffer = ir;
      wet = ac.createGain();
      wet.gain.value = 0.55;
      wet.connect(verb);
      verb.connect(master);
      return true;
    }

    // A felt-piano / music-box voice: fundamental plus a quickly fading overtone
    function voice(freq, t, vel, dur) {
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vel, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const o1 = ac.createOscillator();
      o1.type = 'sine';
      o1.frequency.value = freq;
      o1.detune.value = (Math.random() - 0.5) * 6;
      const o2 = ac.createOscillator();
      const g2 = ac.createGain();
      o2.type = 'sine';
      o2.frequency.value = freq * 2;
      g2.gain.setValueAtTime(0.25, t);
      g2.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.35);
      o1.connect(g);
      o2.connect(g2);
      g2.connect(g);
      g.connect(master);
      g.connect(wet);
      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.05);
      o2.stop(t + dur + 0.05);
    }

    function scheduleBar(t, i) {
      const ch = CHORDS[i % CHORDS.length];
      const human = () => (Math.random() - 0.5) * 0.024;
      voice(hz(ch.bass), t + human(), 0.11, BEAT * 4.6);
      [0, 1, 2, 3, 2, 1, 2, 3].forEach((k, j) => {
        voice(hz(ch.arp[k]), t + j * BEAT * 0.5 + human(), 0.028 + Math.random() * 0.014, 2.4);
      });
      MELODY[i % MELODY.length].forEach(([b, m]) => {
        voice(hz(m), t + b * BEAT + human(), 0.06 + Math.random() * 0.02, 3.2);
      });
    }

    function scheduler() {
      while (nextTime < ac.currentTime + 1.5) {
        scheduleBar(nextTime, bar++);
        nextTime += BEAT * 4;
      }
      timer = setTimeout(scheduler, 300);
    }

    function prime() {
      if (CONFIG.musicUrl) {
        if (!audioEl) {
          audioEl = new Audio(CONFIG.musicUrl);
          audioEl.loop = true;
          audioEl.volume = 0.45;
        }
        return;
      }
      // Must run inside the tap: resuming here is what unlocks audio on iOS.
      if (ensure() && ac.state !== 'running') ac.resume();
    }

    function play() {
      if (playing) return;
      playing = true;
      if (CONFIG.musicUrl) {
        prime();
        const pr = audioEl.play();
        if (pr && pr.catch) pr.catch(() => {});
        return;
      }
      if (!ensure()) return;
      ac.resume();
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setTargetAtTime(0.55, ac.currentTime, 1.2);
      nextTime = Math.max(nextTime, ac.currentTime + 0.15);
      scheduler();
    }

    function pause() {
      if (!playing) return;
      playing = false;
      if (audioEl) audioEl.pause();
      if (!ac) return;
      clearTimeout(timer);
      master.gain.cancelScheduledValues(ac.currentTime);
      master.gain.setTargetAtTime(0, ac.currentTime, 0.25);
      setTimeout(() => { if (!playing) ac.suspend(); }, 1200);
    }

    // A little celebratory sparkle for the RSVP
    function chime() {
      if (!ensure()) return;
      ac.resume();
      const t = ac.currentTime + 0.02;
      if (!playing) {
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(0.55, t);
        setTimeout(() => { if (!playing) master.gain.setTargetAtTime(0, ac.currentTime, 0.5); }, 2600);
      }
      [72, 76, 79, 84, 88].forEach((m, i) => voice(hz(m), t + i * 0.09, 0.09, 2.2));
    }

    return { prime, play, pause, chime, get playing() { return playing; } };
  })();

  const musicBtn = $('#musicBtn');
  function setMusicUi(on) {
    musicBtn.classList.toggle('is-on', on);
    musicBtn.setAttribute('aria-pressed', String(on));
  }
  musicBtn.addEventListener('click', () => {
    if (Music.playing) Music.pause();
    else Music.play();
    setMusicUi(Music.playing);
  });

  /* ---------------------------------------------------------------- */
  /* RSVP: "coming" celebrates, "not coming" runs away                */
  /* ---------------------------------------------------------------- */
  const rsvp = $('#rsvp');
  const yes = $('#rsvpYes');
  const no = $('#rsvpNo');
  const NO_LABELS = ["Sadly, can't come", 'Are you sure?', 'Think again…', 'Not an option', 'Nice try!', 'Try the other one ♡'];
  let noIndex = 0;
  let answered = false;

  function rectIn(el, host) {
    const r = el.getBoundingClientRect();
    const h = host.getBoundingClientRect();
    return { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height };
  }

  function dodge(px, py) {
    if (answered) return;
    const host = rsvp.getBoundingClientRect();
    const cur = rectIn(no, rsvp);
    if (!no.classList.contains('is-running')) {
      // Pin it where it is (as a child of the section, so it can roam the whole area), then let it run
      rsvp.appendChild(no);
      no.style.left = cur.x + 'px';
      no.style.top = cur.y + 'px';
      no.classList.add('is-running');
      void no.offsetWidth;
    }
    noIndex = noIndex % (NO_LABELS.length - 1) + 1;
    no.textContent = NO_LABELS[noIndex];

    const w = no.offsetWidth, h = no.offsetHeight;
    const pad = host.width * 0.05;
    const y = rectIn(yes, rsvp);
    // Only land where the guest can still see it: the part of the section inside the screen
    const view = stage.getBoundingClientRect();
    const minX = pad, maxX = host.width - w - pad;
    const minY = Math.max(pad, view.top - host.top + pad);
    const maxY = Math.min(host.height, view.bottom - host.top) - h - pad;
    const spots = [];
    for (let i = 0; i < 90; i++) {
      const x = minX + Math.random() * Math.max(1, maxX - minX);
      const top = minY + Math.random() * Math.max(1, maxY - minY);
      const overlapsYes = x < y.x + y.w + 16 && x + w > y.x - 16 && top < y.y + y.h + 16 && top + h > y.y - 16;
      if (overlapsYes) continue;
      spots.push({ x, top, dist: Math.hypot(x + w / 2 - px, top + h / 2 - py) });
    }
    // Run far: choose randomly among the spots farthest from the pointer
    spots.sort((a, b) => b.dist - a.dist);
    const far = spots.slice(0, Math.max(1, Math.ceil(spots.length * 0.2)));
    const best = far[(Math.random() * far.length) | 0] || { x: minX, top: minY };
    no.style.left = best.x.toFixed(1) + 'px';
    no.style.top = best.top.toFixed(1) + 'px';
  }

  rsvp.addEventListener('pointermove', (e) => {
    if (answered || e.pointerType === 'touch') return;
    const r = no.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const reach = Math.max(r.width, r.height) / 2 + 110;
    if (Math.hypot(e.clientX - cx, e.clientY - cy) < reach) {
      const host = rsvp.getBoundingClientRect();
      dodge(e.clientX - host.left, e.clientY - host.top);
    }
  });

  const dodgeFromButton = (e) => {
    e.preventDefault();
    const host = rsvp.getBoundingClientRect();
    const r = no.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2;
    const y = e.clientY || r.top + r.height / 2;
    dodge(x - host.left, y - host.top);
  };
  no.addEventListener('pointerdown', dodgeFromButton);
  no.addEventListener('click', dodgeFromButton);

  window.addEventListener('resize', () => {
    if (!no.classList.contains('is-running')) return;
    const host = rsvp.getBoundingClientRect();
    const x = Math.min(parseFloat(no.style.left) || 0, host.width - no.offsetWidth);
    const y = Math.min(parseFloat(no.style.top) || 0, host.height - no.offsetHeight);
    no.style.left = Math.max(0, x) + 'px';
    no.style.top = Math.max(0, y) + 'px';
  });

  yes.addEventListener('click', () => {
    if (answered) return;
    answered = true;
    rsvp.classList.add('is-yes');
    yes.querySelector('span').textContent = 'See you there ♡';
    Music.chime();

    const chrome = $('#chrome').getBoundingClientRect();
    const r = yes.getBoundingClientRect();
    const x = r.left + r.width / 2 - chrome.left;
    const y = r.top + r.height / 2 - chrome.top;
    Confetti.burst(x, y, 160);
    setTimeout(() => Confetti.burst(chrome.width * 0.2, chrome.height * 0.35, 70), 220);
    setTimeout(() => Confetti.burst(chrome.width * 0.8, chrome.height * 0.3, 70), 420);
  });

  /* ---------------------------------------------------------------- */
  /* Hook into the envelope opening                                   */
  /* ---------------------------------------------------------------- */
  document.addEventListener('invitation:open', () => {
    // Called inside the tap, which unlocks audio on iOS. The melody starts once the bow is
    // undone, so building the audio graph never competes with the busiest frames.
    Music.prime();
    setTimeout(() => { Music.play(); setMusicUi(Music.playing); }, 1250);
  });

  document.addEventListener('invitation:opened', () => {
    document.getElementById('page').removeAttribute('inert');
    musicBtn.classList.add('is-visible');
    startReveals();
    startPetals();
  });
})();
