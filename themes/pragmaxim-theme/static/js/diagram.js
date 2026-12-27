// Renders ```mermaid blocks and shows one maximized, with pan and zoom, like GitHub does.
(async () => {
  const viewer = document.querySelector('.diagram-viewer');
  const stage = viewer.querySelector('.diagram-viewer__stage');
  mermaid.initialize({ startOnLoad: false, theme: 'neutral', fontFamily: getComputedStyle(document.body).fontFamily });
  await document.fonts.ready;
  // One by one: a diagram with a mistake must not stop the others.
  for (const node of document.querySelectorAll('pre.mermaid')) {
    try {
      await mermaid.run({ nodes: [node] });
      const button = node.parentElement.querySelector('.diagram__open');
      button.hidden = false;
      button.addEventListener('click', () => open(node));
    } catch (e) {
      console.error('diagram', e);
    }
  }

  // The view is the viewBox of the svg, so the text stays sharp at any zoom.
  let svg, home, original, view;
  const show = v => { view = v; svg.setAttribute('viewBox', [v.x, v.y, v.w, v.h].join(' ')); };

  function open(node) {
    home = node;
    svg = node.querySelector('svg');
    original = svg.getAttribute('viewBox');
    node.style.height = `${node.offsetHeight}px`; // the page behind does not move
    stage.append(svg);
    viewer.showModal();
    document.documentElement.style.overflow = 'hidden';
    reset();
  }

  function reset() {
    const [x, y, w, h] = original.split(/[\s,]+/).map(Number);
    show({ x, y, w, h });
  }

  viewer.addEventListener('close', () => {
    svg.setAttribute('viewBox', original);
    home.append(svg);
    home.style.height = '';
    document.documentElement.style.overflow = '';
    pointers.clear();
  });

  // A point of the screen in the coordinates of the diagram
  const at = (x, y) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM().inverse());

  function zoom(factor, x, y) {
    const width = Number(original.split(/[\s,]+/)[2]);
    const w = Math.min(Math.max(view.w / factor, width / 40), width * 4);
    const k = w / view.w;
    const p = at(x, y);
    show({ x: p.x - (p.x - view.x) * k, y: p.y - (p.y - view.y) * k, w, h: view.h * k });
  }

  const pointers = new Map();
  stage.addEventListener('pointerdown', e => {
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  stage.addEventListener('pointermove', e => {
    const last = pointers.get(e.pointerId);
    if (!last) return;
    const other = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
    if (other) {
      const distance = p => Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
      zoom(distance(e) / Math.max(distance(last), 1), other.clientX, other.clientY);
    } else {
      const from = at(last.clientX, last.clientY), to = at(e.clientX, e.clientY);
      show({ ...view, x: view.x + from.x - to.x, y: view.y + from.y - to.y });
    }
    pointers.set(e.pointerId, e);
  });
  for (const type of ['pointerup', 'pointercancel']) stage.addEventListener(type, e => pointers.delete(e.pointerId));
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), e.clientX, e.clientY);
  }, { passive: false });

  viewer.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    if ('close' in button.dataset) viewer.close();
    else if ('reset' in button.dataset) reset();
    else zoom(Number(button.dataset.zoom), innerWidth / 2, innerHeight / 2);
  });
})();
