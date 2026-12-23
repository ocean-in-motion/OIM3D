// Change only what's different on screen, so pictures don't reload and scrolling doesn't jump.
export function morph(el, html) {
  const t = document.createElement('template'); t.innerHTML = html; kids(el, t.content);
}
function kids(a, b) {
  const x = [...a.childNodes], y = [...b.childNodes];
  y.forEach((n, i) => { const o = x[i]; if (!o) return a.append(n); if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) return o.replaceWith(n); if (n.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; } for (const { name } of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name); for (const { name, value } of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value); kids(o, n); });
  x.slice(y.length).forEach(n => n.remove());
}
