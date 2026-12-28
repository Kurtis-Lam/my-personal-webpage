/* Cursor-reactive specular highlight for Apple Liquid Glass cards */
(function () {
  if (!window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const SELECTOR = '.card, .glass-card, .lg-card';
  let activeEl = null;
  let rafId = 0;
  let lastEvent = null;

  function apply() {
    rafId = 0;
    const e = lastEvent;
    if (!e || document.documentElement.classList.contains('calm')) return;

    const target = e.target && e.target.closest ? e.target.closest(SELECTOR) : null;
    if (activeEl && activeEl !== target) {
      activeEl.removeAttribute('data-lg-active');
      activeEl.style.removeProperty('--lg-x');
      activeEl.style.removeProperty('--lg-y');
      activeEl = null;
    }
    if (!target) return;

    const rect = target.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (((e.clientX - rect.left) / rect.width) * 100).toFixed(1) + '%';
    const y = (((e.clientY - rect.top) / rect.height) * 100).toFixed(1) + '%';
    target.style.setProperty('--lg-x', x);
    target.style.setProperty('--lg-y', y);
    target.setAttribute('data-lg-active', '1');
    activeEl = target;
  }

  document.addEventListener('pointermove', function (e) {
    lastEvent = e;
    if (!rafId) rafId = window.requestAnimationFrame(apply);
  }, { passive: true });

  document.addEventListener('pointerleave', function () {
    if (activeEl) {
      activeEl.removeAttribute('data-lg-active');
      activeEl.style.removeProperty('--lg-x');
      activeEl.style.removeProperty('--lg-y');
      activeEl = null;
    }
  }, { passive: true });
})();
