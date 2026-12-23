// Look-around viewer for the interior 360 photo (plain WebGL, no library).
export function pano(cv, img, view, moved) {
  const g = cv.getContext('webgl', { preserveDrawingBuffer: true }); if (!g) return null;
  const sh = (t, s) => { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); return o; }, p = g.createProgram();
  g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=a;gl_Position=vec4(a,0.,1.);}'));
  g.attachShader(p, sh(g.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform sampler2D t;uniform vec4 c;void main(){vec3 d=normalize(vec3(v.x*c.z*c.w,v.y*c.z,1.));float a=sin(c.y),b=cos(c.y);d=vec3(d.x,d.y*b+d.z*a,d.z*b-d.y*a);float l=atan(d.x,d.z)+c.x;gl_FragColor=texture2D(t,vec2(fract(l/6.2831853+.5),.5-asin(clamp(d.y,-1.,1.))/3.1415927));}'));
  g.linkProgram(p); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'a'); g.vertexAttribPointer(g.getAttribLocation(p, 'a'), 2, g.FLOAT, false, 0, 0);
  const max = Math.min(4096, g.getParameter(g.MAX_TEXTURE_SIZE)), c = document.createElement('canvas'); c.width = Math.min(max, img.naturalWidth); c.height = c.width / 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, c); for (const [k, q] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, q);
  const u = g.getUniformLocation(p, 'c'), s = { yaw: 0, pitch: 0, fov: 1.35, ...view }, pts = new Map(); let gap = 0;
  const draw = () => { const d = Math.min(2, devicePixelRatio || 1), W = Math.round(cv.clientWidth * d), H = Math.round(cv.clientHeight * d); if (!W) return; cv.width = W; cv.height = H; g.viewport(0, 0, W, H); g.uniform4f(u, s.yaw, s.pitch, Math.tan(s.fov / 2), W / H); g.drawArrays(g.TRIANGLES, 0, 3); };
  const ro = new ResizeObserver(draw); ro.observe(cv);
  const lim = () => { s.pitch = Math.max(-1.35, Math.min(1.35, s.pitch)); s.fov = Math.max(.6, Math.min(1.8, s.fov)); draw(); moved?.({ ...s }); };
  cv.onpointerdown = e => { pts.set(e.pointerId, [e.clientX, e.clientY]); try { cv.setPointerCapture(e.pointerId); } catch {} gap = 0; };
  cv.onpointermove = e => { const o = pts.get(e.pointerId); if (!o) return; const k = s.fov / cv.clientHeight; if (pts.size === 1) { s.yaw -= (e.clientX - o[0]) * k; s.pitch += (e.clientY - o[1]) * k; } pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()], q = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) s.fov *= gap / q; gap = q; } lim(); };
  cv.onpointerup = cv.onpointercancel = e => { pts.delete(e.pointerId); gap = 0; };
  cv.tabIndex = 0; cv.onkeydown = e => { const m = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .1], ArrowDown: [0, -.1] }[e.key]; if (m) { e.preventDefault(); s.yaw += m[0]; s.pitch += m[1]; lim(); } };
  draw(); return { get: () => ({ yaw: s.yaw, pitch: s.pitch, fov: s.fov }), stop: () => { ro.disconnect(); g.getExtension('WEBGL_lose_context')?.loseContext(); } };
}
