// Bugün şeridi: hava durumu camın arkasından görünür. Sahne yerleşim değişince bir kez çizilir, sürekli çizim döngüsü yoktur.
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
  // Açık havada günün saati yalnız güneşin rengini değiştirir.
  const SUN_TINT = { morning: "#f2a58c", evening: "#ea8a4e" };
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let host, canvas, spec, key, frame, timer, lanes = [], blocked, lastFlash = 0, seed = 1;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rr = (a, b) => a + rnd() * (b - a);
  const rgba = (hex, a) => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join()},${a})`;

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
    // Yazıların altında kalan boşluk: Sade panelde 0'a yaklaşır, alttaki parlak öğeler o oranda geri çekilir.
    const low = Math.max(0, ...rects.map(q => q[3]));
    return { w, h, rects, circles, hit, open: Math.max(0, Math.min(1, (h - low - 12) / 44)) };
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
  function drop(x, src, m, cx, cy, r, light, tilt = 0) {
    const wob = Array.from({ length: 10 }, () => rr(-1, 1)), tall = rr(1.05, 1.35);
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

  function drops(x, src, m, light, amount, tilt, max) {
    const placed = [], low = m.h - 62, area = m.w * m.h / 91500;
    const put = (cx, cy, r) => {
      if (cy > m.h - r || m.hit(cx, cy, r * 1.4) || placed.some(q => Math.hypot(q[0] - cx, q[1] - cy) < q[2] + r + 1.2)) return;
      placed.push([cx, cy, r]);
      drop(x, src, m, cx, cy, r, light, tilt * rr(.4, 1.7));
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

  function frost(x, m, light) {
    const ink = light ? "74,120,152" : "232,245,255", W = m.w, H = m.h, bank = .3 + .7 * m.open;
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
    for (let i = 0; i < 40; i++) {
      const cx = rr(4, W - 4), cy = rr(4, H - 40), r = 1.4 + 5 * rnd() ** 2.2;
      if (!m.hit(cx, cy, r)) glow(x, cx, cy, r, light ? "#8fb2c9" : "#e6f1f9", rr(.4, .85));
    }
    x.lineCap = "round";
    const reach = .55 + .45 * m.open;
    for (const left of [true, false]) {
      const spread = rr(44, 78), turn = left ? 1 : -1;
      for (let i = 0; i < 17; i++) {
        const angle = rr(-1.4, .05), len = rr(12, 46) + 40 * rnd() ** 2;
        branch(left ? -3 : W + 3, H + 2 - spread * rnd() ** 1.3, left ? angle : Math.PI - angle, len * reach, rr(.6, 1.15), 2);
      }
      for (let i = 0; i < 3; i++) branch(left ? -3 : W + 3, rr(.25, .7) * H, turn > 0 ? rr(-.8, .5) : Math.PI - rr(-.8, .5), rr(7, 20) * reach, .7, 2);
    }
    // Alt kenarda düzensiz biriken yumuşak kar
    const hills = Array.from({ length: 9 }, (_, i) => (i === 0 || i === 8 ? rr(9, 17) : rr(0, 11)) * bank);
    for (const [up, alpha] of [[9, .16], [6, .3], [3, .5], [0, .9]]) {
      const top = i => H - 2 - up * bank - hills[i], step = W / 8;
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
    f.lineCap = "round";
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
      f.lineWidth = rr(1.5, 4.2);
      f.beginPath();
      f.moveTo(...line[0]);
      for (let i = 1; i < line.length - 1; i++) f.quadraticCurveTo(...line[i], (line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2);
      f.stroke();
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
      if (!i) drop(x, src, m, cx, y, rr(1.9, 3.7), light);
      else if (rnd() < .55) drop(x, src, m, cx + rr(-1, 1), y, rr(.5, 1.3), light);
    });
  }

  function wind(x, src, m, light) {
    x.lineCap = "round";
    const tone = light ? "60,105,115" : "222,242,242";
    for (let gust = 0; gust < 15; gust++) {
      const gx = rr(-.1, .95) * m.w, gy = gust < 9 ? rr(m.h - 66, m.h - 4) : rr(6, m.h - 60), slope = rr(-.16, .05);
      for (let i = Math.round(rr(2, 9)); i--;) {
        const cx = gx + rr(-34, 34), cy = gy + rr(-13, 13), len = 5 + 44 * rnd() ** 1.8, rise = len * (slope + rr(-.04, .04)), bend = rr(-2.5, 2.5);
        if (cy > m.h - 3 || [0, .25, .5, .75, 1].some(t => m.hit(cx + len * t, cy + rise * t, 4))) continue;
        const g = x.createLinearGradient(cx, 0, cx + len, 0);
        g.addColorStop(0, `rgba(${tone},0)`);
        g.addColorStop(rr(.6, .9), `rgba(${tone},${rr(.15, .6)})`);
        g.addColorStop(1, `rgba(${tone},0)`);
        x.strokeStyle = g;
        x.lineWidth = rr(.35, 1.1);
        x.beginPath(); x.moveTo(cx, cy); x.quadraticCurveTo(cx + len * .55, cy + rise * .5 + bend, cx + len, cy + rise); x.stroke();
        const bx = cx + rr(-22, 22), by = cy + rr(-8, 8);
        if (rnd() < .45 && by < m.h - 3 && !m.hit(bx, by, 3)) drop(x, src, m, bx, by, rr(.6, 2), light, rr(1, 1.7));
      }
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
    for (let i = 0; i < 120; i++) {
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
    const { kind, light, amount, phase } = spec, p = (light && LIGHT[kind]) || DARK[kind], sx = m.w / 366, sy = m.h / 250;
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
    if (kind === "rain" || kind === "nrain") drops(x, src, m, light, amount, 0, 5.4);
    else if (kind === "storm") drops(x, src, m, light, 1.4, .2, 6.2);
    else if (kind === "snow") frost(x, m, light);
    else if (kind === "fog") fog(x, src, m, light, scale);
    else if (kind === "wind") wind(x, src, m, light);
    else if (kind === "night") moon(x, m, sx);
    c.dataset.glass = kind;
    canvas = c;
    host.replaceChildren(c);
    // Tek damlanın süzüleceği, yazıya değmeyen dikey boşluklar
    lanes = [];
    blocked = m.hit;
    if (kind === "rain" || kind === "nrain" || kind === "storm" || kind === "fog") for (let cx = 10; cx < m.w - 10; cx += 6) {
      let y = m.h - 12;
      while (y > 8 && !m.hit(cx, y, 6)) y -= 4;
      if (m.h - 12 - y > 44) lanes.push([cx, y + 8, m.h - 14]);
    }
    motion();
  }

  const canMove = () => spec && lanes.length && !document.hidden && !reduced?.matches
    && host.classList.contains("in-view") && !host.classList.contains("still") && canvas?.isConnected;

  function motion() {
    if (!canMove()) { clearTimeout(timer); timer = 0; }
    else if (!timer) timer = setTimeout(slide, canvas.dataset.run ? (spec.kind === "fog" ? 4000 : 1800) + Math.random() * 3200 : 1200);
  }

  // Damla takıla takıla iner: yolu kıvrılır, durup hızlanır; boyu, hızı ve mesafesi her seferinde değişir.
  function slide() {
    timer = 0;
    if (!canMove()) return;
    canvas.dataset.run = 1;
    run(0);
    if (Math.random() < .35) run(500 + Math.random() * 1500);
    if (spec.kind === "storm" && Date.now() - lastFlash > 20000) {
      lastFlash = Date.now();
      add("i", "glass-flash").animate([{ opacity: 0 }, { opacity: .5, offset: .4 }, { opacity: 0 }], { duration: 2400, easing: "ease-in-out" }).onfinish = event => event.target.effect.target.remove();
    }
    motion();
  }

  function add(tag, name) {
    const el = tag === "svg" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
    el.setAttribute("class", name);
    host.append(el);
    return el;
  }

  function run(delay) {
    const any = (a, b) => a + Math.random() * (b - a);
    const [lane, top, end] = lanes[Math.floor(Math.random() * lanes.length)], room = end - top;
    const len = Math.min(room, any(40, 170)), size = any(1, 1.65), lean = spec.kind === "storm" ? -.2 : 0;
    let x = lane, y = top + any(0, room - len), clock = 0, turn = any(-.4, .4);
    const stop = y + len, points = [[x, y, 0]];
    while (y < stop - 1) {
      if (Math.random() < .35) { clock += any(250, 1100); points.push([x, y += any(.2, 1), clock]); }
      const step = Math.min(any(7, 34), stop - y);
      turn = Math.max(-.45, Math.min(.45, turn + any(-.35, .35)));
      const side = x + step * (turn + lean);
      y += step;
      if (blocked(side, y, 5 * size)) turn = -turn;
      else x = side;
      if (blocked(x, y, 4.5 * size)) { y -= step; break; }
      clock += step * any(9, 32);
      points.push([x, y, clock]);
    }
    if (clock < 300) return;
    const at = p => p[2] / clock, ease = "cubic-bezier(.45,0,.7,1)";
    const time = { delay, duration: clock, fill: "both" };
    const svg = add("svg", "glass-trail");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const d = points.slice(1).map((p, i, all) => { const n = all[i + 1]; return n ? `Q${p[0]} ${p[1]} ${(p[0] + n[0]) / 2} ${(p[1] + n[1]) / 2}` : `L${p[0]} ${p[1]}`; }).join("");
    path.setAttribute("d", `M${points[0][0]} ${points[0][1]}${d}`);
    path.setAttribute("stroke-width", (1.4 * size).toFixed(2));
    svg.append(path);
    const total = path.getTotalLength(), fall = points[points.length - 1][1] - points[0][1];
    path.style.strokeDasharray = total;
    path.animate(points.map(p => ({ offset: at(p), easing: ease, strokeDashoffset: total * (1 - (p[1] - points[0][1]) / fall) })), time);
    const parts = [svg];
    // Geride kalan küçük damlacıklar, damla geçtikten sonra belirir
    points.slice(1, -1).forEach(p => {
      if (Math.random() < .4) return;
      const dot = add("i", "glass-dot"), r = any(1, 2.4) * size;
      Object.assign(dot.style, { left: `${p[0] - r / 2 + any(-.8, .8)}px`, top: `${p[1] - r - 3}px`, width: `${r}px`, height: `${r * any(1, 1.4)}px` });
      dot.animate([{ opacity: 0 }, { opacity: 1 }], { delay: delay + p[2] + 120, duration: 200, fill: "both" });
      parts.push(dot);
    });
    const bead = add("i", "glass-bead");
    bead.animate(points.map(p => ({ offset: at(p), easing: ease, transform: `translate(${(p[0] - 3.5).toFixed(1)}px,${(p[1] - 6).toFixed(1)}px) scale(${size.toFixed(2)})` })), time);
    bead.animate([{ opacity: 0 }, { opacity: 1 }], { delay, duration: 250, fill: "both" });
    parts.push(bead);
    parts.forEach(el => {
      el.animate([{ opacity: el === svg || el === bead ? 1 : .9 }, { opacity: 0 }], { delay: delay + clock + any(900, 2600), duration: 1500, fill: "forwards" }).onfinish = () => el.remove();
    });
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
    lanes = [];
    blocked = null;
  }

  return { show, clear, motion };
})();
