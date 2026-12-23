/* OIM3D 360 viewer: smooth exterior spin and interior look-around. No libraries. */
(function () {
  'use strict';
  var wrap = function (d) { return ((d % 360) + 540) % 360 - 180; }, calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pic(u) { return new Promise(function (ok, no) { var i = new Image(); if (new URL(u, location.href).origin !== location.origin) i.crossOrigin = 'anonymous'; i.onload = function () { (i.decode ? i.decode() : Promise.resolve()).then(function () { ok(i); }, function () { ok(i); }); }; i.onerror = no; i.src = u; }); }
  function spin(cv, list, hush) {
    var x = cv.getContext('2d'), a = 45, v = 0, down = null, raf = 0, dead = false, dirty = true, n = list.length;
    function near() { return list.slice().sort(function (p, q) { return Math.abs(wrap(p.a - a)) - Math.abs(wrap(q.a - a)); }); }
    function pass(key, rank) { return near().reduce(function (p, f) { return p.then(function () { if (dead || (f.rank || 0) >= rank) return; return pic(f[key]).then(function (i) { f.pic = i; f.rank = rank; wake(); }, function () {}); }); }, Promise.resolve()); }
    function put(f, al) { if (!f.pic) return; var W = cv.width, H = cv.height, w = f.pic.naturalWidth, h = f.pic.naturalHeight, r = document.fullscreenElement ? Math.min(W / w, H / h) : Math.max(W / w, H / h); x.globalAlpha = al; x.drawImage(f.pic, (W - w * r) / 2, (H - h * r) / 2, w * r, h * r); }
    function draw() { var d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d); if (!W) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } var best = 360, lo = list[0], hi = list[0]; list.forEach(function (p, i) { var g = ((a - p.a) % 360 + 360) % 360; if (g < best) { best = g; lo = p; hi = list[(i + 1) % n]; } }); var gap = ((hi.a - lo.a) % 360 + 360) % 360 || 360, t = best / gap; t = gap > 30 ? (t < .5 ? 0 : 1) : Math.max(0, Math.min(1, (t - .32) / .36)); t = t * t * (3 - 2 * t); x.globalAlpha = 1; x.clearRect(0, 0, W, H); put(!lo.pic ? hi : lo, 1); if (t > 0) put(hi, t); x.globalAlpha = 1; }
    function tick() { raf = 0; if (dead) return; if (!down) { if (Math.abs(v) > .05) { a += v; v *= .945; dirty = true; } else { v = 0; var m = near()[0], e = wrap(m.a - a); if (Math.abs(e) > .15) { a += calm ? e : e * .16; dirty = true; } } } if (dirty) { dirty = false; draw(); raf = requestAnimationFrame(tick); } }
    function wake() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
    cv.onpointerdown = function (e) { down = { x: e.clientX, t: e.timeStamp }; v = 0; hush(); try { cv.setPointerCapture(e.pointerId); } catch (_) {} };
    cv.onpointermove = function (e) { if (!down) return; var dx = (e.clientX - down.x) * -190 / cv.clientWidth, dt = Math.max(1, e.timeStamp - down.t); a += dx; v = v * .6 + dx / dt * 6.4; down = { x: e.clientX, t: e.timeStamp }; wake(); };
    cv.onpointerup = cv.onpointercancel = function (e) { if (!down) return; if (e.timeStamp - down.t > 90 || calm) v = 0; v = Math.max(-16, Math.min(16, v)); down = null; wake(); };
    cv.onkeydown = function (e) { var q = { ArrowLeft: -22.5, ArrowRight: 22.5 }[e.key]; if (q) { e.preventDefault(); hush(); a = Math.round((a + q) / 22.5) * 22.5; wake(); } };
    var ro = new ResizeObserver(wake); ro.observe(cv); pass('s', 1).then(function () { return pass('b', 2); }).then(function () { if (cv.clientWidth * (window.devicePixelRatio || 1) > 1300) return pass('f', 3); });
    return function () { dead = true; ro.disconnect(); cancelAnimationFrame(raf); };
  }
  function pano(cv, o, hush, fail) {
    var g = cv.getContext('webgl'), s = { yaw: +o.yaw || 0, pitch: +o.pitch || 0, fov: +o.fov || 1.35 }, dead = false, ro; if (!g) { fail(); return function () {}; }
    pic(o.u).then(function (img) {
      if (dead) return; function sh(t, q) { var r = g.createShader(t); g.shaderSource(r, q); g.compileShader(r); return r; } var p = g.createProgram();
      g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}'));
      g.attachShader(p, sh(g.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform sampler2D t;uniform vec4 c;void main(){vec3 d=normalize(vec3(v.x*c.z*c.w,v.y*c.z,1.));float a=sin(c.y),b=cos(c.y);d=vec3(d.x,d.y*b+d.z*a,d.z*b-d.y*a);float l=atan(d.x,d.z)+c.x;gl_FragColor=texture2D(t,vec2(fract(l/6.2831853+.5),.5-asin(clamp(d.y,-1.,1.))/3.1415927));}'));
      g.linkProgram(p); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); var loc = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(loc); g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      var c = document.createElement('canvas'); c.width = Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE), img.naturalWidth); c.height = c.width / 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c);
      [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]].forEach(function (k) { g.texParameteri(g.TEXTURE_2D, k[0], k[1]); });
      var u = g.getUniformLocation(p, 'c'), pts = new Map(), gap = 0, vx = 0, vy = 0, raf = 0, last = 0;
      function draw() { raf = 0; if (dead) return; if (!pts.size && (Math.abs(vx) > .0004 || Math.abs(vy) > .0004)) { s.yaw += vx; s.pitch += vy; vx *= .93; vy *= .93; wake(); } s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch)); s.fov = Math.max(.6, Math.min(1.8, s.fov)); var d = Math.min(2, window.devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d); if (!W) return; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } g.viewport(0, 0, W, H); g.uniform4f(u, s.yaw, s.pitch, Math.tan(s.fov / 2), W / H); g.drawArrays(g.TRIANGLES, 0, 3); }
      function wake() { if (!raf) raf = requestAnimationFrame(draw); }
      cv.onpointerdown = function (e) { hush(); pts.set(e.pointerId, [e.clientX, e.clientY]); vx = vy = gap = 0; try { cv.setPointerCapture(e.pointerId); } catch (_) {} };
      cv.onpointermove = function (e) { var q = pts.get(e.pointerId); if (!q) return; var k = s.fov / cv.clientHeight; if (pts.size === 1) { vx = -(e.clientX - q[0]) * k; vy = (e.clientY - q[1]) * k; s.yaw += vx; s.pitch += vy; last = e.timeStamp; } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { var r = Array.from(pts.values()), m = Math.hypot(r[0][0] - r[1][0], r[0][1] - r[1][1]); if (gap) s.fov *= gap / m; gap = m; } wake(); };
      cv.onpointerup = cv.onpointercancel = function (e) { pts.delete(e.pointerId); gap = 0; if (calm || e.timeStamp - last > 90) vx = vy = 0; wake(); };
      cv.onkeydown = function (e) { var m = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (m) { e.preventDefault(); hush(); s.yaw += m[0]; s.pitch += m[1]; wake(); } };
      ro = new ResizeObserver(wake); ro.observe(cv); wake();
    }, fail);
    return function () { dead = true; if (ro) ro.disconnect(); var e = g.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); };
  }
  function start(el) {
    var d; try { d = JSON.parse(el.getAttribute('data-oim3d')); } catch (_) { return; } if (el.oim3d) return; el.oim3d = 1; var stop = null, box = document.createElement('div'), row = document.createElement('div'); box.className = 'oim3d-box'; row.className = 'oim3d-row'; el.append(box, row);
    var tabs = []; if (d.spin.length) tabs.push(['Exterior 360', 'spin', 'Drag to spin']); if (d.pano) tabs.push(['Interior 360', 'pano', 'Drag to look around']);
    function show(t) { if (stop) stop(); box.textContent = ''; var cv = document.createElement('canvas'), tip = document.createElement('div'); cv.tabIndex = 0; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', d.name + ', ' + t[0] + '. ' + t[2] + ', or use the arrow keys'); tip.className = 'oim3d-tip'; tip.textContent = t[2]; box.append(cv, tip); function hush() { tip.style.opacity = 0; } if (t[1] === 'pano') { cv.setAttribute('data-pano', ''); stop = pano(cv, d.pano, hush, function () { tip.textContent = 'This view didn\'t load'; }); } else stop = spin(cv, d.spin, hush); row.querySelectorAll('[data-t]').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-t') === t[1]); }); }
    if (tabs.length > 1) tabs.forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t[0]; b.setAttribute('data-t', t[1]); b.onclick = function () { show(t); }; row.append(b); });
    if (el.requestFullscreen) { var f = document.createElement('button'); f.type = 'button'; f.textContent = 'Full screen'; f.onclick = function () { document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen().catch(function () {}); }; el.addEventListener('fullscreenchange', function () { f.textContent = document.fullscreenElement ? 'Close full screen' : 'Full screen'; }); row.append(f); }
    show(tabs[0]);
  }
  function lift(el) { // some themes print this under the reviews. Bring it up to just below the photos and price
    if (!el.hasAttribute('data-auto')) return; var t = document.querySelector('.woocommerce-tabs, .wp-block-woocommerce-product-details, #reviews, .related.products'); if (!t) return; while (t.parentElement && !t.parentElement.contains(el)) t = t.parentElement; if (t.contains(el)) return; if (t.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) t.before(el);
  }
  function all() { var els = document.querySelectorAll('[data-oim3d]'); els.forEach(lift); if (!window.IntersectionObserver) return els.forEach(start); var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); start(e.target); } }); }, { rootMargin: '400px' }); els.forEach(function (e) { io.observe(e); }); }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', all) : all();
})();
