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
  // Özel gün: havaya ve mevsime karışan soluk çizgi sahne. sign [SIGNS adı, en/boy] · string üst kenarda ışık dizisi · put parçacıklar · ink renkleri [koyu, açık]
  const WARM = [["#f0c178","#ffe0ac"],["#c58a2c","#d6a24a"]], SOFT = [["#e8b266","#8fe0cb","#a3b6f2","#eaa3a6"],["#c58a2c","#2f8f7f","#5570b8","#c4676c"]];
  const DAY = {
    cumhuriyet: { sign: ["flag", 1.6], put: [["lamp", 7]], ink: WARM },
    agustos30: { sign: ["victory", 2.3], put: [["ember", 8]], ink: WARM },
    nisan23: { sign: ["kite", 2.2], put: [["balloon", 4], ["paper", 20]], ink: SOFT },
    mayis19: { sign: ["ship", 2.3], put: [["ember", 8]], ink: WARM },
    ramazan: { sign: ["mosque", 2.1], put: [["lamp", 7]], ink: WARM },
    kurban: { sign: ["ram", 1.8], put: [["lamp", 5]], ink: WARM },
    yilbasi: { string: true, put: [["lamp", 18]], twigs: true, ink: WARM },
    dogum_gunu: { put: [["burst", 3], ["lamp", 5]], ink: SOFT },
    halloween: { sign: ["bats", 2], put: [["ember", 6]], ink: WARM },
    kasim10: { sign: ["signature", 2.8] }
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

  // Sahne kutusu: yazı, simge ve halkaya değmeyen en yüksek yer [sol, üst, sağ, alt]
  function place(m, ratio) {
    // Önce başlık satırı; orada en az 38 piksel yoksa panelin herhangi bir yeri
    for (const [low, end] of [[38, 30], [26, m.h]]) for (let h = 62; h >= low; h -= 3) {
      const w = h * ratio;
      let best, room = 0;
      for (let y = 7; y + h <= m.h - 6 && y < end; y += 4) for (let x = 8; x + w <= m.w - 8; x += 4) {
        if (m.rects.some(q => x < q[2] + 7 && x + w > q[0] - 7 && y < q[3] + 4 && y + h > q[1] - 4)) continue;
        if (m.circles.some(q => Math.hypot(Math.max(x - q[0], 0, q[0] - x - w), Math.max(y - q[1], 0, q[1] - y - h)) < q[2] + 6)) continue;
        // Aynı boyda en ortalı yer
        const free = Math.min(30, m.gap(x, y + h / 2), m.gap(x + w, y + h / 2));
        if (free > room) { room = free; best = [x, y, x + w, y + h]; }
      }
      if (best) return best;
    }
  }

  // Sahnenin yeri de dolu sayılır; parçacıklar önünde söner.
  const open = (m, q) => ({ ...m,
    rects: [...m.rects, q],
    hit: (x, y, r) => m.hit(x, y, r) || x > q[0] - r && x < q[2] + r && y > q[1] - r && y < q[3] + r,
    gap: (x, y) => Math.min(m.gap(x, y), Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - y, 0, y - q[3])))
  });

  const trace = (x, points, close = true) => {
    x.beginPath();
    for (let i = 0; i < points.length; i += 2) x.lineTo(points[i], points[i + 1]);
    if (close) x.closePath();
  };

  // Hilal ve yıldız; r hilalin yarıçapı
  function crescent(x, cx, cy, r, color, star) {
    x.fillStyle = color;
    x.beginPath(); x.arc(cx, cy, r, .64, 5.64); x.arc(cx + r * .27, cy, r * .8, 5.45, .83, true); x.fill();
    if (!star) return;
    x.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI + i * Math.PI / 5, q = r * (i % 2 ? .19 : .48);
      x.lineTo(cx + r * 1.1 + Math.cos(a) * q, cy + Math.sin(a) * q);
    }
    x.fill();
  }

  // Atatürk'ün imzası, 572 × 205 birim. Kaynak: freesvg.org/ataturk-signature (OpenClipart, CC0); yolu değiştirilmedi.
  const SIGNATURE = "m104.5 198.89c-10.096-1.32-12.861-4.41-10.625-11.87 0.957-3.19 1.652-3.87 4.381-4.29 1.784-0.27 3.404-0.35 3.604-0.17 0.19 0.17-1.29 1.76-3.305 3.53-2.413 2.11-3.553 3.91-3.355 5.28 0.517 3.58 4.425 4.78 14.02 4.31 7.41-0.36 9.84-0.96 16.24-4 9.7-4.61 16.67-11.48 20.73-20.45 2.65-5.83 2.98-7.52 2.55-12.9-1.51-18.83-19.5-32.24-43.32-32.31-5.24-0.02-7.777 0.74-18.498 5.56-12.2 5.47-27.054 10.42-31.297 10.42-1.55 0-8.132 6.72-23.52 24.02-11.753 13.21-21.718 24.24-22.144 24.5-0.4271 0.27-1.6913 0.15-2.8097-0.27-1.7924-0.66 0.2868-3.36 17.548-22.75l19.582-22-6.193-0.6c-6.979-0.68-9.113-2.01-7.502-4.68 1.953-3.23 13.414-9.94 20.672-12.11 3.983-1.18 8.354-2.49 9.713-2.9 1.465-0.44 8.563-7.85 17.439-18.22 17.733-20.718 33.85-36.99 36.63-36.99 1.08 0 1.96 0.218 1.96 0.485s-9.9 11.759-22 25.538c-12.1 13.777-22 25.487-22 26.017 0 0.56 4.871 0.96 11.706 0.96h11.707l9.547-5.66c20.44-12.11 43.44-30.345 44.53-35.295 0.73-3.309 2.51-3.224 2.51 0.12 0 4.681-5.46 9.42-38.4 33.315-5.32 3.86-8.34 6.64-7.5 6.91 0.77 0.25 4.7 1.16 8.74 2.02 27.27 5.85 41.23 25.54 34.29 48.38-2.94 9.68-8.62 15.88-19.47 21.23-8.95 4.41-17.47 6-26.16 4.87zm-56.79-56.51c2.28-0.61 10.673-10.83 10.108-12.3-0.474-1.24-10.55 1.58-16.767 4.69-6.209 3.11-8.407 5.74-6.051 7.24 1.669 1.07 9.29 1.29 12.71 0.37zm26.357-8.66c7.184-2.73 14.933-6.48 14.933-7.24 0-0.26-4.612-0.48-10.25-0.47h-10.25l-4.487 5.46c-2.468 3-4.63 5.88-4.806 6.41-0.359 1.07 5.045-0.44 14.86-4.16zm219.18 54.29c-2.47-1.51-3.25-2.68-3.25-4.91 0-7.68 13.79-12.04 38.25-12.08l10.75-0.02v2.48c0 2.43-0.14 2.48-5.75 1.92-11.67-1.16-37.75 4.75-37.75 8.56 0 3.51 9.07 3.5 39.93-0.04 36.48-4.18 76.77-12.21 130.57-26 52.99-13.58 74.6-21.88 88.3-33.95 12.38-10.91 12.66-23.08 0.78-34.894-4.47-4.438-7.43-6.682-15.58-11.788-9.17-5.744-36.59-17.062-43.69-18.031-7.09-0.969-8.25-0.074-13.92 10.77-5.94 11.345-8.4 12.232-5.56 1.996 1.37-4.917 1.45-6.402 0.43-8.031-1.5-2.399-0.28-4.876 3.28-6.682 1.79-0.906 3.46-4.24 7.02-14 6.64-18.207 6.72-18.585 3.27-14.338-1.56 1.91-9.53 12.71-17.71 24-17.48 24.122-18.26 25.028-21.29 25.028-1.88 0-2.33-0.532-2.31-2.75 0.01-1.512 0.92-4.73 2.02-7.149s1.74-4.653 1.43-4.965c-1.21-1.209-4.2 1.849-9.72 9.938-7.43 10.887-11.11 14.338-13.78 12.908-1.09-0.579-1.97-1.937-1.97-3.017 0-3.208-1.44-2.303-6.42 4.035-2.59 3.3-5.06 6-5.49 6-1.62 0-3.86-3.644-4.53-7.365l-0.69-3.866-8.81 8.616c-4.84 4.738-9.55 8.615-10.45 8.615-2.32 0-3.98-4.221-3.23-8.173 0.35-1.83 4.47-11.157 9.15-20.727 4.67-9.57 8.33-17.572 8.12-17.782-0.37-0.372-8.38 9.62-32.19 40.182-14.83 19.04-15.44 19.52-19.38 15.58-1.9-1.9-2-1.86-7.26 3.41-3.81 3.8-6.41 5.53-9.09 6.03-5.6 1.05-7.1-0.64-6.42-7.26l0.55-5.3-2.68 1.96c-1.47 1.07-6.28 5.15-10.68 9.06-10.6 9.41-21.23 16.69-22.51 15.41-2.1-2.1 10.57-34.34 17.07-43.476 2.3-3.232 2.09-4.657-0.48-3.22-0.86 0.483-11.58 12.74-23.82 27.236-22.82 27.02-27.69 31.57-30.64 28.62-2.44-2.45-1.46-6.95 4.23-19.21 3.01-6.51 5.32-12 5.13-12.2-0.2-0.19-1.85 1.38-3.67 3.49-16.42 19.03-31.06 33.53-42.89 42.49-6.7 5.08-16.51 9.88-20.17 9.88-5.54 0-8.54-6.28-7.49-15.65 0.63-5.57 0.16-5.11-6.29 6.15-2.83 4.95-4.82 8.1-4.43 7 6.72-18.75 19.53-41.22 32.5-57 6.39-7.774 10.06-11.338 17.46-16.97 4.03-3.067 3.52-2.373-2.64 3.583-7.49 7.239-12.83 13.887-11.15 13.887 0.46 0 4.2-3.43 8.32-7.611 12.23-12.458 24.32-20.768 34.85-23.966 7-2.123 9.59-1.804 12.99 1.605 2.54 2.539 3.08 3.937 3.33 8.662l0.3 5.633 4.34-6.205c3.43-4.894 4.63-5.97 5.69-5.09 1.1 0.908 0.45 2.641-3.45 9.294-21.06 35.848-24.08 41.538-24.08 45.328 0 2.69 3.24 1.24 8.68-3.9 8.46-8 34.32-39.373 34.32-41.644 0-0.427-2.69-0.075-5.97 0.78-5.34 1.391-6.04 1.874-6.63 4.584-0.66 2.996-0.68 3.003-1.55 0.651-0.55-1.474-0.5-2.844 0.13-3.6 0.56-0.672 5.59-2.977 11.17-5.121l10.15-3.9 12.6-14.958c22.25-26.415 22.9-26.75 10-5.128-4.9 8.202-8.74 15.076-8.54 15.275 0.19 0.199 18.58-6.229 40.84-14.284l40.49-14.646 8.9-10.562c12.25-14.52 15.06-15.275 6.91-1.856-2.48 4.077-4.5 7.662-4.5 7.966 0 0.305 5.06-1.236 11.25-3.424 6.19-2.189 24.52-8.57 40.74-14.181l29.48-10.202 2.34-4.25c2.48-4.5078 5.19-5.6389 5.19-2.1667 0 1.1457 0.34 1.9337 0.76 1.7497 10.97-4.7804 15.29-6.0365 16.71-4.8571 0.84 0.6979 1.53 2.1999 1.53 3.3377 0 1.9914-0.05 1.9984-1.36 0.2053-1.32-1.7956-1.7-1.7441-10.47 1.4191-8.56 3.088-9.29 3.58-12.31 8.275-1.76 2.745-5.31 10.908-7.9 18.139-6.98 19.54-6.71 17.843-2.8 17.468 2.96-0.283 4.29-1.583 11.6-11.32 5.03-6.709 8.16-11.78 8-13-0.35-2.686-4.7-3.296-6.45-0.904-0.72 0.983-1.31 1.276-1.31 0.652 0-1.607 4.06-4.248 6.52-4.248 1.15 0 2.62 0.54 3.28 1.2 3.24 3.244-0.08 9.984-11.2 22.728l-5.6 6.428 13.75 4.614c17.77 5.963 30.55 12.324 41.71 20.757 14.28 10.789 19.3 19.863 16.53 29.883-1.05 3.81-2.81 6.34-7.92 11.45-10.79 10.77-30.23 19.56-61.64 27.85-8.21 2.17-22.11 6-30.88 8.5-36.9 10.55-82.88 19.71-140.82 28.04-21.79 3.13-28.09 3.24-32.48 0.56zm-84.46-28.94c2.04-1.07 6.28-4.1 9.41-6.75 8.07-6.82 33.39-33.43 40.12-42.16 7.28-9.44 14.88-24.471 14.48-28.609-0.29-2.981-0.41-3.047-5.27-2.87-6.4 0.233-21.81 7.756-33.08 16.158-9.1 6.781-26.21 24.141-30.57 31.001-5.51 8.69-9.68 23.26-8.36 29.24 1.34 6.1 6.34 7.6 13.27 3.99zm100.1-37.5c3.63-2.99 13.66-12.39 22.28-20.88 14.22-14.025 16.12-15.561 20.66-16.65 6.05-1.451 9.17-0.263 9.17 3.495 0 3.336 1.23 3.105 2.84-0.535 0.73-1.65 1.96-3 2.74-3 1.94 0 1.94 0.017-2.58 9-4.76 9.46-5.23 12.84-1.43 10.23 1.57-1.07 38.7-50.29 38.27-50.722-0.2-0.202-14.98 5.041-32.85 11.651s-35.87 13.257-39.99 14.773l-7.5 2.756-10.25 20.142c-9.57 18.8-11.88 25.17-9.11 25.17 0.62 0 4.11-2.45 7.75-5.43zm35.2-13.82c6.85-7.933 13.91-18.285 13.91-20.405 0-2.462-3.95-1.389-7.84 2.134-5.39 4.869-16.16 20.291-16.16 23.151 0 4.42 3.53 2.71 10.09-4.88zm62.77-27c7.36-7.288 13.16-12.35 12.88-11.25-0.27 1.1-1.54 5.476-2.81 9.724s-1.98 8.061-1.57 8.472c0.96 0.953 9.2-8.184 15.3-16.946 2.58-3.712 5.06-6.75 5.52-6.75 1.11 0 1.15-0.152-1.68 6.808-6.42 15.796-0.35 14.411 9.29-2.12 4.66-7.996 8.88-12.415 10.41-10.89 0.47 0.47 1.13 3.183 1.47 6.029 0.33 2.845 1 5.173 1.48 5.173s7.97-9.562 16.64-21.25c15.18-20.447 20.92-28.75 19.89-28.75-2.3 0-81.47 29.702-82.4 30.913-2.21 2.867-21.28 41.013-21.28 42.568 0 3.676 4.36 0.645 16.86-11.731zm29.14-25.75c0-1.289 0.51-1.998 1.25-1.75 0.69 0.229 1.25 1.017 1.25 1.75s-0.56 1.521-1.25 1.75c-0.74 0.248-1.25-0.461-1.25-1.75zm-7.83-0.635c0.2-1.026 0.8-1.753 1.34-1.615 1.46 0.368 1.2 2.512-0.36 3.032-0.87 0.292-1.22-0.202-0.98-1.417zm-107.71 22.031c1.54-1.54 5.93-9.396 5.25-9.396-0.18 0-2.47 2.475-5.08 5.5-2.93 3.403-4.18 5.5-3.26 5.5 0.82 0 2.21-0.722 3.09-1.604zm-159.46 72.564c0-2.66 2.85-6.96 4.62-6.96 1.86 0 1.76 4.02-0.18 6.78-1.94 2.78-4.44 2.88-4.44 0.18z";

  // Her sahne 1 birim yüksek kutuda ince çizgidir; sol alt köşe (0,0), yukarı eksi, w kutunun eni. ink ana çizgi, warm tek vurgu. s sahne saati (sn); s alan sahneler hafifçe kıpırdar, almayanlar (koç, imza) hep durur.
  const SIGNS = {
    // 29 Ekim: dalgalanan bayrak
    flag(x, w, { ink, red, halo }, s) {
      const top = (t, at = s) => -.9 + Math.sin(t * 6.4 + .4 - at * 1.5) * .05 * (.3 + t), edge = [];
      for (let t = 0; t <= 1.001; t += .05) edge.push(.2 + t * 1.25, top(t));
      for (let t = 1; t >= -.001; t -= .05) edge.push(.2 + t * 1.25, top(t) + .74);
      trace(x, edge);
      x.fillStyle = rgba(red, .6); x.fill();
      x.strokeStyle = red; x.stroke();
      crescent(x, .66, -.52 + top(.37) - top(.37, 0), .17, halo, true);
      x.strokeStyle = ink; trace(x, [.2, 0, .2, -.96], false); x.stroke();
    },
    // 30 Ağustos: Kocatepe'de gün doğumu, tepede bayrak
    victory(x, w, { ink, warm, red, halo }, s) {
      glow(x, w * .4, -.3, .5, warm, .3);
      x.strokeStyle = warm; x.beginPath(); x.arc(w * .4, -.3, .24, Math.PI * 1.04, -.12); x.stroke();
      x.strokeStyle = ink;
      x.beginPath(); x.moveTo(.05, -.08); x.bezierCurveTo(w * .2, -.12, w * .24, -.3, w * .4, -.3); x.bezierCurveTo(w * .52, -.3, w * .56, -.46, w * .68, -.46); x.bezierCurveTo(w * .8, -.46, w * .84, -.14, w - .05, -.08); x.stroke();
      const px = w * .68, top = (t, at = s) => -.96 + Math.sin(t * 6.2 + .4 - at * 1.7) * .03 * (.3 + t), edge = [];
      for (let t = 0; t <= 1.001; t += .1) edge.push(px + t * .56, top(t));
      for (let t = 1; t >= -.001; t -= .1) edge.push(px + t * .56, top(t) + .37);
      trace(x, edge);
      x.fillStyle = rgba(red, .6); x.fill(); x.strokeStyle = red; x.stroke();
      crescent(x, px + .21, -.77 + top(.37) - top(.37, 0), .1, halo, true);
      x.strokeStyle = ink; trace(x, [px, -.46, px, -.99], false); x.stroke();
    },
    // 23 Nisan: kuyruklu uçurtma
    kite(x, w, { ink, warm }, s) {
      const turn = .6 + Math.sin(s * .8) * .06, tx = w * .77 - .44 * Math.sin(turn), ty = -.55 + .44 * Math.cos(turn), tail = [];
      for (let t = 0; t <= 1; t += .04) tail.push(tx - t * (tx - w * .09), ty + Math.sin(t * 7.2 - s * 1.2) * .1 * Math.min(1, t * 4) + t * .05);
      x.strokeStyle = ink; trace(x, tail, false); x.stroke();
      x.fillStyle = warm;
      for (const k of [12, 24, 36]) { x.beginPath(); x.arc(tail[k], tail[k + 1], .034, 0, 7); x.fill(); }
      x.save(); x.translate(w * .77, -.55); x.rotate(turn);
      trace(x, [0, -.4, .28, -.08, 0, .44, -.28, -.08]); x.fillStyle = rgba(warm, .16); x.fill(); x.stroke();
      trace(x, [0, -.4, 0, .44], false); x.stroke(); trace(x, [-.28, -.08, .28, -.08], false); x.stroke();
      x.restore();
    },
    // 19 Mayıs: Bandırma vapuru, arkasında doğan güneş
    ship(x, w, { ink, warm }, s) {
      glow(x, w * .68, -.26, .5, warm, .3);
      x.strokeStyle = warm; x.beginPath(); x.arc(w * .68, -.2, .28, Math.PI * 1.32, 0); x.stroke();
      x.strokeStyle = ink;
      x.save(); x.translate(1.03, -.2 + Math.sin(s * 1.2) * .01); x.rotate(Math.sin(s * .9) * .025); x.translate(-1.03, .2);
      x.beginPath(); x.moveTo(.46, -.4); x.lineTo(1.6, -.4); x.quadraticCurveTo(1.56, -.26, 1.46, -.2); x.lineTo(.6, -.2); x.quadraticCurveTo(.5, -.28, .46, -.4); x.stroke();
      trace(x, [.76, -.4, .76, -.54, 1.28, -.54, 1.28, -.4], false); x.stroke();
      trace(x, [.94, -.54, .94, -.8, 1.08, -.8, 1.08, -.54], false); x.stroke();
      x.beginPath(); x.moveTo(1.0, -.9); x.quadraticCurveTo(.88, -.98, .76, -.92); x.stroke();
      x.restore();
      x.beginPath(); for (let t = 0; t <= 1; t += .02) x.lineTo(.12 + t * (w - .24), -.08 + Math.sin(t * 26 + s * 1.1) * .02); x.stroke();
    },
    // Ramazan: iki minare arasında mahya ve hilal
    mosque(x, w, { ink, warm }, s) {
      const cx = w / 2 - .06;
      x.strokeStyle = ink;
      x.beginPath(); x.moveTo(cx - .46, -.04); x.lineTo(cx - .46, -.26); x.lineTo(cx - .3, -.26); x.bezierCurveTo(cx - .32, -.5, cx - .1, -.56, cx, -.64); x.bezierCurveTo(cx + .1, -.56, cx + .32, -.5, cx + .3, -.26); x.lineTo(cx + .46, -.26); x.lineTo(cx + .46, -.04); x.stroke();
      for (const q of [cx - .7, cx + .7]) { trace(x, [q - .035, -.04, q - .035, -.76, q, -.94, q + .035, -.76, q + .035, -.04], false); x.stroke(); }
      for (let i = 1; i < 10; i++) {
        const t = i / 10, px = cx - .7 + 1.4 * t, py = -.8 + .3 * t * (1 - t);
        glow(x, px, py, .06, warm, .45 + .25 * Math.sin(s * 1.3 + i * 1.9));
        x.fillStyle = warm; x.beginPath(); x.arc(px, py, .017, 0, 7); x.fill();
      }
      crescent(x, w - .13, -.78, .1, warm);
    },
    // Kurban: kıvrık boynuzlu koç
    // 10 Kasım: Atatürk'ün imzası
    signature(x, w, { ink }) {
      x.globalAlpha = .9;
      x.fillStyle = ink;
      x.translate(0, -1); x.scale(w / 572, w / 572);
      x.fill(new Path2D(SIGNATURE));
    },
    ram(x, w, { ink, warm }) {
      x.strokeStyle = ink;
      x.beginPath(); x.moveTo(1.2, -.5);
      x.bezierCurveTo(1.2, -.3, 1.08, -.24, .95, -.27); x.bezierCurveTo(.85, -.2, .72, -.2, .64, -.28); x.bezierCurveTo(.44, -.24, .34, -.42, .44, -.54); x.bezierCurveTo(.4, -.7, .56, -.8, .68, -.74); x.bezierCurveTo(.78, -.86, .94, -.84, 1.0, -.76); x.stroke();
      for (const px of [.6, .72, .98, 1.1]) { trace(x, [px, -.25, px, -.05], false); x.stroke(); }
      x.beginPath(); x.moveTo(1.2, -.92); x.bezierCurveTo(1.36, -.92, 1.42, -.74, 1.5, -.62); x.bezierCurveTo(1.48, -.52, 1.34, -.52, 1.26, -.58); x.stroke();
      x.strokeStyle = warm;
      x.beginPath();
      for (let t = 0; t <= 1; t += .03) { const a = -1.2 - t * 7, q = .2 * (1 - t * .8); x.lineTo(1.13 + Math.cos(a) * q, -.74 + Math.sin(a) * q); }
      x.stroke();
    },
    // Cadılar Bayramı: uzaklaşan yarasalar
    bats(x, w, { ink, warm }, s) {
      glow(x, w * .4, -.45, .5, warm, .22);
      const line = x.lineWidth;
      for (const [px, py, k, turn] of [[.36, -.4, 1.35, -.12], [.7, -.74, .85, .16], [.86, -.3, .6, -.22]]) {
        x.save(); x.translate(w * px + Math.sin(s * .6 + px * 9) * .02, py + Math.sin(s * 1.1 + px * 9) * .025); x.rotate(turn); x.scale(k, k * (1 - .14 * Math.sin(s * (3 + px)) ** 2));
        x.lineWidth = line / k; x.strokeStyle = ink; x.fillStyle = rgba(ink, .14);
        x.beginPath(); x.moveTo(-.34, -.07); x.quadraticCurveTo(-.17, -.21, -.06, -.05); x.lineTo(-.045, -.12); x.lineTo(0, -.075); x.lineTo(.045, -.12); x.lineTo(.06, -.05); x.quadraticCurveTo(.17, -.21, .34, -.07); x.quadraticCurveTo(.21, -.06, .16, .06); x.quadraticCurveTo(.06, .01, 0, .13); x.quadraticCurveTo(-.06, .01, -.16, .06); x.quadraticCurveTo(-.21, -.06, -.34, -.07); x.closePath();
        x.fill(); x.stroke();
        x.restore();
      }
    }
  };

  // Günün sahnesi camın içinden soluk seçilir, ışık dizisi odak dışı durur.
  function festive(x, m, day, light) {
    const [c, g] = layer(m.w, m.h, .6);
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
    x.save();
    x.globalAlpha = light ? .8 : .85;
    x.imageSmoothingQuality = "high";
    x.drawImage(c, 0, 0, m.w, m.h);
    x.restore();
  }

  function scene(x, day, light, stage, s) {
    x.save();
    x.translate(stage[0], stage[3]);
    x.scale(stage[3] - stage[1], stage[3] - stage[1]);
    x.lineJoin = x.lineCap = "round";
    x.lineWidth = 1.25 / (stage[3] - stage[1]);
    x.globalAlpha = light ? .62 : .6;
    SIGNS[day.sign[0]](x, day.sign[1], light ? { ink: "#33535e", warm: "#b9781f", red: "#c2454e", halo: "#ffffff" } : { ink: "#e6eee9", warm: "#e8b266", red: "#e0666c", halo: "#e6eee9" }, s);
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
    if (b.type === "burst") { x.restore(); return burst(x, b, light, a); }
    if (b.type === "balloon") {
      const r = b.r;
      x.rotate(Math.sin(b.ph) * .12);
      x.strokeStyle = light ? "rgba(70,90,100,.5)" : "rgba(230,240,240,.45)";
      x.lineWidth = .6;
      x.beginPath(); x.moveTo(0, r * 1.3); x.bezierCurveTo(r * .5, r * 1.9, -r * .5, r * 2.2, 0, r * 2.7); x.stroke();
      x.beginPath(); x.moveTo(0, r * 1.22); x.bezierCurveTo(-r * 1.35, r * .35, -r * 1.1, -r * 1.15, 0, -r * 1.15); x.bezierCurveTo(r * 1.1, -r * 1.15, r * 1.35, r * .35, 0, r * 1.22);
      x.fillStyle = rgba(b.color, .28); x.fill();
      x.strokeStyle = b.color; x.lineWidth = .9; x.stroke();
      return x.restore();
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

  // Havai fişek: hızla açılır, hava direnciyle yavaşlar, yerçekimiyle süzülür ve titreyerek söner. Yazıya gelen kıvılcım çizilmez.
  function burst(x, b, light, a) {
    const { m } = pane, t = b.age, left = 1 - t / b.life;
    if (t < 0 || left <= 0) return;
    const at = (q, k) => { const d = (1 - Math.exp(-3.1 * k)) / 3.1 * q[1]; return [b.x + Math.cos(q[0]) * d, b.y + Math.sin(q[0]) * d + 7 * k * k]; };
    x.save();
    if (t < .35) glow(x, b.x, b.y, 16, b.color, (1 - t / .35) * .8);
    b.rays.forEach((q, i) => {
      const [px, py] = at(q, t), [ox, oy] = at(q, Math.max(0, t - .13 - .1 * t));
      if (m.gap(px, py) < 3 || m.gap(ox, oy) < 3) return;
      const fade = .8 * Math.min(1, left * 1.9) * (left < .45 ? .45 + .55 * Math.abs(Math.sin(t * 17 + i * 2.1)) : 1) * a;
      x.globalAlpha = fade * .75;
      x.strokeStyle = q[2] ? b.color : b.mate;
      x.lineWidth = .8;
      x.beginPath(); x.moveTo(ox, oy); x.lineTo(px, py); x.stroke();
      x.globalAlpha = fade;
      x.fillStyle = light ? x.strokeStyle : mix(b.color, "#ffffff", .55);
      x.beginPath(); x.arc(px, py, 1.05, 0, 7); x.fill();
    });
    x.restore();
  }

  const veiled = (m, b) => b.type === "burst" ? 1 : (b.alpha ?? 1) * Math.max(0, Math.min(1, (m.gap(b.x, b.y) - b.r * 1.5 - 1) / 9));

  // R: sahne kurulurken sabit tohumlu, hareket sırasında rastgele sayı üretir.
  function carrier(type, m, light, season, R) {
    const pal = ["lamp", "ember", "paper", "balloon", "burst"].includes(type) ? DAY[spec.day].ink[+light] : SEASON[season].leaf[+light];
    const r = { lamp: [1.5, 2.7], ember: [.9, 1.9], paper: [1.9, 3.4], balloon: [5.5, 8.5], burst: [15, 15], leaf: [4.6, 7.6], petal: [2.4, 3.9], seed: [4, 6], flake: [1.4, 6], dust: [.45, 1.2], spark: [1, 2.1] }[type];
    const z = R(0, 1), b = { type, x: R(0, m.w), y: R(0, m.h), z, r: r[0] + (r[1] - r[0]) * (type === "flake" ? z ** 1.7 : z), rot: R(0, 6.2), turn: R(-1, 1), flip: 1, ph: R(0, 6.2), beat: R(.6, 1.5), color: pal[Math.floor(R(0, type === "petal" ? 3 : pal.length))] };
    b.alpha = type === "balloon" || type === "paper" ? .7 : type === "flake" ? .45 + .5 * R(0, 1) : type === "dust" ? .35 + .5 * z : type === "spark" ? R(.3, .9) : .92;
    if (type === "burst") {
      // Patlama yeri yazılara en uzak rastgele nokta, diğerlerinden ayrı
      let best = -1;
      for (let i = 0; i < 40; i++) {
        const px = R(24, m.w - 24), py = R(18, m.h - 18), far = Math.min(m.gap(px, py), 30, ...flecks.filter(q => q.type === "burst" && q !== b).map(q => Math.hypot(q.x - px, q.y - py) / 2.4));
        if (far > best) { best = far; b.x = px; b.y = py; }
      }
      const force = R(78, 122), n = Math.round(R(24, 34));
      b.mate = mix(b.color, "#fff0c8", .55);
      b.rays = Array.from({ length: n }, (_, i) => [i / n * 6.283 + R(-.09, .09), force * (i % 3 ? R(.86, 1.05) : R(.4, .62)), i % 3]);
      b.life = R(1.9, 2.7);
      b.age = R(.35, 1.1);
    }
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
        if (flecks.length >= day.put[0][1]) break;
        if (tx < 6 || ty < 6 || tx > m.w - 6 || ty > m.h - 6 || m.gap(tx, ty) < 9 || flecks.some(q => Math.hypot(q.x - tx, q.y - ty) < 13)) continue;
        flecks.push({ ...carrier("lamp", m, light, season, rr), x: tx, y: ty });
      }
    } else for (const [type, n] of day?.put || []) put(type, type === "burst" ? n : Math.round(n * Math.max(.7, area)), type !== "burst");
    if (kind === "snow") put("flake", Math.round(74 * area * amount));
    if (kind === "wind") { put("dust", Math.round(26 * area)); put(carry === "spark" ? "flake" : carry, carry === "spark" ? 14 : 5, true); }
    if ((kind === "clear" || kind === "cloudy") && spec.day !== "dogum_gunu") put(carry, carry === "spark" ? 9 : 2, true);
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
    const p = { ...base, d: base.d.map(color => mix(color, S.t[+light], k)), b: [...base.b.map(([color, ...at]) => [mix(color, S.g[+light][0], k * .7), ...at]), [mix(base.d[2], S.g[+light][0], Math.min(1, k * 2)), 340, 40, 44], [mix(base.d[2], S.g[+light][1], Math.min(1, k * 2)), 16, 226, 48]] };
    const leafy = { clear: .95, cloudy: .85, wind: .85, snow: .7, night: .5, fog: .4 }[kind] || .6;
    const [src, back] = layer(m.w, m.h, .5);
    backdrop(back, p, m, sx, sy);
    // Günün sahnesi en geniş boşluğa oturur; dallar orayı açık bırakır.
    const stage = day?.sign && place(m, day.sign[1]);
    const [c, x] = layer(m.w, m.h, scale);
    backdrop(x, p, m, sx, sy);
    if (kind === "clear") sunlight(x, p, m, sx, light, phase);
    const veil = x.createLinearGradient(0, 0, 0, m.h), tone = light ? "244,249,251" : "8,18,26";
    veil.addColorStop(0, `rgba(${tone},${p.s + .22})`);
    veil.addColorStop(.72, `rgba(${tone},${p.s + (1 - m.open) * .12})`);
    veil.addColorStop(1, `rgba(${tone},${m.open * .02 + (1 - m.open) * (p.s + .24)})`);
    x.fillStyle = veil;
    x.fillRect(0, 0, m.w, m.h);
    garden(x, stage ? { ...m, rects: [...m.rects, stage] } : m, season, light, leafy * (light ? .9 : .8));
    if (day) festive(x, stage ? open(m, stage) : m, day, light);
    const moving = stage && SIGNS[day.sign[0]].length > 3;
    if (stage && !moving) scene(x, day, light, stage, 0);
    if (kind === "rain" || kind === "nrain") drops(m, amount, 0, 5.4);
    else if (kind === "storm") drops(m, 1.4, .2, 6.2);
    else if (kind === "snow") { rime(x, m, light, 1); bank(x, m, light); }
    else if (kind === "fog") fog(x, src, m, light, scale);
    else if (kind === "wind") drops(m, .22, .5, 2);
    else if (kind === "night") moon(x, m, sx);
    if ((season === "winter" || season === "frost") && kind !== "snow") rime(x, m, light, .62);
    if (WET.includes(kind)) stick(x, m, light, season);
    populate(kind, stage ? open(m, stage) : m, light, season, amount);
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
    pane = { x, src, m: stage ? open(m, stage) : m, light, bare, scale, season, lean: kind === "storm" ? -.22 : 0, sign: moving && { day, stage, s: 0, wait: 0 } };
    if (moving) scene(x, day, light, stage, 0);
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
    if (!loop && (runners.length || growing.length || flecks.length || pane.sign)) wake();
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
    // Sahne yavaştır; saniyede 15 kare yeter.
    const { sign } = pane;
    if (sign && (sign.wait += dt) >= 62) {
      sign.s += sign.wait / 1000;
      sign.wait = 0;
      dirty.push([sign.stage[0] - 3, sign.stage[1] - 3, sign.stage[2] + 3, sign.stage[3] + 3]);
    }
    repaint(dirty);
    if (runners.length || growing.length || flecks.length || pane.sign) loop = requestAnimationFrame(tick);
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
      if (b.type === "burst") {
        b.age += s;
        if (b.age > b.life) { flecks[i] = { ...arrive("burst"), age: 0, wait: any(.2, 2.2) }; continue; }
        b.a = 1;
        mark(b);
        continue;
      }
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
        else if (b.type === "balloon") { b.vx = breeze * near * .7 + Math.sin(b.ph * .7) * 4; b.vy = -(6 + b.z * 9); }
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
        if (b.y > m.h + 12 || b.x > m.w + 14 || b.x < -14 || b.y < -26) { flecks[i] = arrive(b.type); continue; }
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
    else if (type === "burst") return b;
    else { b.y = type === "balloon" ? m.h + 14 : type === "ember" ? m.h + 10 : -12; b.x = any(-10, m.w); }
    b.wait = type === "paper" ? any(0, 1.2) : type === "ember" || type === "balloon" ? any(0, 3) : type === "flake" || type === "dust" ? any(0, 1.6) : windy ? any(.2, 3) : any(1.5, 9);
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
    const { x, bare, scale, m, light, sign } = pane, all = [...beads, ...growing, ...runners];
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
      if (sign) scene(x, sign.day, light, sign.stage, sign.s);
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
