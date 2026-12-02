/* ============================================================================
   Universal Client — фоновая 3D-планета (Three.js)
   ----------------------------------------------------------------------------
   Полностью повторяет планету из лаунчера (PlanetView.java):
     • гладкая сфера (не кубы) с процедурной текстурой материков/океанов;
     • отдельная сфера облаков с альфа-текстурой, вращается быстрее;
     • наклон −14° по Z, тёплый точечный свет + синий ambient;
     • мягкое кольцо-свечение #5aa9ff вокруг планеты;
     • прозрачный фон — сквозь canvas виден фон сайта.
   Если WebGL/Three.js недоступны — молча выходим (остаётся CSS-фолбек).
   ========================================================================== */

(() => {
  "use strict";

  const mount = document.querySelector(".planet-mount");
  const THREE = window.THREE;
  if (!mount || !THREE || typeof THREE.WebGLRenderer !== "function") return;

  /* ----------------------------- параметры ------------------------------- */

  const TW = 512;               // ширина текстуры (как в лаунчере)
  const TH = 256;               // высота текстуры
  const LAND_PERIOD = 80;       // секунд на оборот материков
  const CLOUD_PERIOD = 62;      // секунд на оборот облаков
  const TILT_Z = -14 * Math.PI / 180;
  const FOV = 34;

  /* --------------------------- шум (порт из Java) ------------------------ */

  const frac = (v) => v - Math.floor(v);

  function h(x, y, z) {
    return frac(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);
  }

  const lerp = (a, b, t) => a + (b - a) * t;

  function vn(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const w = zf * zf * (3 - 2 * zf);
    return lerp(
      lerp(
        lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u),
        lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u),
        v
      ),
      lerp(
        lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u),
        lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u),
        v
      ),
      w
    );
  }

  function fbm(x, y, z) {
    let a = 0.5, f = 1, s = 0;
    for (let i = 0; i < 5; i++) {
      s += a * vn(x * f, y * f, z * f);
      f *= 2;
      a *= 0.5;
    }
    return s;
  }

  /* --------------------------- генерация текстур ------------------------- */

  function makeCanvas(w, hgt) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = hgt;
    return c;
  }

  /** Материки: океан → побережье → зелень → горы → снег (порт landPixel). */
  function buildLandTexture() {
    const canvas = makeCanvas(TW, TH);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(TW, TH);
    const d = img.data;

    for (let j = 0; j < TH; j++) {
      const lat = (0.5 - (j + 0.5) / TH) * Math.PI;
      const cl = Math.cos(lat);
      const y = Math.sin(lat);

      for (let i = 0; i < TW; i++) {
        const lon = ((i + 0.5) / TW) * Math.PI * 2;
        const x = cl * Math.cos(lon);
        const z = cl * Math.sin(lon);

        const e = fbm(x * 1.7 + 9, y * 1.7 + 4, z * 1.7 + 1);
        const m = fbm(x * 3 + 30, y * 3 + 7, z * 3 + 50);
        const f = 1 + (h(x * 977, y * 977, z * 977) - 0.5) * 0.12;
        const ay = Math.abs(y);

        let r, g, b;
        if (e < 0.45) {
          const dd = (0.45 - e) / 0.45;
          if (dd > 0.3) { r = 30; g = 56; b = 150; }
          else if (dd > 0.1) { r = 44; g = 82; b = 186; }
          else { r = 66; g = 122; b = 214; }
        } else if (e < 0.475) {
          r = 222; g = 208; b = 150;
        } else if (ay > 0.8 || (e > 0.68 && ay > 0.45)) {
          r = 240; g = 246; b = 250;
        } else if (e > 0.63) {
          r = 124; g = 124; b = 130;
        } else if (m > 0.56) {
          r = 52; g = 112; b = 40;
        } else if (m > 0.42) {
          r = 84; g = 148; b = 54;
        } else {
          r = 112; g = 170; b = 64;
        }
        if (ay > 0.9) { r = 236; g = 244; b = 250; }

        const k = (j * TW + i) * 4;
        d[k] = Math.min(255, r * f);
        d[k + 1] = Math.min(255, g * f);
        d[k + 2] = Math.min(255, b * f);
        d[k + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /** Облака: белые пятна с прозрачностью (порт cloudPixel). */
  function buildCloudTexture() {
    const canvas = makeCanvas(TW, TH);
    const ctx = canvas.getContext("2d");
    const img = ctx.createImageData(TW, TH);
    const d = img.data;

    for (let j = 0; j < TH; j++) {
      const lat = (0.5 - (j + 0.5) / TH) * Math.PI;
      const cl = Math.cos(lat);
      const y = Math.sin(lat);

      for (let i = 0; i < TW; i++) {
        const lon = ((i + 0.5) / TW) * Math.PI * 2;
        const x = cl * Math.cos(lon);
        const z = cl * Math.sin(lon);

        const n = fbm(x * 2.6 + 80, y * 3.4 + 20, z * 2.6 + 5);
        const k = (j * TW + i) * 4;
        d[k] = 255;
        d[k + 1] = 255;
        d[k + 2] = 255;
        d[k + 3] = n > 0.56 ? (n > 0.62 ? 235 : 170) : 0;
      }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /** Радиальное кольцо-свечение (аналог RadialGradient из лаунчера). */
  function buildGlowTexture() {
    const size = 256;
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(90,169,255,0)");
    g.addColorStop(0.80, "rgba(90,169,255,0)");
    g.addColorStop(0.87, "rgba(90,169,255,0.30)");
    g.addColorStop(1, "rgba(90,169,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return canvas;
  }

  /* ------------------------------ сцена ---------------------------------- */

  document.body.classList.add("planet-3d");

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, 5.2);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  mount.appendChild(renderer.domElement);

  /* группа планеты: наклон + позиция на экране */
  const planet = new THREE.Group();
  scene.add(planet);

  const tilt = new THREE.Group();
  tilt.rotation.z = TILT_Z;
  planet.add(tilt);

  /* сферы */
  const landTex = new THREE.CanvasTexture(buildLandTexture());
  landTex.wrapS = THREE.RepeatWrapping;
  landTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const cloudTex = new THREE.CanvasTexture(buildCloudTexture());
  cloudTex.wrapS = THREE.RepeatWrapping;

  const landMat = new THREE.MeshPhongMaterial({
    map: landTex,
    color: 0xffffff,
    specular: 0x0a1a33,
    shininess: 8,
  });

  const cloudMat = new THREE.MeshPhongMaterial({
    map: cloudTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    shininess: 0,
  });

  const land = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 48), landMat);
  const clouds = new THREE.Mesh(new THREE.SphereGeometry(1.025, 72, 48), cloudMat);
  tilt.add(land, clouds);

  /* атмосферное свечение-оболочка (френель) */
  const atmosphereMat = new THREE.ShaderMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
    uniforms: { uColor: { value: new THREE.Color(0x5aa9ff) } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = 1.0 - abs(dot(vNormal, vView));
        float a = pow(rim, 3.0) * 0.55;
        gl_FragColor = vec4(uColor, a);
      }
    `,
  });
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.08, 64, 48), atmosphereMat);
  tilt.add(atmosphere);

  /* кольцо-свечение позади планеты */
  const glowTex = new THREE.CanvasTexture(buildGlowTexture());
  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x5aa9ff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    })
  );
  glow.scale.set(2.32, 2.32, 1);
  planet.add(glow);

  /* свет — как в лаунчере */
  const sun = new THREE.PointLight(0xfff1dc, 1.9, 40, 1.5);
  sun.position.set(-3.6, 2.6, 3.4);
  scene.add(sun);

  const ambient = new THREE.AmbientLight(0x2a3f7a, 0.55);
  scene.add(ambient);

  /* холодный контровой свет для объёма */
  const rim = new THREE.DirectionalLight(0x6fb4ff, 0.4);
  rim.position.set(2.5, -1.2, -3);
  scene.add(rim);

  /* ------------------------------ анимация ------------------------------- */

  const LAND_SPEED = (Math.PI * 2) / LAND_PERIOD;
  const CLOUD_SPEED = (Math.PI * 2) / CLOUD_PERIOD;

  const clock = new THREE.Clock();
  let running = true;

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.06);
    land.rotation.y += dt * LAND_SPEED;
    clouds.rotation.y += dt * CLOUD_SPEED;
    renderer.render(scene, camera);
  }

  renderer.setAnimationLoop(() => { if (running) frame(); });

  /* ------------------------------ адаптив -------------------------------- */

  function layout() {
    const w = Math.max(1, mount.clientWidth);
    const h = Math.max(1, mount.clientHeight);
    const aspect = w / h;

    /* доля высоты экрана, которую занимает планета */
    const frac = w < 720 ? 1.0 : w < 1100 ? 0.95 : 0.92;

    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    /* дистанция камеры под нужный размер */
    const d = 1 / (frac * Math.tan((FOV * Math.PI) / 360));
    camera.position.z = d;

    const visibleH = 2 * d * Math.tan((FOV * Math.PI) / 360);
    const visibleW = visibleH * aspect;

    if (w < 900) {
      /* мобильные/планшеты — по центру */
      planet.position.set(0, -visibleH * 0.02, 0);
    } else {
      /* десктоп — справа, как на главном экране лаунчера */
      planet.position.set(visibleW * 0.30, -visibleH * 0.05, 0);
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (!running) renderer.render(scene, camera); // reduced-motion: перерисовать после ресайза
  }

  layout();

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(layout).observe(mount);
  }
  window.addEventListener("resize", layout);

  /* пауза, когда вкладка не видна — экономим батарею */
  document.addEventListener("visibilitychange", () => {
    running = document.visibilityState === "visible";
    if (running) clock.getDelta(); // сбрасываем накопленное время
  });

  /* уважаем prefers-reduced-motion: планета стоит, но остаётся красивой */
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    running = false;
    renderer.render(scene, camera);
  }
})();
