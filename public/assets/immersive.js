import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const root = document.documentElement;

/* ---------- GPU-friendly, rAF-throttled 3D card tilt ---------- */
// Note: #photo-orbit already has its own 3D tilt in index.html, and .glass-fx already has specular sheen.
if (!reduce && matchMedia('(hover: hover)').matches) {
  const els = document.querySelectorAll('.glass-fx, .proj, .svc');
  let activeEl = null, activeRect = null, px = 0.5, py = 0.5, tiltRaf = 0;

  const invalidateRect = () => { activeRect = null; };
  addEventListener('scroll', invalidateRect, { passive: true });
  addEventListener('resize', invalidateRect, { passive: true });

  const applyTilt = () => {
    tiltRaf = 0;
    if (!activeEl || root.classList.contains('calm')) return;
    const rx = (0.5 - py) * 5.5;
    const ry = (px - 0.5) * 7.0;
    activeEl.style.transform = `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translate3d(0,-3px,0)`;
  };

  els.forEach(el => {
    el.classList.add('tilt3d');
    el.addEventListener('pointerenter', () => {
      if (root.classList.contains('calm')) return;
      activeEl = el;
      activeRect = el.getBoundingClientRect();
      el.classList.remove('tilt-leave');
      el.classList.add('tilting');
    }, { passive: true });

    el.addEventListener('pointermove', e => {
      if (activeEl !== el || root.classList.contains('calm')) return;
      if (!activeRect) activeRect = el.getBoundingClientRect();
      px = (e.clientX - activeRect.left) / activeRect.width;
      py = (e.clientY - activeRect.top) / activeRect.height;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(applyTilt);
    }, { passive: true });

    el.addEventListener('pointerleave', () => {
      if (activeEl === el) {
        activeEl = null;
        activeRect = null;
      }
      el.classList.remove('tilting');
      el.classList.add('tilt-leave');
      el.style.transform = '';
    }, { passive: true });
  });
}

/* ---------- Deterministic RNG ---------- */
function mulberry32(seed) {
  return function () {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Realistic blackbody stellar hues (O/B blue-white -> M soft amber)
const SPECTRAL = [
  { hex: 0xaed0ff, w: 0.14 },
  { hex: 0xd6e6ff, w: 0.18 },
  { hex: 0xffffff, w: 0.30 },
  { hex: 0xfff5dc, w: 0.18 },
  { hex: 0xffdba0, w: 0.13 },
  { hex: 0xffc288, w: 0.07 }
];

function pickSpectralColor(rng) {
  const r = rng();
  let acc = 0;
  for (const s of SPECTRAL) {
    acc += s.w;
    if (r <= acc) return new THREE.Color(s.hex);
  }
  return new THREE.Color(0xffffff);
}

/* ---------- Lightweight WebGL Sparkling Starfield ---------- */
if (!reduce) {
  try {
    const canvas = document.createElement('canvas');
    canvas.id = 'scene3d';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);

    // antialias: false + capped DPR avoids heavy Retina overdraw behind backdrop-filter cards
    const getDpr = () => Math.min(devicePixelRatio || 1, 1.25);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(getDpr());

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 220);

    /* --- Layer 1: Pinpoint twinkling stars --- */
    function buildPinpointStars(count, seed) {
      const rng = mulberry32(seed);
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const speeds = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const inBand = rng() < 0.38;
        let x, y, z;
        if (inBand) {
          const t = (rng() - 0.5) * 86;
          const spread = (rng() + rng() + rng() - 1.5) * 14;
          x = t;
          y = t * 0.42 + spread;
          z = 16 - rng() * 165;
        } else {
          const a = rng() * Math.PI * 2;
          const rad = 3 + Math.pow(rng(), 0.78) * 48;
          x = Math.cos(a) * rad;
          y = Math.sin(a) * rad * 0.74;
          z = 18 - rng() * 165;
        }
        pos.set([x, y, z], i * 3);

        const c = pickSpectralColor(rng);
        const brightness = 0.38 + Math.pow(rng(), 1.6) * 0.62;
        col.set([c.r * brightness, c.g * brightness, c.b * brightness], i * 3);

        sizes[i] = 1.6 + Math.pow(rng(), 2.6) * 4.0;
        phases[i] = rng() * Math.PI * 2;
        speeds[i] = 0.7 + rng() * 2.6;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: getDpr() }
        },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;
          attribute float aSpeed;
          uniform float uTime;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float dist = max(-mv.z, 1.0);

            float tw = 0.72 + 0.28 * (0.65 * sin(uTime * aSpeed + aPhase) + 0.35 * sin(uTime * aSpeed * 1.73 + aPhase * 2.1));
            float depthFade = smoothstep(170.0, 20.0, dist) * smoothstep(1.2, 6.0, dist);

            vColor = aColor;
            vAlpha = clamp(tw, 0.25, 1.15) * depthFade;

            gl_PointSize = clamp(aSize * uPixelRatio * (50.0 / dist), 1.0, 10.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec2 p = gl_PointCoord - 0.5;
            float d2 = dot(p, p);
            if (d2 > 0.25) discard;

            float core = exp(-d2 * 48.0);
            float halo = exp(-d2 * 11.0) * 0.4;
            vec3 col = mix(vColor, vec3(1.0), core * 0.55);
            gl_FragColor = vec4(col, clamp((core + halo) * vAlpha, 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });

      return { points: new THREE.Points(geo, mat), material: mat };
    }

    /* --- Layer 2: Sparkling "bling bling" stars with optical diffraction spikes --- */
    function buildBlingStars(count, seed) {
      const rng = mulberry32(seed);
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const speeds = new Float32Array(count);
      const angles = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const a = rng() * Math.PI * 2;
        const rad = 3.2 + Math.pow(rng(), 0.7) * 30;
        pos.set([Math.cos(a) * rad, Math.sin(a) * rad * 0.68, 10 - rng() * 140], i * 3);

        const c = pickSpectralColor(rng);
        col.set([c.r, c.g, c.b], i * 3);

        sizes[i] = 16 + Math.pow(rng(), 1.9) * 30;
        phases[i] = rng() * Math.PI * 2;
        speeds[i] = 0.8 + rng() * 2.2;
        angles[i] = (rng() - 0.5) * 0.35;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
      geo.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: getDpr() }
        },
        vertexShader: `
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;
          attribute float aSpeed;
          attribute float aAngle;
          uniform float uTime;
          uniform float uPixelRatio;
          varying vec3 vColor;
          varying float vGlint;
          varying float vAngle;
          varying float vDepthFade;

          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            float dist = max(-mv.z, 1.0);

            float breath = 0.72 + 0.28 * sin(uTime * aSpeed + aPhase);
            float spikePulse = pow(max(0.0, sin(uTime * aSpeed * 0.65 + aPhase * 1.9)), 6.0);
            vGlint = clamp(breath + spikePulse * 0.65, 0.3, 1.45);
            vColor = aColor;
            vAngle = aAngle;
            vDepthFade = smoothstep(155.0, 20.0, dist) * smoothstep(2.0, 7.5, dist);

            gl_PointSize = clamp(aSize * uPixelRatio * (32.0 / dist) * (0.86 + 0.2 * vGlint), 6.0, 72.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          varying vec3 vColor;
          varying float vGlint;
          varying float vAngle;
          varying float vDepthFade;

          void main() {
            vec2 p = gl_PointCoord - 0.5;
            float d2 = dot(p, p);
            if (d2 > 0.25) discard;

            float ca = cos(vAngle), sa = sin(vAngle);
            vec2 q = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

            float core = exp(-d2 * 190.0);
            float halo = exp(-d2 * 24.0) * 0.34;

            float sx = exp(-abs(q.y) * 86.0) * exp(-abs(q.x) * 6.2);
            float sy = exp(-abs(q.x) * 86.0) * exp(-abs(q.y) * 6.2);
            float spikes = (sx + sy) * (0.58 + 0.42 * min(vGlint, 1.2));

            vec2 r = vec2(q.x * 0.7071 - q.y * 0.7071, q.x * 0.7071 + q.y * 0.7071);
            float dx = exp(-abs(r.y) * 105.0) * exp(-abs(r.x) * 11.5);
            float dy = exp(-abs(r.x) * 105.0) * exp(-abs(r.y) * 11.5);
            float diag = (dx + dy) * 0.34 * max(0.0, vGlint - 0.35);

            float edge = smoothstep(0.25, 0.13, d2);
            float light = (core * 1.15 + halo + spikes * 0.78 + diag) * vGlint * vDepthFade * edge;

            vec3 tint = mix(vColor, vec3(1.0), clamp(core * 0.92 + spikes * 0.25, 0.0, 1.0));
            gl_FragColor = vec4(tint * (0.95 + 0.25 * core), clamp(light, 0.0, 1.0));
          }
        `,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      });

      return { points: new THREE.Points(geo, mat), material: mat };
    }

    const pinpoint = buildPinpointStars(1600, 101);
    scene.add(pinpoint.points);

    const bling = buildBlingStars(95, 202);
    scene.add(bling.points);

    /* --- Layer 3: Occasional subtle shooting stars --- */
    const meteors = [];
    const meteorRng = mulberry32(303);
    function spawnMeteor(cameraZ) {
      const startX = (meteorRng() - 0.5) * 44;
      const startY = 8 + meteorRng() * 14;
      const startZ = cameraZ - 28 - meteorRng() * 42;
      const dir = new THREE.Vector3(
        (meteorRng() > 0.5 ? 1 : -1) * (0.85 + meteorRng() * 0.35),
        -(0.45 + meteorRng() * 0.3),
        (meteorRng() - 0.5) * 0.2
      ).normalize();
      const len = 5 + meteorRng() * 5;
      const positions = new Float32Array([0, 0, 0, -dir.x * len, -dir.y * len, -dir.z * len]);
      const colors = new Float32Array([1, 1, 1, 0.55, 0.75, 1]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const line = new THREE.Line(geo, mat);
      line.position.set(startX, startY, startZ);
      scene.add(line);
      meteors.push({ line, mat, geo, dir, speed: 32 + meteorRng() * 18, life: 0, maxLife: 0.75 + meteorRng() * 0.45 });
    }

    function resize() {
      const w = innerWidth, h = innerHeight;
      const nextDpr = getDpr();
      renderer.setPixelRatio(nextDpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      pinpoint.material.uniforms.uPixelRatio.value = nextDpr;
      bling.material.uniforms.uPixelRatio.value = nextDpr;
    }
    addEventListener('resize', resize);
    resize();

    let mx = 0, my = 0, tmx = 0, tmy = 0, prog = 0, tprog = 0;
    let nextMeteor = 2.8, running = false;
    addEventListener('pointermove', e => {
      tmx = e.clientX / innerWidth - 0.5;
      tmy = e.clientY / innerHeight - 0.5;
    }, { passive: true });
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      tprog = max > 0 ? scrollY / max : 0;
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const shouldRun = () => !document.hidden && !root.classList.contains('stargazing') && !root.classList.contains('calm');
    const clock = new THREE.Clock();

    function startIfNeeded() {
      if (!running && shouldRun()) {
        running = true;
        clock.getDelta();
        requestAnimationFrame(loop);
      }
    }

    document.addEventListener('visibilitychange', startIfNeeded);
    new MutationObserver(startIfNeeded).observe(root, { attributes: true, attributeFilter: ['class'] });

    function loop() {
      if (!shouldRun()) {
        running = false;
        return;
      }
      requestAnimationFrame(loop);

      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;

      prog += (tprog - prog) * 0.06;
      mx += (tmx - mx) * 0.05;
      my += (tmy - my) * 0.05;

      const z = 12 - prog * 96;
      camera.position.set(mx * 2.8, -my * 1.6 + Math.sin(prog * 10) * 0.3, z);
      camera.rotation.set(-my * 0.09, -mx * 0.14, Math.sin(prog * 8) * 0.02 - mx * 0.025);

      pinpoint.material.uniforms.uTime.value = t;
      bling.material.uniforms.uTime.value = t;
      pinpoint.points.rotation.z = t * 0.004;
      bling.points.rotation.z = t * 0.0045;

      if (t >= nextMeteor) {
        spawnMeteor(z);
        nextMeteor = t + 3.5 + meteorRng() * 5.0;
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.life += dt;
        m.line.position.addScaledVector(m.dir, m.speed * dt);
        const u = m.life / m.maxLife;
        m.mat.opacity = u < 0.2 ? (u / 0.2) * 0.85 : Math.max(0, (1 - (u - 0.2) / 0.8) * 0.85);
        if (m.life >= m.maxLife) {
          scene.remove(m.line);
          m.geo.dispose();
          m.mat.dispose();
          meteors.splice(i, 1);
        }
      }

      renderer.render(scene, camera);
    }

    startIfNeeded();
    requestAnimationFrame(() => canvas.classList.add('ready'));
  } catch (err) {
    console.warn('3D scene disabled:', err);
  }
}
