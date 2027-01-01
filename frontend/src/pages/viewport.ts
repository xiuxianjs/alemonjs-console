// A soft keyboard can shrink the visual viewport without resizing the layout
// viewport. Pinch zoom also shrinks it, but must keep the page free to pan.
export function observeViewport() {
  const root = document.documentElement;
  const viewport = window.visualViewport;
  let frame = 0;
  let previousHeight = window.innerHeight;
  function update() {
    const scaled = viewport && Math.abs(viewport.scale - 1) > 0.01;
    const height = !scaled && viewport ? Math.round(viewport.height) : window.innerHeight;
    const reduced = height < window.innerHeight - 1;
    const shrank = height < previousHeight;
    previousHeight = height;
    root.toggleAttribute('data-short-view', height <= 340);
    root.toggleAttribute('data-reduced-view', reduced);
    if (reduced && viewport) {
      root.style.setProperty('--view-height', height + 'px');
      root.style.setProperty('--view-top', Math.round(viewport.offsetTop) + 'px');
    } else {
      root.style.removeProperty('--view-height');
      root.style.removeProperty('--view-top');
    }
    // Only reveal a field on shrink. A subsequent manual scroll must stay put.
    const field = document.activeElement;
    if (shrank && !scaled && field instanceof HTMLElement && field.matches('input, textarea, select, [contenteditable=true]')) {
      const rect = field.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      if (rect.top < top || rect.bottom > top + height) {
        field.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      }
    }
  }
  function schedule() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }
  update();
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  window.addEventListener('resize', schedule);
  return () => {
    cancelAnimationFrame(frame);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
    window.removeEventListener('resize', schedule);
    root.removeAttribute('data-short-view');
    root.removeAttribute('data-reduced-view');
    root.style.removeProperty('--view-height');
    root.style.removeProperty('--view-top');
  };
}
