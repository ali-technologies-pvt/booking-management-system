// Seralia website: theme, menu, reveal on scroll, product tour, currency and counters.
(() => {
  const root = document.documentElement;

  // Theme toggle, shared with the portals through the same storage key.
  document.querySelectorAll('[data-theme-toggle]').forEach((button) =>
    button.addEventListener('click', () => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      root.dataset.theme = next;
      try {
        localStorage.setItem('portal:theme', next);
      } catch (e) {}
    }),
  );

  // Mobile menu.
  const menuButton = document.querySelector('[data-menu]');
  const menu = document.getElementById('mobile-menu');
  if (menuButton && menu) {
    const setOpen = (open) => {
      menu.hidden = !open;
      menuButton.setAttribute('aria-expanded', String(open));
    };
    menuButton.addEventListener('click', () => setOpen(menu.hidden));
    menu.addEventListener('click', (event) => {
      if (event.target.closest('a')) setOpen(false);
    });
  }

  // Border under the bar once the page scrolls.
  const nav = document.querySelector('[data-nav]');
  const onScroll = () => nav && nav.classList.toggle('is-stuck', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Reveal on scroll, with a small stagger inside each group.
  // Anything at or above the bottom of the screen is shown, so a fast scroll or a jump to a
  // section never leaves content hidden above the reader.
  let pending = Array.from(document.querySelectorAll('.reveal'));
  let queued = false;
  const reveal = () => {
    queued = false;
    const line = window.innerHeight * 0.92;
    const groups = new Map();
    pending = pending.filter((el) => {
      if (el.getBoundingClientRect().top > line) return true;
      const n = groups.get(el.parentElement) || 0;
      groups.set(el.parentElement, n + 1);
      el.style.setProperty('--stagger', `${Math.min(n, 6) * 70}ms`);
      el.classList.add('is-in');
      return false;
    });
    if (!pending.length) {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    }
  };
  function schedule() {
    if (!queued) {
      queued = true;
      requestAnimationFrame(reveal);
    }
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  reveal();

  // Count-up numbers.
  const counters = document.querySelectorAll('[data-count]');
  const countUp = (el) => {
    const target = Number(el.dataset.count);
    if (!target) return;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / 1200, 1);
      el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 4))));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          countUp(entry.target);
          watch.unobserve(entry.target);
        }
      });
    });
    counters.forEach((el) => watch.observe(el));
  }

  // Product tour tabs.
  const tabs = document.querySelectorAll('[role="tab"][data-shot]');
  const tourImg = document.querySelector('[data-tour-img]');
  const caption = document.querySelector('[data-tour-caption]');
  const show = (tab) => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    const shot = tab.dataset.shot;
    tourImg.classList.add('is-swapping');
    const next = new Image();
    next.src = `/site/shots/${shot}-1600.webp`;
    const swap = () => {
      tourImg.src = `/site/shots/${shot}-1600.webp`;
      tourImg.srcset = `/site/shots/${shot}-900.webp 900w, /site/shots/${shot}-1600.webp 1600w`;
      tourImg.alt = tab.dataset.caption;
      caption.textContent = tab.dataset.caption;
      requestAnimationFrame(() => tourImg.classList.remove('is-swapping'));
    };
    next.decode ? next.decode().then(swap, swap) : (next.onload = swap);
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => show(tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
      const next = tabs[(i + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      show(next);
    });
  });

  // Prices in the visitor's likely currency, switchable.
  const prices = document.querySelectorAll('[data-price]');
  const currencyButtons = document.querySelectorAll('[data-cur]');
  const setCurrency = (cur) => {
    currencyButtons.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.cur === cur)));
    prices.forEach((p) => (p.textContent = p.dataset[cur]));
  };
  currencyButtons.forEach((b) => b.addEventListener('click', () => setCurrency(b.dataset.cur)));
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (zone === 'Asia/Karachi') setCurrency('pkr');
    else if (zone === 'Europe/London') setCurrency('gbp');
  } catch (e) {}

  const year = document.querySelector('[data-year]');
  if (year) year.textContent = String(new Date().getFullYear());
})();
