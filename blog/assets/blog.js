/* Outline: marks the section the reader is in. */
(() => {
  const items = [...document.querySelectorAll('.outline a[href^="#"]')]
    .map(a => [a, document.getElementById(decodeURIComponent(a.hash.slice(1)))])
    .filter(([, h]) => h);
  if (!items.length) return;
  let raf = 0;
  function update() {
    raf = 0;
    let cur = 0;
    items.forEach(([, h], i) => { if (h.getBoundingClientRect().top < 140) cur = i; });
    items.forEach(([a], i) => a.classList.toggle('current', i === cur));
  }
  addEventListener('scroll', () => { raf ||= requestAnimationFrame(update); }, {passive: true});
  update();
})();
