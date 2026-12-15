// Loads a third-party script (Meta Pixel, Google Analytics) only after the store page has shown and
// the shopper is not tapping, typing or scrolling, so it does not compete with the store's own
// pictures on slow mobile data. Running such a file blocks a phone for ~0.6 s (measured: 4x slower
// CPU); a tap during that block would otherwise wait (slow "Interaction to Next Paint").
// Rules: 3 s after the page has shown at the earliest, then 4 s without input (after 45 s it no longer
// waits for a quiet moment), then browser idle time; or at once when the tab is hidden.

export function loadScriptWhenQuiet(src: string) {
  let loaded = false;
  const load = () => {
    if (loaded) return;
    loaded = true;
    const s = document.createElement('script');
    s.async = true;
    s.src = src;
    document.head.appendChild(s);
  };
  let lastInput = Date.now();
  const onInput = () => (lastInput = Date.now());
  const inputs = ['pointerdown', 'keydown', 'touchstart', 'scroll', 'wheel'];
  const watch = () => {
    const started = Date.now();
    for (const ev of inputs) window.addEventListener(ev, onInput, { passive: true, capture: true });
    const done = () => {
      clearInterval(timer);
      for (const ev of inputs) window.removeEventListener(ev, onInput, { capture: true });
      document.removeEventListener('visibilitychange', onHide);
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        done();
        load();
      }
    };
    document.addEventListener('visibilitychange', onHide);
    const timer = setInterval(() => {
      const now = Date.now();
      if (now - started < 3000 || (now - lastInput < 4000 && now - started < 45000)) return;
      done();
      const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => number);
      if (ric) ric(load, { timeout: 2000 });
      else load();
    }, 500);
  };
  if (document.readyState === 'complete') watch();
  else window.addEventListener('load', watch, { once: true });
}
