// Bugün şeridi: hava durumu camın arkasından görünür. Sahne yerleşim değişince bir kez çizilir; yalnız bir damla kayarken o damlanın çevresi yeniden çizilir.
// Damla, kırağı ve buğu izi; yazı, halka ve simgelerin ekrandaki gerçek yerlerine girmez.
window.VitalArcGlass = (() => {
  // d: soldan sağa zemin · b: bulanık ışıklar [renk, x, y, yarıçap] · s: üstteki perde (366 × 250 taslak ölçüsünde)
  const DARK = {
    rain: { d: ["#1d4a4c","#0b2a31","#29555a","#0f3138"], b: [["#7fb7a4",30,40,70],["#04161c",130,120,60],["#8fa8a8",215,60,60],["#0c7277",300,200,60],["#04151b",330,50,45]], s: .44 },
    storm: { d: ["#152a39","#0a1822","#1d3444","#0b1a25"], b: [["#050d14",90,30,80],["#22394a",200,40,60],["#8fb2cc",306,222,44],["#3d5d76",300,205,75]], s: .42 },
    nrain: { d: ["#0c1a2c","#081220","#10213a","#0a1626"], b: [["#1c3560",200,60,70]], s: .28, bokeh: 1 },
    snow: { d: ["#24415a","#1b3349","#2f5069","#28485f"], b: [["#668aa2",300,235,80],["#5a7d95",60,240,80],["#152a3d",180,70,80]], s: .38 },
    fog: { d: ["#2f434b","#26383f","#364a52","#2c4048"], b: [["#4d646b",60,225,90],["#1d3038",250,80,70],["#526a71",320,235,70]], s: .3 },
    wind: { d: ["#1f4450","#17333f","#2a5460","#1d3f4b"], b: [["#5f8f94",70,225,80],["#123039",200,70,80],["#7da3a2",320,225,60]], s: .38 },
    cloudy: { d: ["#223846","#1a2c39","#2b4352","#203542"], b: [["#7890a0",80,232,60],["#8ea5b2",150,244,50],["#647f8f",260,225,65],["#10202b",190,60,80],["#7d96a4",330,240,50]], s: .36 },
    clear: { d: ["#1c4d61","#17394b","#2a6a7a","#1f5264"], b: [["#4fa39f",90,235,80],["#123446",150,60,90]], s: .34, sun: ["#f0bd6c","#fbe3b0"] },
    night: { d: ["#0d1b30","#0a1424","#14284a","#0c1a2e"], b: [["#5f7cc0",330,226,42],["#1d3a63",90,235,90]], s: .22 }
  };
  const LIGHT = {
    rain: { d: ["#dcebea","#c3d9da","#e2edec","#c9dedd"], b: [["#f6fbf8",30,40,70],["#9dbfc1",130,130,55],["#eef4f3",215,60,60],["#7fb9b6",300,225,50],["#a9c4c7",340,60,40]], s: .34 },
    storm: { d: ["#cbd8df","#b3c5cf","#d5dfe5","#b9c9d2"], b: [["#8fa6b4",90,150,60],["#e6edf1",215,50,60],["#ffffff",306,225,46],["#9db3c0",340,60,45]], s: .4 },
    snow: { d: ["#e4eef5","#d3e3ed","#eaf2f7","#dbe8f0"], b: [["#ffffff",300,220,80],["#b7cfdf",60,215,70],["#c6d9e6",180,70,70]], s: .25 },
    fog: { d: ["#d3dee1","#c6d3d7","#dbe4e6","#ccd8dc"], b: [["#ffffff",60,215,90],["#b4c5ca",250,90,70],["#f4f8f8",320,220,70]], s: .3 },
    wind: { d: ["#d8e9ea","#c6dcde","#e1eeee","#cfe2e3"], b: [["#ffffff",70,225,80],["#aecbce",200,90,70],["#a4cbca",320,230,55]], s: .3 },
    cloudy: { d: ["#dde7ed","#ccd9e1","#e4ecf0","#d3dfe6"], b: [["#ffffff",80,225,60],["#b4c5d0",190,120,70],["#ffffff",260,235,65],["#bccbd5",335,60,45]], s: .25 },
    clear: { d: ["#d7ebf3","#c6e1ec","#e9f3f4","#dcecef"], b: [["#b0d9d6",90,235,80],["#cfe6ef",150,60,90]], s: .2, sun: ["#f6cd83","#fff3d3"] }
  };
  // Mevsim: t zemine karışan ton [koyu, açık] · g köşe ışıkları · wood dal · leaf yaprak/çiçek renkleri · carry havada süzülen
  const SEASON = {
    spring: { t: ["#33465a","#f1e2ea"], g: [["#6d4a63","#7c4f68"],["#f6cfdd","#d5e8c8"]], wood: ["#7d6263","#8d6f6a"], leaf: [["#e79ab7","#f4c3d3","#fbe3ea","#86b27a"],["#e58fae","#f0b0c6","#f7d3df","#86b471"]], carry: "petal" },
    summer: { t: ["#1f5546","#e6f1d2"], g: [["#5c7a35","#2f7355"],["#f6e6a4","#bfe0b0"]], wood: ["#4c5f45","#7d8a62"], leaf: [["#4f9a5a","#79b75a","#2f7a52","#a9cf6c"],["#5aa765","#86c06a","#3f8f5f","#b4d680"]], carry: "seed" },
    autumn: { t: ["#4b3a2e","#f4e3cc"], g: [["#8a5220","#7a3b22"],["#f3c98c","#eab79a"]], wood: ["#6d5342","#8a6a52"], leaf: [["#d98936","#e6ac4a","#b9562c","#c97128"],["#d5812c","#e3a53c","#b8502a","#c66a24"]], carry: "leaf" },
    winter: { t: ["#26405c","#dde9f4"], g: [["#4a6d90","#3f5f84"],["#ffffff","#c3d8ea"]], wood: ["#8296a8","#8c9fb0"], leaf: [["#dfeaf4"],["#ffffff"]], carry: "spark" }
  };
  // Kışın soğuğu ayrıdır: winter karlı · frost kırağılı, ince buzlu · bare ılık gün, çıplak kahverengi dal ve birkaç kuru yaprak
  SEASON.frost = { ...SEASON.winter, wood: ["#6f655d","#8f857c"] };
  SEASON.bare = { t: ["#2b3a47","#e6eaec"], g: [["#4a4f58","#4c463f"],["#f3efe8","#d3dbe0"]], wood: ["#75604f","#8b7564"], leaf: [["#8d6a48","#a27a4e","#6f5440"],["#a07c58","#b38a5c","#86674c"]], carry: "leaf" };
  // Özel gün: hava ve mevsimin üstüne tek dokunuş. g köşe ışıkları · sign bulanık simge · put [parçacık, sayı] · ink renkleri [koyu, açık]
  const DAY = {
    cumhuriyet: { g: [["#8a2230","#74202c"],["#f2b3b5","#efc4c0"]], sign: "flag", put: ["lamp", 9], ink: [["#ff7a78","#ffd2cb"],["#d8434b","#e88a83"]] },
    agustos30: { g: [["#8a2230","#7a4a1c"],["#f2b3b5","#f0d3a0"]], sign: "flag", put: ["lamp", 10], ink: [["#ffcf6e","#ff7a78"],["#c98a1c","#d8434b"]] },
    nisan23: { put: ["paper", 22], ink: [["#ff7b72","#ffd166","#5fd0b8","#7fb2ff","#f59ad0"],["#e0524a","#dd9f1a","#1f9c86","#3f78d6","#cf5fa6"]] },
    mayis19: { g: [["#7a3a1c","#7a2a24"],["#f6cba4","#f3b9ab"]], put: ["ember", 16], ink: [["#ffb45e","#ff8a5c","#ffe0a0"],["#d9731f","#cf4f2a","#d99a1e"]] },
    ramazan: { g: [["#5a4420","#3f3a5a"],["#f3e0b4","#d9d3ee"]], sign: "moon", lanterns: 4, string: true, put: ["lamp", 4], ink: [["#ffdf9c"],["#c9952c"]] },
    kurban: { g: [["#5a4420","#2f5040"],["#f3e0b4","#cfe6d6"]], sign: "moon", lanterns: 4, string: true, put: ["lamp", 4], ink: [["#ffdf9c"],["#c9952c"]] },
    yilbasi: { string: true, put: ["lamp", 18], twigs: true, ink: [["#ffc870","#ffdd9e","#ff9a7a","#ffc870"],["#d98d1f","#e0a83c","#cf5a3c","#d98d1f"]] },
    dogum_gunu: { g: [["#5f4a20","#5a3548"],["#f6e2ae","#f4cfdc"]], put: ["lamp", 14], ink: [["#ffd36e","#ffeab8"],["#c9921c","#ddb04a"]] },
    halloween: { g: [["#6a3a14","#43285c"],["#f5c99a","#d9c8ea"]], sign: "moon", put: ["ember", 10], ink: [["#ff9d45","#ffc17a"],["#d06f14","#b9541a"]] },
    kasim10: {}
  };
  // Mevsim tonunun zemine karışma payı; yazı okunurluğu dar olan havalarda azdır.
  const BLEND = { clear: .42, cloudy: .36, wind: .36, rain: .2, storm: .16, nrain: .14, night: .16, snow: .1, fog: .08 };
  const WET = ["rain", "nrain", "storm", "fog"];
  // Açık havada günün saati yalnız güneşin rengini değiştirir.
  const SUN_TINT = { morning: "#f2a58c", evening: "#ea8a4e" };
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let host, canvas, spec, key, frame, timer, lastFlash = 0, seed = 1;
  // Camdaki damlalar veridir: duran, büyüyen ve kayan damla aynı çizimle görünür. pane: damlasız sahne ve çizim bağlamı
  let beads = [], growing = [], runners = [], flecks = [], twigs = [], breeze = 0, pane, loop = 0, lastTick = 0, crowd = 0, heavy = 0;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const rgba = (hex, a) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join()},${a})`;

  const mix = (a, b, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");

  function glow(x, cx, cy, r, color, alpha) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    [[0, 1], [.3, .74], [.6, .27], [.82, .06], [1, 0]].forEach(([at, k]) => g.addColorStop(at, rgba(color, alpha * k)));
    x.fillStyle = g;
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
  }

  // Yazı ve simgelerin sahneye göre kutuları; halkalar daire sayılır.
  function measure() {
    const box = host.getBoundingClientRect(), rects = [], circles = [];
    const header = host.closest("#telemetry-ribbon");
    header.querySelectorAll("#ufuk-today,#ufuk-context,#btn-notif-bell,#btn-alerts-toggle,#btn-profile-menu,.ufuk-ring-lbl,.ufuk-ring-sub").forEach(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = el.tagName === "BUTTON" && el.id !== "ufuk-context" ? el.getBoundingClientRect() : range.getBoundingClientRect();
      if (r.width && r.height) rects.push([r.left - box.left, r.top - box.top, r.right - box.left, r.bottom - box.top].map(Math.round));
    });
    header.querySelectorAll(".ufuk-ring").forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width) circles.push([r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, r.width / 2].map(Math.round));
    });
    const w = Math.round(box.width), h = Math.round(box.height);
    const hit = (x, y, r) => rects.some(q => x > q[0] - r - 3 && x < q[2] + r + 3 && y > q[1] - r - 2 && y < q[3] + r + 2)
      || circles.some(q => Math.hypot(x - q[0], y - q[1]) < q[2] + r + 3);
    // En yakın yazı, simge veya halkaya uzaklık
    const gap = (x, y) => {
      let best = 999;
      for (const q of rects) best = Math.min(best, Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - y, 0, y - q[3])));
      for (const q of circles) best = Math.min(best, Math.hypot(x - q[0], y - q[1]) - q[2]);
      return best;
    };
    // Yazıların altında kalan boşluk: Sade panelde 0'a yaklaşır, alttaki parlak öğeler o oranda geri çekilir.
    const low = Math.max(0, ...rects.map(q => q[3]));
    return { w, h, rects, circles, hit, gap, open: Math.max(0, Math.min(1, (h - low - 12) / 44)) };
  }

  function layer(w, h, scale) {
    const c = document.createElement("canvas");
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    const x = c.getContext("2d");
    x.scale(scale, scale);
    return [c, x];
  }

  function backdrop(x, p, m, sx, sy) {
    const g = x.createLinearGradient(0, 0, m.w, m.h * .25);
    p.d.forEach((color, i) => g.addColorStop(i / 3, color));
    x.fillStyle = g;
    x.fillRect(0, 0, m.w, m.h);
    p.b.forEach(([color, bx, by, r]) => glow(x, bx * sx, by * sy, r * 1.7 * sx, color, .85));
    if (p.bokeh) [["#d4943a",40,222,15],["#e0a95a",92,232,10],["#7ce0c6",150,228,12],["#9cb4f5",318,222,16],["#d4943a",268,234,10],["#c96f5a",352,234,9]].forEach(([color, bx, by, r]) => {
      const cx = bx * sx, cy = m.h - (250 - by);
      if (m.hit(cx, cy, r)) return;
      const b = x.createRadialGradient(cx, cy, r * .8, cx, cy, r);
      b.addColorStop(0, rgba(color, .5));
      b.addColorStop(1, rgba(color, 0));
      x.fillStyle = b;
      x.fillRect(cx - r, cy - r, r * 2, r * 2);
    });
  }

  function dropPath(x, r, tall, wob) {
    const pts = wob.map((v, i) => {
      const a = i / wob.length * Math.PI * 2, e = 1 + v * .1, top = Math.sin(a) < 0;
      return [Math.cos(a) * r * .86 * e * (top ? .9 : 1), Math.sin(a) * r * tall * e * (top ? 1.12 : .98)];
    });
    const last = pts[pts.length - 1];
    x.beginPath();
    x.moveTo((last[0] + pts[0][0]) / 2, (last[1] + pts[0][1]) / 2);
    pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]; x.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); });
    x.closePath();
  }

  // Damla arkasındaki manzarayı ters gösterir; üstü koyu, altı parlaktır.
  const shape = () => ({ wob: Array.from({ length: 10 }, () => rr(-1, 1)), tall: rr(1.05, 1.35) });

  function drop(x, src, m, cx, cy, r, light, tilt = 0, { wob, tall } = shape()) {
    x.save();
    x.translate(cx, cy);
    x.rotate(tilt);
    if (r > 1.6) {
      x.fillStyle = light ? "rgba(20,50,60,.16)" : "rgba(0,0,0,.3)";
      x.beginPath();
      x.ellipse(0, r * .3, r * 1.05, r * tall * 1.08, 0, 0, 7);
      x.fill();
    }
    dropPath(x, r, tall, wob);
    x.fillStyle = light ? "#a9c2c4" : "#2a5560";
    x.fill();
    x.clip();
    if (r > 1.6) {
      const k = src.width / m.w, w = Math.min(r * 16, m.h);
      x.save();
      x.scale(1, -1);
      x.drawImage(src, Math.max(0, Math.min(m.w - w, cx - w / 2)) * k, Math.max(0, Math.min(m.h - w, cy - w / 2)) * k, w * k, w * k, -r * 1.5, -r * 1.7, r * 3, r * 3.4);
      x.restore();
      x.fillStyle = light ? "rgba(40,80,90,.1)" : "rgba(170,215,215,.2)";
      x.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    }
    const g = x.createLinearGradient(0, -r * 1.3, 0, r * 1.3);
    g.addColorStop(0, light ? "rgba(28,62,72,.62)" : "rgba(2,12,16,.7)");
    g.addColorStop(.45, light ? "rgba(28,62,72,.1)" : "rgba(2,12,16,.2)");
    g.addColorStop(.62, "rgba(255,255,255,.08)");
    g.addColorStop(1, light ? "rgba(255,255,255,.95)" : "rgba(222,244,238,.92)");
    x.fillStyle = g;
    x.fillRect(-r * 2, -r * 2, r * 4, r * 4);
    x.restore();
    x.fillStyle = "rgba(255,255,255,.92)";
    x.beginPath();
    x.ellipse(cx - r * .3, cy - r * .48, r * .17, r * .24, .5, 0, 7);
    x.fill();
  }

  function drops(m, amount, tilt, max) {
    const low = m.h - 62, area = m.w * m.h / 91500;
    const put = (cx, cy, r) => {
      if (cy > m.h - r || m.hit(cx, cy, r * 1.4) || beads.some(q => Math.hypot(q.x - cx, q.y - cy) < q.r + r + 1.2)) return;
      const { wob, tall } = shape();
      beads.push({ x: cx, y: cy, r, wob, tall, tilt: tilt * rr(.4, 1.7) });
    };
    const n = k => Math.round(k * amount * area);
    // Yoğunluk alt şeritte; halkaların çevresi seyrek kalır.
    for (let i = n(44); i--;) put(rr(6, m.w - 6), rr(low, m.h - 6), rr(2.8, max));
    for (let i = n(26); i--;) put(rr(6, m.w - 6), rr(8, low), rr(2.4, max * .75));
    for (let i = n(120); i--;) put(rr(4, m.w - 4), rnd() < .4 ? rr(low, m.h - 4) : rr(6, low), rr(1.2, 2.4));
    // Süzülmüş damlaların kopuk ve kıvrımlı izleri
    for (let t = 0; t < 8; t++) {
      let cx = rr(.02, .98) * m.w, y = rr(.08, .5) * m.h, drift = rr(-.5, .5);
      for (let i = Math.round(rr(5, 17)); i--;) {
        put(cx, y, rr(.5, 1) * rr(1, 1.9));
        y += rnd() < .15 ? rr(16, 30) : rr(4, 13);
        drift = Math.max(-1.6, Math.min(1.6, drift + rr(-1, 1)));
        cx += drift - 9 * Math.tan(tilt);
      }
    }
    for (let i = n(420); i--;) put(rr(2, m.w - 2), rr(2, m.h - 2), rr(.45, .95));
  }

  // Köşelerde büyüyen kırağı dalları
  function rime(x, m, light, size) {
    const ink = light ? "74,120,152" : "232,245,255", W = m.w, H = m.h;
    const branch = (px, py, turn, len, width, depth) => {
      if (len < 2) return;
      const n = Math.max(3, len / 3 | 0);
      for (let i = 0; i < n; i++) {
        const nx = px + Math.cos(turn) * len / n, ny = py + Math.sin(turn) * len / n;
        if (m.hit(nx, ny, 2)) return;
        x.strokeStyle = `rgba(${ink},${(light ? .36 : .62) * (1 - i / n * .75)})`;
        x.lineWidth = width * (1 - i / n * .7);
        x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
        px = nx; py = ny; turn += rr(-.07, .07);
        if (depth && i) for (const side of [.95, -.95]) branch(px, py, turn + side, len * .42 * (1 - i / n), width * .62, depth - 1);
      }
    };
    x.lineCap = "round";
    const reach = (.55 + .45 * m.open) * size;
    for (const left of [true, false]) {
      const spread = rr(44, 78), turn = left ? 1 : -1;
      for (let i = 0; i < 17; i++) {
        const angle = rr(-1.4, .05), len = rr(12, 46) + 40 * rnd() ** 2;
        branch(left ? -3 : W + 3, H + 2 - spread * rnd() ** 1.3, left ? angle : Math.PI - angle, len * reach, rr(.6, 1.15), 2);
      }
      for (let i = 0; i < 3; i++) branch(left ? -3 : W + 3, rr(.25, .7) * H, turn > 0 ? rr(-.8, .5) : Math.PI - rr(-.8, .5), rr(7, 20) * reach, .7, 2);
    }
  }

  // Alt kenarda düzensiz biriken yumuşak kar
  function bank(x, m, light) {
    const W = m.w, H = m.h, deep = .3 + .7 * m.open;
    const hills = Array.from({ length: 9 }, (_, i) => (i === 0 || i === 8 ? rr(9, 17) : rr(0, 11)) * deep);
    for (const [up, alpha] of [[9, .16], [6, .3], [3, .5], [0, .9]]) {
      const top = i => H - 2 - up * deep - hills[i], step = W / 8;
      x.fillStyle = light ? `rgba(255,255,255,${alpha})` : `rgba(212,228,239,${alpha})`;
      x.beginPath();
      x.moveTo(0, H); x.lineTo(0, top(0));
      for (let i = 0; i < 8; i++) x.bezierCurveTo((i + .45) * step, top(i), (i + .55) * step, top(i + 1), (i + 1) * step, top(i + 1));
      x.lineTo(W, H); x.fill();
    }
  }

  function fog(x, src, m, light, scale) {
    const [c, f] = layer(m.w, m.h, scale), tone = light ? "255,255,255" : "184,206,212";
    const g = f.createLinearGradient(0, 0, 0, m.h);
    g.addColorStop(0, `rgba(${tone},.08)`);
    g.addColorStop(.74, `rgba(${tone},${light ? .3 : .13})`);
    g.addColorStop(1, `rgba(${tone},${(light ? .8 : .5) * (.3 + .7 * m.open)})`);
    f.fillStyle = g;
    f.fillRect(0, 0, m.w, m.h);
    f.globalCompositeOperation = "destination-out";
    const tracks = [];
    for (let t = 0; t < 26 && tracks.length < 9; t++) {
      let cx = rr(.02, .98) * m.w, y = m.h * rr(.62, .96), drift = rr(-.4, .4);
      const line = [[cx, y]], top = y - (14 + 90 * rnd() ** 1.6);
      if (m.hit(cx, y, 5) || tracks.some(q => Math.abs(q[0][0] - cx) < 14)) continue;
      while (y > top) {
        drift = Math.max(-.5, Math.min(.5, drift + rr(-.3, .3)));
        const step = rr(4, 11);
        if (m.hit(cx + drift * step, y - step, 4)) break;
        line.push([cx += drift * step, y -= step]);
      }
      if (line.length < 3) continue;
      // Buğuda kesintisiz çizgi değil, damlanın açtığı kopuk ve düzensiz açıklıklar
      const wide = rr(1, 2.4);
      for (const [cx, y] of line) {
        if (rnd() < .3) continue;
        f.globalAlpha = rr(.35, .95);
        f.beginPath();
        f.ellipse(cx + rr(-1, 1), y, wide * rr(.5, 1.2), wide * rr(.9, 2.2), rr(-.3, .3), 0, 7);
        f.fill();
      }
      tracks.push(line);
    }
    x.drawImage(c, 0, 0, m.w, m.h);
    for (let i = 0; i < 1800; i++) {
      const cx = rr(0, m.w), cy = m.h * Math.sqrt(rnd());
      if (m.hit(cx, cy, 1)) continue;
      x.fillStyle = `rgba(${light ? "90,120,130" : "232,244,247"},${rr(.08, .3)})`;
      const s = rr(.5, 1.4);
      x.fillRect(cx, cy, s, s);
    }
    for (const line of tracks) line.forEach(([cx, y], i) => {
      if (!i) beads.push({ x: cx, y, r: rr(1.9, 3.7), tilt: 0, ...shape() });
      else if (rnd() < .55) beads.push({ x: cx + rr(-1, 1), y, r: rr(.5, 1.3), tilt: 0, ...shape() });
    });
  }

  // Camın arkasındaki dallar: mevsimin çiçeği, yaprağı veya karı. Küçük çizilip büyütülür, bu yüzden odak dışı görünür.
  function garden(x, m, season, light, alpha) {
    const S = SEASON[season], pal = S.leaf[+light], wood = S.wood[+light];
    for (const [scale, size, count, fade] of [[.16, 1.5, 3, .7], [.42, 1, 3, 1]]) {
      const [c, g] = layer(m.w, m.h, scale);
      g.lineCap = "round";
      const tuft = (cx, cy, k) => {
        if (season === "winter" || season === "frost") return;
        if (season === "bare" && rnd() < .88) return;
        if (season === "autumn" && rnd() < .45) return;
        g.fillStyle = pal[Math.floor(rnd() * pal.length)];
        if (season === "spring") {
          const spin = rr(0, 6), q = rr(1.5, 2.7) * k;
          for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(cx + Math.cos(spin + i * 1.257) * q, cy + Math.sin(spin + i * 1.257) * q, q * .82, 0, 7); g.fill(); }
          g.fillStyle = "#f3d27a";
          g.beginPath(); g.arc(cx, cy, q * .4, 0, 7); g.fill();
        } else for (let i = season === "summer" ? 3 : 1; i--;) {
          g.beginPath();
          g.ellipse(cx + rr(-5, 5) * k, cy + rr(-4, 4) * k, rr(3.2, 6) * k, rr(1.6, 2.8) * k, rr(0, 3.1), 0, 7);
          g.fill();
        }
      };
      const grow = (px, py, turn, len, width, depth) => {
        const n = 5;
        for (let i = 0; i < n; i++) {
          turn += rr(-.2, .2);
          const nx = px + Math.cos(turn) * len / n, ny = py + Math.sin(turn) * len / n;
          g.strokeStyle = wood;
          g.lineWidth = width * (1 - i / n * .5);
          g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke();
          if (season === "winter" || season === "frost") {
            g.strokeStyle = pal[0];
            g.lineWidth = width * (season === "winter" ? .6 : .22);
            g.beginPath(); g.moveTo(px, py - width * .5); g.lineTo(nx, ny - width * .5); g.stroke();
          }
          px = nx; py = ny;
          if (depth < 2) tuft(px + rr(-3, 3), py + rr(-3, 3), size);
          if (depth && i) grow(px, py, turn + (rnd() < .5 ? 1 : -1) * rr(.45, 1), len * rr(.4, .62), width * .6, depth - 1);
        }
        tuft(px, py, size * 1.15);
        if (scale > .3) twigs.push([px, py]);
      };
      const W = m.w, H = m.h;
      [[W + 8, rr(.2, .34) * H, Math.PI - rr(-.1, .25), 92], [-8, rr(.5, .66) * H, rr(-.35, .1), 66], [W * rr(.48, .56), -10, rr(1.1, 1.9), 40], [W + 8, rr(.78, .92) * H, Math.PI + rr(.1, .35), 74], [-8, rr(.88, .98) * H, -rr(.15, .4), 70]]
        .slice(0, count + 2).forEach(([px, py, turn, len]) => grow(px, py, turn, len * size * .9, 2.6 * size, 2));
      // Yazı, simge ve halkaların arkası yumuşakça boşalır
      g.globalCompositeOperation = "destination-out";
      for (const [pad, k] of [[17, .35], [13, .5], [9, 1]]) {
        g.fillStyle = `rgba(0,0,0,${k})`;
        m.rects.forEach(q => { g.beginPath(); g.roundRect(q[0] - pad, q[1] - pad, q[2] - q[0] + pad * 2, q[3] - q[1] + pad * 2, pad); g.fill(); });
        m.circles.forEach(q => { g.beginPath(); g.arc(q[0], q[1], q[2] + pad * .7, 0, 7); g.fill(); });
      }
      x.save();
      x.globalAlpha = alpha * fade;
      x.imageSmoothingQuality = "high";
      // Ara boyuttan geçmek büyütmedeki kareleri yumuşatır
      const [mid, u] = layer(m.w, m.h, scale * 2);
      u.imageSmoothingQuality = "high";
      for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { u.globalAlpha = ox ? .5 / (ox < 0 ? 1 : 1.5) : oy < 0 ? .3 : .25; u.drawImage(c, ox * .3 / scale, oy * .3 / scale, m.w, m.h); }
      x.drawImage(mid, 0, 0, m.w, m.h);
      x.restore();
    }
  }

  // Simge için yazılardan ve kenardan en uzak boşluk: [x, y, yarıçap]
  function spot(m) {
    let best = [0, 0, 0];
    for (let y = 12; y < m.h - 10; y += 5) for (let cx = 12; cx < m.w - 10; cx += 5) {
      const room = Math.min(24, m.gap(cx, y) - 8, cx - 4, m.w - cx - 4, y - 3, m.h - y - 3);
      if (room > best[2] + .5) best = [cx, y, room];
    }
    return best;
  }

  // Günün simgesi ve fenerleri camın arkasında, odak dışı durur.
  function festive(x, m, day, light) {
    const [c, g] = layer(m.w, m.h, .5), [cx, cy, room] = day.sign ? spot(m) : [0, 0, 0];
    if (room > 9) {
      const flag = day.sign === "flag", r = room * (flag ? .5 : .62), ox = flag ? cx - r * .3 : cx;
      g.fillStyle = flag ? "#ffffff" : light ? "#c9952c" : "#ffe3a6";
      g.beginPath(); g.arc(ox, cy, r, 0, 7); g.fill();
      g.globalCompositeOperation = "destination-out";
      g.beginPath(); g.arc(ox + r * (flag ? .27 : .42), cy - (flag ? 0 : r * .16), r * .8, 0, 7); g.fill();
      g.globalCompositeOperation = "source-over";
      if (flag) {
        g.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = Math.PI + i * Math.PI / 5, q = r * (i % 2 ? .19 : .48);
          g.lineTo(ox + r * 1.02 + Math.cos(a) * q, cy + Math.sin(a) * q);
        }
        g.fill();
      }
      g.globalCompositeOperation = "destination-over";
      if (flag) { glow(g, cx, cy, room * 1.35, "#d3303c", .95); glow(g, cx, cy, room, "#d3303c", .8); }
      else glow(g, cx, cy, room, light ? "#f0cf8a" : "#ffd98c", .3);
      g.globalCompositeOperation = "source-over";
    }
    // Üst kenardan sarkan ışık dizisi: aralıkları ve sarkması düzensiz, yazıya yaklaşan ampul çizilmez.
    if (day.string) {
      const ink = day.ink[+light];
      for (let a = -14; a < m.w;) {
        const b = a + rr(78, 124), sag = rr(9, 17), at = t => [a + (b - a) * t, 1 + sag * 4 * t * (1 - t)];
        g.strokeStyle = light ? "rgba(90,74,52,.45)" : "rgba(214,190,150,.32)";
        g.lineWidth = .9;
        g.beginPath();
        for (let t = 0; t <= 1; t += .05) g.lineTo(...at(t));
        g.stroke();
        for (let t = rr(.04, .12); t < 1; t += rr(.12, .2)) {
          const [px, py] = at(t), q = rr(1.7, 2.7), tone = ink[Math.floor(rnd() * ink.length)];
          if (m.gap(px, py + 2) < 6) continue;
          glow(g, px, py + 2, q * 4, tone, .55);
          glow(g, px, py + 2, q * 1.3, light ? tone : "#fff0cf", 1);
        }
        a = b;
      }
    }
    for (let i = day.lanterns || 0, t = 0; i && t < 200; t++) {
      const k = rr(.8, 1.3), px = rr(12, m.w - 12), py = rr(14, m.h - 14);
      if (m.gap(px, py) < 15 * k || Math.hypot(px - cx, py - cy) < room + 16) continue;
      glow(g, px, py, 14 * k, light ? "#f0c264" : "#ffc766", light ? .5 : .42);
      g.fillStyle = light ? "#d99a2e" : "#ffcf7d";
      g.beginPath(); g.ellipse(px, py, 4.2 * k, 5.6 * k, 0, 0, 7); g.fill();
      g.fillStyle = light ? "#8f6a34" : "#8a6330";
      g.fillRect(px - 2.4 * k, py - 7 * k, 4.8 * k, 2 * k);
      g.fillRect(px - 1.8 * k, py + 5 * k, 3.6 * k, 1.6 * k);
      i--;
    }
    x.save();
    x.globalAlpha = light ? .8 : .85;
    x.imageSmoothingQuality = "high";
    x.drawImage(c, 0, 0, m.w, m.h);
    x.restore();
  }

  // Yaprak, taç yaprağı, uçan tohum, kar tanesi, toz ve parıltı aynı düzenle taşınır; b.a yazıya yaklaştıkça sıfırlanır.
  function fleck(x, b, light, a) {
    if (a <= .01) return;
    x.save();
    x.globalAlpha = a;
    x.translate(b.x, b.y);
    if (b.type === "flake" && !b.stuck) {
      x.restore();
      return glow(x, b.x, b.y, b.r, light ? "#86abc4" : "#eaf3fa", a);
    }
    if (b.type === "spark") {
      x.restore();
      glow(x, b.x, b.y, b.r * 2.6, light ? "#7fa6c4" : "#dfe8ff", a * .5);
      return glow(x, b.x, b.y, b.r, light ? "#ffffff" : "#ffffff", a);
    }
    if (b.type === "lamp" || b.type === "ember") {
      x.restore();
      glow(x, b.x, b.y, b.r * 3, b.color, a * .5);
      return glow(x, b.x, b.y, b.r * 1.1, light ? b.color : "#fff3da", a);
    }
    x.rotate(b.rot);
    if (b.type === "paper") {
      x.scale(b.flip, 1);
      x.fillStyle = b.color;
      x.fillRect(-b.r * .6, -b.r, b.r * 1.2, b.r * 2);
      return x.restore();
    }
    if (b.type === "flake" || b.type === "seed") {
      const arms = b.type === "seed" ? 9 : 6, r = b.r;
      x.strokeStyle = b.type === "seed" ? (light ? "rgba(96,112,80,.75)" : "rgba(244,248,232,.8)") : (light ? "rgba(92,132,162,.9)" : "rgba(240,248,255,.95)");
      x.lineWidth = b.type === "seed" ? .4 : .6;
      x.beginPath();
      for (let i = 0; i < arms; i++) {
        const t = b.type === "seed" ? -Math.PI + i / (arms - 1) * Math.PI : i / arms * Math.PI * 2;
        x.moveTo(0, 0); x.lineTo(Math.cos(t) * r, Math.sin(t) * r);
      }
      if (b.type === "seed") { x.moveTo(0, 0); x.lineTo(0, r * 1.3); }
      x.stroke();
      if (b.type === "seed") { x.fillStyle = light ? "#8a7a4e" : "#d8cfa4"; x.beginPath(); x.ellipse(0, r * 1.4, .6, 1.3, 0, 0, 7); x.fill(); }
      return x.restore();
    }
    if (b.type === "dust") {
      x.fillStyle = light ? "rgba(86,120,122,.75)" : "rgba(226,240,238,.8)";
      x.beginPath(); x.ellipse(0, 0, b.r * (1 + Math.min(2.4, Math.abs(b.vx || 0) / 70)), b.r, 0, 0, 7); x.fill();
      return x.restore();
    }
    // Yaprak kendi ekseninde dönerken daralır
    const r = b.r, wide = b.type === "petal" ? .62 : .5;
    x.scale(b.flip, 1);
    x.fillStyle = b.color;
    x.beginPath();
    x.moveTo(0, -r);
    x.bezierCurveTo(r * wide * 1.5, -r * .5, r * wide * 1.2, r * .55, 0, r);
    x.bezierCurveTo(-r * wide * 1.2, r * .55, -r * wide * 1.5, -r * .5, 0, -r);
    x.fill();
    if (b.type === "leaf") {
      x.fillStyle = "rgba(40,16,4,.2)";
      x.beginPath();
      x.moveTo(0, -r);
      x.bezierCurveTo(r * wide * 1.5, -r * .5, r * wide * 1.2, r * .55, 0, r);
      x.fill();
      x.strokeStyle = "rgba(50,22,8,.5)";
      x.lineWidth = .5;
      x.beginPath(); x.moveTo(0, -r * .85); x.lineTo(0, r * 1.35);
      for (const k of [-.35, .05, .4]) { x.moveTo(0, k * r + r * .18); x.lineTo(r * .4, k * r - r * .08); x.moveTo(0, k * r + r * .18); x.lineTo(-r * .4, k * r - r * .08); }
      x.stroke();
    }
    x.restore();
  }

  const veiled = (m, b) => (b.alpha ?? 1) * Math.max(0, Math.min(1, (m.gap(b.x, b.y) - b.r * 1.5 - 1) / 9));

  // R: sahne kurulurken sabit tohumlu, hareket sırasında rastgele sayı üretir.
  function carrier(type, m, light, season, R) {
    const pal = ["lamp", "ember", "paper"].includes(type) ? DAY[spec.day].ink[+light] : SEASON[season].leaf[+light];
    const r = { lamp: [1.5, 2.7], ember: [.9, 1.9], paper: [1.7, 3], leaf: [4.6, 7.6], petal: [2.4, 3.9], seed: [4, 6], flake: [1.4, 6], dust: [.45, 1.2], spark: [1, 2.1] }[type];
    const z = R(0, 1), b = { type, x: R(0, m.w), y: R(0, m.h), z, r: r[0] + (r[1] - r[0]) * (type === "flake" ? z ** 1.7 : z), rot: R(0, 6.2), turn: R(-1, 1), flip: 1, ph: R(0, 6.2), beat: R(.6, 1.5), color: pal[Math.floor(R(0, type === "petal" ? 3 : pal.length))] };
    b.alpha = type === "flake" ? .45 + .5 * R(0, 1) : type === "dust" ? .35 + .5 * z : type === "spark" ? R(.3, .9) : .92;
    return b;
  }

  // Kaç parçacık olacağı havaya, ne olacağı mevsime bağlıdır.
  function populate(kind, m, light, season, amount) {
    const area = m.w * m.h / 91500, carry = SEASON[season].carry, day = DAY[spec.day];
    if (spec.day === "kasim10") return;
    const put = (type, n, free) => {
      for (let i = 0, t = 0; i < n && t < n * 12; t++) {
        const b = carrier(type, m, light, season, rr);
        if (free && m.gap(b.x, b.y) < b.r * 1.5 + 9) continue;
        flecks.push(b);
        i++;
      }
    };
    if (day?.twigs) {
      // Yılbaşı ışıkları dalların ucunda durur.
      for (const [tx, ty] of twigs) {
        if (flecks.length >= day.put[1]) break;
        if (tx < 6 || ty < 6 || tx > m.w - 6 || ty > m.h - 6 || m.gap(tx, ty) < 9 || flecks.some(q => Math.hypot(q.x - tx, q.y - ty) < 13)) continue;
        flecks.push({ ...carrier("lamp", m, light, season, rr), x: tx, y: ty });
      }
    } else if (day) put(day.put[0], Math.round(day.put[1] * Math.max(.7, area)), true);
    if (kind === "snow") put("flake", Math.round(74 * area * amount));
    if (kind === "wind") { put("dust", Math.round(26 * area)); put(carry === "spark" ? "flake" : carry, carry === "spark" ? 14 : 5, true); }
    if (kind === "clear" || kind === "cloudy") put(carry, carry === "spark" ? 9 : 2, true);
    if (kind === "night") { put("spark", 13, true); if (carry !== "spark") put(carry, 1, true); }
  }

  // Islak cama yapışmış birkaç yaprak veya taç yaprağı
  function stick(x, m, light, season) {
    const type = { spring: "petal", summer: "leaf", autumn: "leaf" }[season];
    if (!type) return;
    for (let i = { spring: 6, summer: 1, autumn: 4 }[season], t = 0; i && t < 90; t++) {
      const b = carrier(type, m, light, season, rr);
      b.flip = rr(.75, 1);
      if (m.gap(b.x, b.y) < b.r * 1.5 + 3 || b.x < 6 || b.x > m.w - 6 || b.y > m.h - 8) continue;
      x.save();
      x.translate(.8, 1.4);
      fleck(x, { ...b, color: light ? "#5d7075" : "#04090c" }, light, .3);
      x.restore();
      fleck(x, b, light, .88);
      i--;
    }
  }

  function sunlight(x, p, m, sx, light, phase) {
    const cx = 322 * sx, cy = m.h - 14 + (1 - m.open) * 44, tint = SUN_TINT[phase] || p.sun[0];
    glow(x, cx, cy, 74 * sx, tint, light ? .75 : .6);
    glow(x, cx, cy, 34, p.sun[1], .9 * m.open);
    x.save();
    x.transform(1, 0, -.72, 1, m.h * .72, 0);
    for (const [at, width, alpha] of [[.3, 54, 1], [.5, 24, .7]]) {
      const x0 = at * m.w, g = x.createLinearGradient(x0, 0, x0 + width, 0), tone = light ? "255,255,255" : "255,232,190", a = (light ? .55 : .1) * alpha;
      g.addColorStop(0, `rgba(${tone},0)`); g.addColorStop(.5, `rgba(${tone},${a})`); g.addColorStop(1, `rgba(${tone},0)`);
      x.fillStyle = g;
      x.fillRect(x0, 0, width, m.h);
    }
    x.restore();
  }

  function moon(x, m, sx) {
    x.fillStyle = "#dfe8ff";
    for (let i = 0; i < 107; i++) {
      const cx = rr(4, m.w - 4), cy = rr(4, m.h - 4);
      if (m.hit(cx, cy, 2)) continue;
      x.globalAlpha = rr(.25, .8);
      x.beginPath(); x.arc(cx, cy, rr(.4, 1.1), 0, 7); x.fill();
    }
    x.globalAlpha = 1;
    const spot = [[330 * sx, m.h - 24], [m.w * .5, 30], [m.w * .62, 74]].find(q => !m.hit(q[0], q[1], 12));
    if (!spot) return;
    const [cx, cy] = spot;
    glow(x, cx, cy, 34, "#b9ccff", .5);
    x.fillStyle = "#eef2fd";
    x.beginPath(); x.arc(cx, cy, 10, 0, 7); x.fill();
    [[-3, -3, 3.4], [3, 3, 4], [2, -5, 2.2]].forEach(([dx, dy, r]) => glow(x, cx + dx, cy + dy, r, "#8296cd", .6));
  }

  function paint() {
    frame = 0;
    if (!spec || !host?.isConnected) return;
    const m = measure();
    if (!m.w || !m.h) return;
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const next = JSON.stringify([spec, m.w, m.h, scale, m.rects, m.circles]);
    if (next === key && canvas?.isConnected) return;
    key = next;
    seed = 77;
    halt();
    beads = [];
    growing = [];
    runners = [];
    flecks = [];
    twigs = [];
    pane = null;
    const day = DAY[spec.day];
    const { kind, light, amount, phase } = spec, season = spec.season === "winter" ? spec.chill : spec.season, S = SEASON[season], base = (light && LIGHT[kind]) || DARK[kind], k = BLEND[kind], sx = m.w / 366, sy = m.h / 250;
    const p = { ...base, d: base.d.map(color => mix(color, S.t[+light], k)), b: [...base.b.map(([color, ...at]) => [mix(color, S.g[+light][0], k * .7), ...at]), [mix(base.d[2], (day?.g || S.g)[+light][0], Math.min(1, day?.g ? .3 + k : k * 2)), 340, 40, 44], [mix(base.d[2], (day?.g || S.g)[+light][1], Math.min(1, day?.g ? .3 + k : k * 2)), 16, 226, 48]] };
    const leafy = { clear: .95, cloudy: .85, wind: .85, snow: .7, night: .5, fog: .4 }[kind] || .6;
    const [src, back] = layer(m.w, m.h, .5);
    backdrop(back, p, m, sx, sy);
    const [c, x] = layer(m.w, m.h, scale);
    backdrop(x, p, m, sx, sy);
    if (kind === "clear") sunlight(x, p, m, sx, light, phase);
    const veil = x.createLinearGradient(0, 0, 0, m.h), tone = light ? "244,249,251" : "8,18,26";
    veil.addColorStop(0, `rgba(${tone},${p.s + .22})`);
    veil.addColorStop(.72, `rgba(${tone},${p.s + (1 - m.open) * .12})`);
    veil.addColorStop(1, `rgba(${tone},${m.open * .02 + (1 - m.open) * (p.s + .24)})`);
    x.fillStyle = veil;
    x.fillRect(0, 0, m.w, m.h);
    garden(x, m, season, light, leafy * (light ? .9 : .8));
    if (day) festive(x, m, day, light);
    if (kind === "rain" || kind === "nrain") drops(m, amount, 0, 5.4);
    else if (kind === "storm") drops(m, 1.4, .2, 6.2);
    else if (kind === "snow") { rime(x, m, light, 1); bank(x, m, light); }
    else if (kind === "fog") fog(x, src, m, light, scale);
    else if (kind === "wind") drops(m, .22, .5, 2);
    else if (kind === "night") moon(x, m, sx);
    if ((season === "winter" || season === "frost") && kind !== "snow") rime(x, m, light, .62);
    if (WET.includes(kind)) stick(x, m, light, season);
    populate(kind, m, light, season, amount);
    c.dataset.glass = kind;
    c.dataset.season = spec.season;
    c.dataset.day = spec.day || "";
    canvas = c;
    host.replaceChildren(c);
    // Bulutlu, sisli ve açık havada ışık yavaşça gezinir; koyu temada koyulaştırır, açık temada açar, yazı hep daha okunur kalır.
    for (let i = { cloudy: 2, fog: 2, clear: 1 }[kind] || 0; i--;) {
      const drift = document.createElement("i");
      drift.className = "glass-drift";
      host.append(drift);
    }
    const bare = document.createElement("canvas");
    bare.width = c.width;
    bare.height = c.height;
    bare.getContext("2d").drawImage(c, 0, 0);
    pane = { x, src, m, light, bare, scale, season, lean: kind === "storm" ? -.22 : 0 };
    crowd = beads.length;
    heavy = beads.filter(b => b.r > 2.4).length;
    flecks.forEach(b => fleck(x, b, light, veiled(m, b)));
    beads.forEach(draw);
    motion();
  }

  const canMove = () => spec && pane && !document.hidden && !reduced?.matches
    && host.classList.contains("in-view") && !host.classList.contains("still") && canvas?.isConnected;

  function halt() {
    cancelAnimationFrame(loop);
    loop = 0;
  }

  function motion() {
    if (!canMove()) { clearTimeout(timer); timer = 0; halt(); return; }
    if (!timer) timer = setTimeout(slide, any(400, 2600) * (spec.kind === "fog" ? 2.2 : 1));
    if (!loop && (runners.length || growing.length || flecks.length)) wake();
  }

  function slide() {
    timer = 0;
    if (!canMove()) return;
    if (WET.includes(spec.kind) && runners.length < 4) release();
    const big = [...beads, ...growing, ...runners].filter(b => (b.full || b.r) > 2.4).length;
    for (let i = Math.min(4, heavy - big); i-- > 0;) condense(any(2.5, 4.6));
    if (beads.length + growing.length < crowd) for (let i = 0; i < 5; i++) condense(any(.5, 1.6));
    // Fazlası buharlaşır; cam zamanla dolup taşmaz.
    const tiny = beads.filter(b => b.r < 1.6);
    for (let i = Math.min(6, tiny.length, beads.length - Math.round(crowd * 1.15) - 12); i-- > 0;) {
      const [b] = tiny.splice(Math.floor(Math.random() * tiny.length), 1);
      beads.splice(beads.indexOf(b), 1);
      growing.push({ ...b, full: 9, rate: -b.r / 1600 });
    }
    if (spec.kind === "storm" && Date.now() - lastFlash > 20000) {
      lastFlash = Date.now();
      const flash = document.createElement("i");
      flash.className = "glass-flash";
      host.append(flash);
      flash.animate([{ opacity: 0 }, { opacity: .5, offset: .4 }, { opacity: 0 }], { duration: 2400, easing: "ease-in-out" }).onfinish = () => flash.remove();
    }
    motion();
  }

  const any = (a, b) => a + Math.random() * (b - a);
  const born = (x, y, r) => ({ x, y, r, tilt: 0, tall: any(1.05, 1.35), wob: Array.from({ length: 10 }, () => any(-1, 1)) });
  const melt = (a, b) => Math.cbrt(a ** 3 + b ** 3);
  const draw = b => drop(pane.x, pane.src, pane.m, b.x, b.y, b.r, pane.light, b.tilt, b);

  // Boşalan yerlerde küçük damlalar yavaşça yeniden yoğuşur.
  function condense(r) {
    const x = any(4, pane.m.w - 4), y = any(4, pane.m.h - 4);
    if (pane.m.hit(x, y, r * 1.4) || [...beads, ...growing, ...runners].some(q => Math.hypot(q.x - x, q.y - y) < q.r + r + 1.5)) return;
    growing.push({ ...born(x, y, .2), full: r, rate: r / any(900, 2600) });
  }

  // Duran damlalardan biri ağırlaşır, tereddüt eder ve kopar.
  function release() {
    const free = beads.filter(b => b.r > 2.1 && b.y < pane.m.h - 16 && !pane.m.hit(b.x, b.y + 16, b.r * 1.3));
    if (!free.length) return;
    const b = free[Math.floor(Math.random() * free.length)];
    beads.splice(beads.indexOf(b), 1);
    // Çoğu birkaç adım kayıp durur, azı uzun yol alır.
    runners.push({ ...b, base: b.tall, v: 0, side: 0, swell: any(.3, 1.3) * (Math.random() < .35 ? 1.5 : .8), hold: any(250, 900), gap: any(3, 12), grip: any(4, 22), pace: any(.6, 1.4) });
    if (!loop) wake();
  }

  function wake() {
    lastTick = performance.now();
    loop = requestAnimationFrame(tick);
  }

  function tick(now) {
    loop = 0;
    if (!canMove()) return;
    // Yalnız uçuşan parçacık varken saniyede 30 kare yeter.
    if (!runners.length && !growing.length && now - lastTick < 30) { loop = requestAnimationFrame(tick); return; }
    const dt = Math.min(40, now - lastTick), dirty = [];
    lastTick = now;
    const mark = b => dirty.push([b.x - b.r * 1.7 - 2, b.y - b.r * 2.6 - 2, b.x + b.r * 1.7 + 2, b.y + b.r * 2.4 + 2]);
    growing = growing.filter(b => {
      b.r = Math.min(b.full, b.r + b.rate * dt);
      mark(b);
      if (b.r < .15) return false;
      if (b.r < b.full) return true;
      beads.push(b);
      return false;
    });
    runners = runners.filter(b => {
      mark(b);
      const alive = move(b, dt, mark);
      mark(b);
      return alive;
    });
    drift(now / 1000, dt / 1000, dirty);
    repaint(dirty);
    if (runners.length || growing.length || flecks.length) loop = requestAnimationFrame(tick);
  }

  // Esinti hiç aynı tekrar etmez: durgunluk ve ani hamleler üst üste binen yavaş dalgalardan doğar.
  function drift(t, s, dirty) {
    const { m, light, season } = pane, windy = spec.kind === "wind";
    const wave = Math.sin(t * .37) + Math.sin(t * .83 + 1.7) * .7 + Math.sin(t * 1.91 + .4) * .35;
    breeze = windy ? 26 + 190 * Math.max(0, wave * .55) ** 1.6 : wave * 5;
    const mark = b => dirty.push([b.x - b.r * 3.6 - 2, b.y - b.r * 2.8 - 2, b.x + b.r * 3.6 + 2, b.y + b.r * 2.8 + 2]);
    for (let i = 0; i < flecks.length; i++) {
      const b = flecks[i];
      if (b.wait > 0) { b.wait -= s; continue; }
      const seen = b.a !== 0;
      if (seen) mark(b);
      b.ph += s * b.beat;
      if (b.type === "spark" || b.type === "lamp") b.dim = .25 + .75 * Math.abs(Math.sin(b.ph) * Math.sin(b.ph * .43 + b.z * 5));
      else if (b.stuck) {
        // Cama konan tane erir, yerinde küçücük bir damla kalır.
        b.stuck -= s;
        b.r -= b.melt * s;
        if (b.stuck <= 0 || b.r < .7) {
          if (!m.hit(b.x, b.y, 1.6)) { const left = born(b.x, b.y, any(.6, 1.2)); beads.push(left); }
          flecks[i] = arrive(b.type);
          continue;
        }
      } else {
        const near = .45 + b.z * .9;
        if (b.type === "flake") { b.vx = breeze * near + Math.sin(b.ph * 1.3) * (5 + b.z * 7); b.vy = 7 + b.z * 19 + Math.sin(b.ph * .8) * 2; }
        else if (b.type === "ember") { b.vx = breeze * near + Math.sin(b.ph * 1.6) * 9; b.vy = -(8 + b.z * 17 + Math.sin(b.ph) * 4); b.dim = .55 + .45 * Math.sin(b.ph * 3.1) * Math.sin(b.ph * 1.3); }
        else if (b.type === "dust") { b.vx = breeze * near; b.vy = Math.sin(b.ph * 1.7) * 9; }
        else if (b.type === "seed") { b.vx = breeze * near * .8 + 5 + Math.sin(b.ph) * 6; b.vy = 4 + Math.sin(b.ph * .7) * 6; b.rot = Math.sin(b.ph * .6) * .35 + b.vx / 400; }
        else {
          // Yaprak sarkaç gibi salınarak düşer; yön değiştirirken yavaşlar.
          const swing = Math.sin(b.ph * 1.5);
          b.vx = breeze * near * .9 + swing * 24;
          b.vy = 9 + b.r * 1.3 + Math.abs(swing) * 9 - (windy ? breeze * .05 * Math.sin(b.ph * .9) : 0);
          b.rot += (swing * 1.4 + b.turn * .5 + (windy ? breeze / 90 : 0)) * s;
          b.flip = .28 + .72 * Math.abs(Math.cos(b.ph * .8 + b.z * 3));
        }
        b.x += b.vx * s;
        b.y += b.vy * s;
        if (b.y > m.h + 12 || b.x > m.w + 14 || b.x < -14 || b.y < -16) { flecks[i] = arrive(b.type); continue; }
        if (b.type === "flake" && b.r > 2 && b.r < 3.6 && Math.random() < s * .05 && m.gap(b.x, b.y) > 12) { b.stuck = any(2, 5.5); b.melt = b.r / b.stuck * .7; b.rot = any(0, 6); }
      }
      b.a = veiled(m, b) * (b.dim ?? 1);
      if (b.a) mark(b);
    }
  }

  // Giden parçacığın yerine yenisi kenardan, farklı boy ve gecikmeyle gelir.
  function arrive(type) {
    const { m, light, season } = pane, windy = spec.kind === "wind", b = carrier(type, m, light, season, any);
    if (windy && Math.random() < .75) { b.x = -12; b.y = any(-6, m.h); }
    else { b.y = type === "ember" ? m.h + 10 : -12; b.x = any(-10, m.w); }
    b.wait = type === "ember" || type === "paper" ? any(0, 4) : type === "flake" || type === "dust" ? any(0, 1.6) : windy ? any(.2, 3) : any(1.5, 9);
    b.a = 0;
    return b;
  }

  // Kütle hızı belirler; cam pürüzleri tutar, yutulan damla hızlandırır, geride kalan damlacıklar hafifletir.
  function move(b, dt, mark) {
    const { m, lean } = pane, s = dt / 1000;
    if (b.swell > 0) { const add = Math.min(b.swell, s * 1.1); b.swell -= add; b.r += add; }
    const held = b.hold > 0;
    if (held) b.hold -= dt;
    const want = held ? 0 : Math.max(0, b.r - 1.9) ** 1.7 * 17 * b.pace;
    b.v += (want - b.v) * Math.min(1, s * (held ? 14 : 5));
    const fall = b.v * s;
    // Yakındaki damla yüzey gerilimiyle kendine çeker; yana kayış yalnız böyle olaylarda olur.
    let near = null, best = 1e9;
    for (const q of beads) {
      const dx = q.x - b.x, dy = q.y - b.y;
      if (dy < -2 || dy > b.r * 2 + 9 || Math.abs(dx) > b.r + q.r + 5 || q.r < .8) continue;
      const far = Math.hypot(dx, dy) - q.r * 2;
      if (far < best) { best = far; near = q; }
    }
    if (near && fall > .02) b.side += Math.sign(near.x - b.x) * Math.min(1, Math.abs(near.x - b.x) / 4) * s * 5;
    b.side *= Math.max(0, 1 - s * 4);
    const nx = b.x + fall * (b.side + lean), ny = b.y + fall;
    const wall = m.hit(nx, ny, b.r * 1.45);
    if (wall && !m.hit(b.x, ny, b.r * 1.45)) { b.y = ny; b.side = 0; }
    else if (!wall) { b.x = nx; b.y = ny; }
    else if (!held) return rest(b);
    b.tall += (b.base + Math.min(.6, b.v / 130) - b.tall) * Math.min(1, s * 9);
    b.tilt = -Math.atan(b.side + lean) * .4 * Math.min(1, b.v / 30);
    for (let i = beads.length; i--;) {
      const q = beads[i];
      if (Math.hypot(q.x - b.x, (q.y - b.y) * .85) > b.r * 1.05 + q.r * .75) continue;
      if (q === b.left && q.y < b.y) continue;
      beads.splice(i, 1);
      mark(q);
      const r = melt(b.r, q.r), x = b.x + (q.x - b.x) * (q.r / r) ** 3;
      if (!m.hit(x, b.y, r * 1.45)) b.x = x;
      b.r = Math.min(r, 7);
      if (q.r > 1.5) { b.v += q.r * 9; b.hold = 0; b.grip += any(4, 18); }
    }
    if (!held) {
      b.gap -= fall;
      b.grip -= fall;
      if (b.gap <= 0) {
        // Aralık ve boy çarpık dağılır: çoğu minik, arada iri bir damla, bazen uzun boşluk.
        const r = Math.min(b.r * .55, .5 + 2.3 * Math.random() ** 2.6), y = b.y - b.r * b.tall - r * 1.2 - 1, x = b.x + any(-.55, .55) * b.r;
        if (!m.hit(x, y, r * 1.4) && !beads.some(q => Math.hypot(q.x - x, q.y - y) < q.r + r + .6)) {
          const left = { ...born(x, y, r), tall: any(1.1, 1.75) };
          beads.push(left);
          mark(left);
          b.left = left;
          b.r = Math.cbrt(Math.max(1, b.r ** 3 - r ** 3 * 1.6));
        }
        b.r -= .035;
        b.gap = Math.random() < .22 ? any(14, 38) : 2.5 + 11 * Math.random() ** 1.8;
      }
      if (b.grip <= 0) {
        b.grip = 5 + 60 * Math.random() ** 1.7;
        b.hold = Math.random() < .6 ? any(60, 350) : any(500, 1900);
        b.pace = any(.45, 1.6);
        if (Math.random() < .5) b.side += any(-.5, .5);
      }
    }
    if (b.y > m.h + b.r * 2.5) return false;
    if (b.r < 2.15 && b.swell <= 0) return rest(b);
    return true;
  }

  function rest(b) {
    beads.push({ x: b.x, y: b.y, r: b.r, tilt: b.tilt, wob: b.wob, tall: b.tall });
    return false;
  }

  function repaint(dirty) {
    const { x, bare, scale, m, light } = pane, all = [...beads, ...growing, ...runners];
    // Üst üste binen kutular birleşir, böylece komşu damla yarım silinmez.
    for (let i = 0; i < dirty.length; i++) for (let j = dirty.length; --j > i;) {
      const a = dirty[i], c = dirty[j];
      if (a[0] > c[2] || c[0] > a[2] || a[1] > c[3] || c[1] > a[3]) continue;
      dirty[i] = [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])];
      dirty.splice(j, 1);
      j = dirty.length;
    }
    for (const q of dirty) {
      const l = Math.max(0, Math.floor(q[0] * scale)), t = Math.max(0, Math.floor(q[1] * scale));
      const w = Math.min(bare.width, Math.ceil(q[2] * scale)) - l, h = Math.min(bare.height, Math.ceil(q[3] * scale)) - t;
      if (w <= 0 || h <= 0) continue;
      x.save();
      x.beginPath();
      x.rect(l / scale, t / scale, w / scale, h / scale);
      x.clip();
      x.drawImage(bare, l, t, w, h, l / scale, t / scale, w / scale, h / scale);
      for (const b of flecks) if (!(b.wait > 0) && b.x + b.r * 4 > q[0] && b.x - b.r * 4 < q[2] && b.y + b.r * 3 > q[1] && b.y - b.r * 3 < q[3]) fleck(x, b, light, b.a ?? veiled(m, b));
      for (const b of all) if (b.x + b.r * 2 > q[0] && b.x - b.r * 2 < q[2] && b.y + b.r * 2.6 > q[1] && b.y - b.r * 2.8 < q[3]) draw(b);
      x.restore();
    }
  }

  const request = () => { if (spec && !frame) frame = requestAnimationFrame(paint); };
  const resize = new ResizeObserver(request);
  document.fonts?.ready?.then(request);
  document.addEventListener("visibilitychange", motion);
  reduced?.addEventListener?.("change", motion);

  function show(el, next) {
    host = el;
    if (!spec) { resize.observe(el); resize.observe(document.getElementById("fresh-week")); }
    spec = next;
    request();
  }

  function clear() {
    if (frame) cancelAnimationFrame(frame);
    clearTimeout(timer);
    resize.disconnect();
    frame = timer = 0;
    spec = key = canvas = null;
    halt();
    beads = growing = runners = flecks = [];
    pane = null;
  }

  return { show, clear, motion };
})();
