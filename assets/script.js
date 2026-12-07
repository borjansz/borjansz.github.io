/* Borjan Sazdov · personal site
   Everything here is progressive: the page reads fine without it. */
(() => {
  'use strict';

  const root = document.documentElement;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
  const isDark = () => root.getAttribute('data-theme') === 'dark';

  /* Small seeded PRNG so the sky is the same on every visit. */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Safety net: if the entrance animation cannot run (a throttled or background tab,
  // a renderer that never ticks), show the hero anyway.
  setTimeout(() => root.classList.add('settled'), 2600);

  /* ───────────── Theme ───────────── */

  const toggle = $('.theme-toggle');
  const themeMeta = $('meta[name="theme-color"]');
  const onTheme = new Set();

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    if (themeMeta) themeMeta.content = theme === 'dark' ? '#0a0c24' : '#fdfdff';
    if (toggle) toggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
    onTheme.forEach((fn) => fn(theme === 'dark'));
  }

  function storedTheme() {
    try { return localStorage.getItem('theme'); } catch (e) { return null; }
  }

  applyTheme(isDark() ? 'dark' : 'light');

  if (toggle) {
    toggle.addEventListener('click', () => {
      const next = isDark() ? 'light' : 'dark';
      try { localStorage.setItem('theme', next); } catch (e) {}

      if (!document.startViewTransition || reduceMotion.matches) {
        applyTheme(next);
        return;
      }

      // The new theme grows out of the button as a circle.
      const r = toggle.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

      root.classList.add('theme-switching');
      const transition = document.startViewTransition(() => applyTheme(next));
      transition.ready.then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 700, easing: 'cubic-bezier(.6, 0, .3, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      transition.finished.finally(() => root.classList.remove('theme-switching'));
    });
  }

  // Follow the system until the visitor has made a choice of their own.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    if (!storedTheme()) applyTheme(e.matches ? 'dark' : 'light');
  });

  /* ───────────── The sky: stars ─────────────
     One canvas fixed behind the page, drawn only at night. Three depths of stars
     drift at different speeds as you scroll, a third of them twinkle, and once in
     a while a meteor crosses. Past the hero they dim, and they are always fainter
     behind the column of text than out in the margins. */

  const skyCanvas = $('.sky');
  if (skyCanvas && skyCanvas.getContext) startSky(skyCanvas);

  function startSky(canvas) {
    const ctx = canvas.getContext('2d');
    const TAU = Math.PI * 2;
    const PARALLAX = [.03, .07, .13];
    const TINTS = ['255,255,255', '198,214,255', '255,216,184'];
    const chance = mulberry32(31);

    let W = 0, H = 0, dpr = 1, stars = [], dark = isDark();
    let meteor = null, nextMeteor = 7 + chance() * 6;
    let raf = 0, frameNo = 0, lastScroll = -1, dirty = true;
    const t0 = performance.now();

    // A soft halo, drawn once and stamped under the brightest stars.
    const halo = document.createElement('canvas');
    halo.width = halo.height = 48;
    (() => {
      const h = halo.getContext('2d');
      const g = h.createRadialGradient(24, 24, 0, 24, 24, 24);
      g.addColorStop(0, 'rgba(210,220,255,.55)');
      g.addColorStop(.25, 'rgba(190,205,255,.16)');
      g.addColorStop(1, 'rgba(190,205,255,0)');
      h.fillStyle = g;
      h.fillRect(0, 0, 48, 48);
    })();

    function build() {
      const r = mulberry32(977);
      const count = Math.max(110, Math.min(440, Math.round((W * H) / 4600)));
      stars = [];
      for (let i = 0; i < count; i++) {
        const roll = r();
        const layer = roll < .66 ? 0 : roll < .93 ? 1 : 2;
        const tintRoll = r();
        stars.push({
          x: r() * W,
          y: r() * H,
          layer,
          size: layer === 0 ? .5 + r() * .4 : layer === 1 ? .8 + r() * .55 : 1.25 + r() * .65,
          alpha: layer === 0 ? .26 + r() * .4 : layer === 1 ? .5 + r() * .4 : .82 + r() * .18,
          tint: tintRoll < .13 ? 2 : tintRoll < .36 ? 1 : 0,
          twinkle: r() < .36 ? .25 + r() * .45 : 0,
          speed: .35 + r() * 1.1,
          phase: r() * TAU,
        });
      }
    }

    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      build();
      dirty = true;
      if (reduceMotion.matches) draw(performance.now());
    }

    function draw(now) {
      const t = (now - t0) / 1000;
      const scroll = window.scrollY || 0;
      const still = reduceMotion.matches;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      if (!dark) return;                                          // the day page stays clean white

      const depth = Math.min(1, scroll / Math.max(1, H * .85));   // 0 at the top, 1 once the hero has gone
      const fade = 1 - .62 * depth;
      const half = W / 2;
      const wide = W > 760;                                       // on a phone the text is the whole width

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        let y = (s.y - scroll * PARALLAX[s.layer]) % H;
        if (y < 0) y += H;
        // Stars over the text column are held back so none of them reads as punctuation.
        const off = Math.abs(s.x - half);
        const column = wide ? .45 + .55 * Math.min(1, Math.max(0, (off - 380) / 180)) : .7;
        let a = s.alpha * fade * column;
        if (s.twinkle && !still) a *= 1 - s.twinkle * (.5 + .5 * Math.sin(t * s.speed + s.phase));

        if (s.layer === 2 && column > .9) {
          ctx.globalAlpha = a * .9;
          const d = s.size * 11;
          ctx.drawImage(halo, s.x - d / 2, y - d / 2, d, d);
        }
        ctx.globalAlpha = a;
        ctx.fillStyle = `rgb(${TINTS[s.tint]})`;
        ctx.beginPath();
        ctx.arc(s.x, y, s.size, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // A meteor once or twice a minute, near the top of the page.
      if (!still && fade > .75) {
        if (!meteor && t > nextMeteor) {
          const angle = (150 + chance() * 22) * Math.PI / 180;
          meteor = {
            x: W * (.4 + chance() * .58),
            y: H * (.02 + chance() * .3),
            dx: Math.cos(angle),
            dy: Math.sin(angle),
            born: t,
            life: .75 + chance() * .5,
            speed: 560 + chance() * 380,
            length: 110 + chance() * 130,
          };
        }
        if (meteor) {
          const p = (t - meteor.born) / meteor.life;
          if (p >= 1) {
            meteor = null;
            nextMeteor = t + 28 + chance() * 26;
          } else {
            const travelled = p * meteor.speed * meteor.life;
            const hx = meteor.x + meteor.dx * travelled;
            const hy = meteor.y + meteor.dy * travelled;
            const tail = Math.min(meteor.length, travelled);
            const glow = Math.sin(Math.PI * p);
            const g = ctx.createLinearGradient(hx, hy, hx - meteor.dx * tail, hy - meteor.dy * tail);
            g.addColorStop(0, `rgba(255,255,255,${.8 * glow})`);
            g.addColorStop(1, 'rgba(200,210,255,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.3;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(hx - meteor.dx * tail, hy - meteor.dy * tail);
            ctx.stroke();
          }
        }
      } else if (meteor) {
        meteor = null;
      }
    }

    // Twinkling is slow, so a full redraw every third frame is plenty unless something is moving.
    function frame(now) {
      raf = requestAnimationFrame(frame);
      frameNo++;
      const scroll = window.scrollY || 0;
      if (!dirty && !meteor && scroll === lastScroll && frameNo % 3) return;
      lastScroll = scroll;
      dirty = false;
      draw(now);
    }
    function sync() {
      cancelAnimationFrame(raf);
      if (document.hidden) return;
      if (reduceMotion.matches || !dark) draw(performance.now());   // nothing to animate
      else raf = requestAnimationFrame(frame);
    }

    resize();
    addEventListener('resize', resize);
    addEventListener('scroll', () => { if (reduceMotion.matches) requestAnimationFrame(draw); }, { passive: true });
    document.addEventListener('visibilitychange', sync);
    reduceMotion.addEventListener('change', sync);
    onTheme.add((nowDark) => { dark = nowDark; dirty = true; sync(); draw(performance.now()); });
    sync();
  }

  /* ───────────── Header state and section tracking ───────────── */

  const heroName = $('.hero h1');
  if (heroName && 'IntersectionObserver' in window) {
    new IntersectionObserver(
      (entries) => root.classList.toggle('past-hero', !entries[0].isIntersecting),
      { rootMargin: '-64px 0px 0px 0px' }
    ).observe(heroName);
  }

  const navLinks = $$('.nav a');
  const sections = $$('main section[id]');
  if (navLinks.length && sections.length) {
    let queued = false;
    const pick = () => {
      queued = false;
      // The current section is the last one whose top has crossed the upper third of the viewport.
      let current = null;
      sections.forEach((sec) => { if (sec.getBoundingClientRect().top < innerHeight * .35) current = sec; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) current = sections[sections.length - 1];
      navLinks.forEach((a) => {
        if (current && a.getAttribute('href') === `#${current.id}`) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    };
    const request = () => { if (!queued) { queued = true; requestAnimationFrame(pick); } };
    addEventListener('scroll', request, { passive: true });
    addEventListener('resize', request);
    pick();
  }

  /* ───────────── Publications: selected / all ───────────── */

  const pubList = $('.pubs');
  const pubToggle = $('.pubs-toggle');
  if (pubList && pubToggle) {
    const total = $$('.pub', pubList).length;
    const label = $('span', pubToggle);
    pubToggle.hidden = false;
    pubToggle.addEventListener('click', () => {
      const open = pubList.classList.toggle('all');
      pubToggle.setAttribute('aria-expanded', String(open));
      label.textContent = open ? 'Show selected only' : `Show all ${total} publications`;
      if (open) $$('.pub[data-more]', pubList).forEach((el, i) => { el.style.animationDelay = `${Math.min(i, 8) * 45}ms`; });
      else pubToggle.scrollIntoView({ block: 'nearest', behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    });
  }

  /* ───────────── Email: assembled here to keep it away from scrapers ───────────── */

  $$('a[data-u][data-d]').forEach((a) => {
    const address = `${a.dataset.u}@${a.dataset.d}`;
    a.href = `mailto:${address}`;
    if (a.hasAttribute('data-fill')) a.textContent = address;
  });

  const copyBtn = $('.copy');
  const mainEmail = $('.contact-email a[data-u]');
  if (copyBtn && mainEmail && navigator.clipboard) {
    const label = $('span', copyBtn);
    let timer;
    copyBtn.hidden = false;
    copyBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(`${mainEmail.dataset.u}@${mainEmail.dataset.d}`).then(() => {
        label.textContent = 'Copied';
        copyBtn.classList.add('done');
        clearTimeout(timer);
        timer = setTimeout(() => { label.textContent = 'Copy'; copyBtn.classList.remove('done'); }, 1800);
      }).catch(() => {});
    });
  }
})();
