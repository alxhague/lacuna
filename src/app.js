/* Lacuna on a screen: drawing, touch, turn flow. Rules live in logic.js. */
(function () {
  'use strict';
  var L = LacunaLogic, AI = LacunaAI, SH = LacunaShapes, A = window.LACUNA_ASSETS;
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), ctx = stage.getContext('2d'), probe = $('probe');
  var seatEl = [$('seat0'), $('seat1')], menuBtn = $('menuBtn'), titleEl = $('title');
  var NAMES = ['Gold', 'Silver'], KEYS = ['gold', 'silver'];
  var COLOR_WORD = A.flowers.map(function (f) { return f.name; });
  var METAL = ['#F2B93B', '#CDD3DB'];
  var CREAM = A.lineColor, CLOTH = '#090405';
  var SERIF = '"Signifier","Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,serif';
  var RING_OUT = 273.6;          // outer edge of the last ripple, mm
  var MAT_HALF = 304.8;          // the cloth mat is 24 inches square
  var reduceMotion = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  L.setShapes(A.flowers.map(function (f) { return SH.polygon(f.sil, L.FLOWER_R / 100, 6); }));
  var PATH = A.flowers.map(function (f) { return { sil: new Path2D(f.sil), lines: new Path2D(f.lines) }; });

  // ------------------------------------------------------------------ small helpers
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeBack(t) { var c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function now() { return performance.now(); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, reduceMotion ? Math.min(ms, 60) : ms); }); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  // ------------------------------------------------------------------ saved preferences and game
  var store = {
    get: function (k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage may be unavailable */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  // skill: the computer's level, 1 to 6. first: who places first against it ('turns', 'you' or 'computer').
  // pace: how fast the count plays (0 slow, 1 steady, 2 quick); paceSet: the player chose it, in Settings.
  // lastStart, aiStart: who started the last game, to take turns.
  var OLD_LEVEL = [2, 4, 5];      // the three levels this page had before there were six: easy, medium, hard
  var prefs = (function () {
    var kept = store.get('lacuna.prefs.v1') || {}, p = Object.assign({ sound: true, skill: 3, first: 'turns', pace: 0, paceSet: false, lastStart: -1, aiStart: -1, awards: 'now' }, kept);
    if (kept.skill == null && kept.level != null) p.skill = OLD_LEVEL[kept.level] || 3;
    delete p.level;
    p.skill = clampSkill(p.skill); if (['turns', 'you', 'computer'].indexOf(p.first) < 0) p.first = 'turns';
    // The count plays slow unless the player has picked a pace. A pace kept from before slow became the usual one was
    // never picked: it was written along with everything else the first time a game began.
    if (!p.paceSet || !(p.pace >= 0 && p.pace <= 2)) { p.pace = 0; p.paceSet = false; }
    if (['now', 'end', 'off'].indexOf(p.awards) < 0) p.awards = 'now';      // achievements are announced right away, at the end of the game, or never
    return p;
  })();
  function clampSkill(v) { v = Math.round(+v); return v >= 1 && v <= AI.NLEVELS ? v : 3; }
  function savePrefs() { store.set('lacuna.prefs.v1', prefs); }

  // ------------------------------------------------------------------ game + view state
  var G = null;                 // { state, mode: '2p' (across the table) | 'ai' (one player), skill, token, daily: its date if it is a daily game }
  var V = { fl: [], pawnT0: [] };   // per-flower view records; drop time per placed pawn
  var ui = freshUI();
  var fx = { ripples: [], won: {}, final: false, pourUntil: 0 };
  var cnt = null;               // the end-of-game count while it plays, and the territory map it leaves behind
  var CK = { v0: 0, stamp: 0, rate: 1 }, waiting = null;      // the count's own clock, and the one step waiting on it
  var screen = 'title';
  var LO = null, bg = null, sprites = {}, IMG = {};
  var animUntil = 0, rafId = 0, dirty = true;

  // sel: the clear line the pawn in hand is snapped to ({line, t}); cur: where the pawn floats when it is on no line;
  // alts: other clear lines within reach of the same spot; held: a finger is down.
  function freshUI() { return { held: false, sel: null, cur: null, alts: [], drag: null, enter: null, back: null, auto: null, bonus: -1, flash: null, lock: false, note: null, noteUntil: 0, think: -1, lastTick: 0, tapFlower: -1 }; }
  function isHuman(p) { return G.mode === '2p' || p === 0; }
  function across() { return G ? G.mode === '2p' : false; }        // two players sit across the device; one player sits alone

  // ------------------------------------------------------------------ layout
  function computeLayout() {
    var W = window.innerWidth, H = window.innerHeight, pr = probe.getBoundingClientRect();
    var safe = { l: Math.max(0, pr.left), t: Math.max(0, pr.top), r: Math.max(0, W - pr.right), b: Math.max(0, H - pr.bottom) };
    var aw = Math.max(200, W - safe.l - safe.r), ah = Math.max(200, H - safe.t - safe.b);
    var portrait = ah >= aw, S = portrait ? aw : ah, Lg = portrait ? ah : aw;
    var full = Math.min(W, H) >= 780;                       // big tablets: show the whole cloth mat
    var Tmin = full ? clamp(S * 0.185, 120, 170) : clamp(S * 0.2, 128, 150);
    var B = Math.max(Math.min(S, 200), Math.min(S, Lg - 2 * Tmin)), T = (Lg - B) / 2;
    var Rvis = full ? MAT_HALF : 252;                        // otherwise fill the screen with the pool itself
    var k = (B - (full ? 0 : 4)) / (2 * Rvis);
    var lo = { W: W, H: H, safe: safe, portrait: portrait, full: full, B: B, T: T, k: k,
               dpr: Math.min(3, window.devicePixelRatio || 1) };
    lo.bx = portrait ? safe.l + (aw - B) / 2 : safe.l + T;
    lo.by = portrait ? safe.t + T : safe.t + (ah - B) / 2;
    lo.bcx = lo.bx + B / 2; lo.bcy = lo.by + B / 2;
    lo.clearR = RING_OUT * k + 7;                            // keep-out circle around the pool
    lo.flower = 2 * L.FLOWER_R * k; lo.pawn = 2 * L.PAWN_R * k;
    lo.hitR = Math.max(L.FLOWER_R * k * 2.1, 22);
    var ac = across(), rects;
    if (portrait) rects = [{ x: safe.l, y: lo.by + B, w: aw, h: T }, { x: safe.l, y: safe.t, w: aw, h: T }];
    else rects = [{ x: lo.bx + B, y: safe.t, w: T, h: ah }, { x: safe.l, y: safe.t, w: T, h: ah }];
    lo.seats = rects.map(function (r, p) {
      var s = { p: p, cx: r.x + r.w / 2, cy: r.y + r.h / 2, rot: 0, tall: false, flipY: false, mirrorX: false };
      if (portrait) { s.lw = r.w; s.lh = r.h; if (p === 1) { if (ac) s.rot = Math.PI; else s.flipY = true; } }
      else if (ac) { s.lw = r.h; s.lh = r.w; s.rot = p === 0 ? -Math.PI / 2 : Math.PI / 2; }
      else { s.lw = r.w; s.lh = r.h; s.tall = true; s.mirrorX = p === 0; }
      s.items = s.tall ? layoutTall(lo, s) : layoutWide(lo, s);
      return s;
    });
    return lo;
  }

  // Seat-local frame for the wide layout: x runs along the player's edge, y=0 is the mat side, y=lh the player's edge.
  function layoutWide(lo, s) {
    var lw = s.lw, lh = s.lh, B = lo.B, R = lo.clearR, m = clamp(lw * 0.035, 12, 26), edge = lh - 8;
    function top(xa, xb) {                                    // how close to the mat may things at xa..xb come?
      if (lo.full) return 6;
      var cx = lw / 2, dx = xa <= cx && cx <= xb ? 0 : Math.min(Math.abs(xa - cx), Math.abs(xb - cx));
      var y = dx >= R ? -Infinity : -B / 2 + Math.sqrt(R * R - dx * dx);
      return Math.max(y, -B * 0.2);
    }
    var cMax = lo.full ? 24 : 22, c = clamp((lh - 14) / 7.95, 8, cMax), gx = 0, i;
    for (i = 0; i < 4; i++) { gx = lw - m - 7 * c; c = clamp((edge - top(gx, gx + 7 * c)) / 7.95, 8, cMax); }
    gx = lw - m - 7 * c;
    var grid = { x: gx, y: edge - 7.95 * c, c: c };
    var bandTop = Math.max(top(m, gx - m), 0), bandH = edge - bandTop, leftW = gx - 2 * m;
    var menuInRow = lo.full && s.p === 0, menuW = menuInRow ? 50 : 0;
    var ROW = 44, NEED = 44 + 8 + 110;                        // a cancel button and "Place pawn"
    var sz = clamp(bandH * 0.24, 18, 32), gap = sz * 0.14, w6 = 6 * sz + 5 * gap, sayTop = bandTop + 4;
    var rack, acts, say, rowH;
    if (leftW - w6 - 14 - menuW >= NEED + 24) {               // roomy: pawns, then buttons, on one row
      rowH = Math.max(sz, ROW);
      rack = { x: m, y: edge - rowH / 2 - sz / 2, s: sz, gap: gap, cols: 6 };
      acts = { x: m + w6 + 14, y: edge - rowH / 2 - ROW / 2, w: leftW - w6 - 14 - menuW, h: ROW };
      say = { x: m, y: sayTop, w: leftW, h: edge - rowH - 8 - sayTop };
    } else if (bandH >= 124) {                                // tall phone trays: buttons sit above the pawns
      if (w6 > leftW) { sz = leftW / (6 + 5 * 0.14); gap = sz * 0.14; w6 = leftW; }
      rowH = sz + 2;
      rack = { x: m, y: edge - sz - 2, s: sz, gap: gap, cols: 6 };
      acts = { x: m, y: rack.y - 10 - ROW, w: leftW, h: ROW };
      say = { x: m, y: sayTop, w: leftW, h: acts.y - 6 - sayTop };
    } else {                                                  // tight: pawns stack three by two beside the buttons
      sz = clamp((ROW - 2) / 2.14, 14, 19); gap = sz * 0.14; rowH = ROW;
      var w3 = 3 * sz + 2 * gap, h3 = 2 * sz + gap;
      rack = { x: m, y: edge - ROW / 2 - h3 / 2, s: sz, gap: gap, cols: 3 };
      acts = { x: m + w3 + 8, y: edge - ROW, w: leftW - w3 - 8, h: ROW };
      say = { x: m, y: sayTop, w: leftW, h: edge - ROW - 8 - sayTop };
    }
    acts.col = false; acts.tight = acts.w < 200;
    // once every pawn is on the mat the buttons may use the whole strip
    var oy = Math.min(acts.y, rack.y);
    acts.over = { x: m, y: oy, w: leftW - menuW, h: edge - oy };
    var fs = clamp(bandH * 0.135, 14, 21);
    if (say.h < fs * 1.27 * 2) fs = Math.max(12, say.h / (1.27 * 2));
    say.fs = fs;
    // menu button: on the pawn row when the whole mat is showing, otherwise in the free corner beside the pool
    var menu = s.p !== 0 ? null : menuInRow ? { x: gx - m - 22, y: edge - rowH / 2 } : { x: 28, y: -28 };
    var it = { grid: grid, rack: rack, acts: acts, say: say, menu: menu };
    if (s.flipY) {                                           // upright seat with the mat below it: mirror the boxes
      var rk = Math.ceil(6 / rack.cols) * rack.s + (Math.ceil(6 / rack.cols) - 1) * rack.gap;
      grid.y = lh - (grid.y + 7.95 * c); rack.y = lh - (rack.y + rk); acts.y = lh - (acts.y + acts.h); say.y = lh - (say.y + say.h);
      acts.over.y = lh - (acts.over.y + acts.over.h);
      if (menu) menu.y = lh - menu.y;
    }
    return it;
  }

  // Upright column beside the mat (playing side by side in landscape). Works in a frame with the mat to the right.
  function layoutTall(lo, s) {
    var lw = s.lw, lh = s.lh, B = lo.B, R = lo.clearR, m = 12, cy = lh / 2;
    function wide(ya, yb) {
      if (lo.full) return lw - 2 * m;
      var dy = ya <= cy && cy <= yb ? 0 : Math.min(Math.abs(ya - cy), Math.abs(yb - cy));
      var x = dy >= R ? Infinity : lw + B / 2 - Math.sqrt(R * R - dy * dy);
      return Math.min(x, lw + B * 0.2) - m;
    }
    var y = 10, menu = null, c = 14, i;
    for (i = 0; i < 4; i++) c = clamp(wide(y, y + 7.95 * c) / 7, 8, 22);
    if (s.p === 0) {
      if (wide(y, y + 44) - 7 * c >= 52) menu = { x: m + 7 * c + 8 + 22, y: y + 22 };
      else { menu = { x: m + 22, y: y + 22 }; y += 44 + 6; for (i = 0; i < 4; i++) c = clamp(wide(y, y + 7.95 * c) / 7, 8, 22); }
    }
    var grid = { x: m, y: y, c: c };
    var btnH = 44, rowOK = wide(lh - 10 - btnH, lh - 10) >= 44 + 10 + 118;
    var ah = rowOK ? btnH : btnH * 2 + 10;
    var acts = { x: m, y: lh - 10 - ah, w: Math.min(230, wide(lh - 10 - ah, lh - 10)), h: ah, col: !rowOK };
    acts.tight = acts.w < (rowOK ? 200 : 132);
    var fs = clamp(lw * 0.12, 14, 19), sh = fs * 1.27 * (wide(acts.y - 90, acts.y - 8) < 130 ? 5.2 : 4);
    var say = { x: m, y: acts.y - 8 - sh, w: Math.min(250, wide(acts.y - 8 - sh, acts.y - 8)), h: sh, fs: fs };
    var sz = clamp(lw * 0.2, 20, 32), gap = sz * 0.14;
    var oneRow = wide(say.y - 12 - sz, say.y - 12) >= 6 * sz + 5 * gap;
    var rackH = oneRow ? sz : 2 * sz + gap;
    var rack = { x: m, y: say.y - 12 - rackH, s: sz, gap: gap, cols: oneRow ? 6 : 3 };
    var roomMid = rack.y - 12 - grid.y;                       // squeeze the grid if the column is short
    if (7.95 * grid.c > roomMid) grid.c = Math.max(7, roomMid / 7.95);
    var it = { grid: grid, rack: rack, acts: acts, say: say, menu: menu };
    if (s.mirrorX) {
      grid.x = lw - grid.x - 7 * grid.c; rack.x = lw - rack.x - (rack.cols * sz + (rack.cols - 1) * gap);
      acts.x = lw - acts.x - acts.w; say.x = lw - say.x - say.w; if (menu) menu.x = lw - menu.x;
      say.right = true; acts.end = true;
    }
    acts.over = { x: acts.x, y: acts.y, w: acts.w, h: acts.h };
    return it;
  }

  function placeActs(p) {
    var it = LO.seats[p].items.acts, acts = seatEl[p].querySelector('.acts');
    var done = !!(G && G.state.phase === 'over' && fx.final), r = done ? it.over : it;
    acts.style.left = r.x + 'px'; acts.style.top = r.y + 'px'; acts.style.width = r.w + 'px'; acts.style.height = r.h + 'px';
    acts.className = 'acts' + (it.col ? ' col' : '') + (it.end ? ' end' : '') + (it.tight ? ' tight' : '') + (done && !it.col ? ' wrap' : '');
  }
  function seatPoint(s, lx, ly) {
    var dx = lx - s.lw / 2, dy = ly - s.lh / 2, c = Math.cos(s.rot), n = Math.sin(s.rot);
    return { x: s.cx + dx * c - dy * n, y: s.cy + dx * n + dy * c };
  }
  function slotPoint(p, c, idx) {
    var s = LO.seats[p], g = s.items.grid;
    return seatPoint(s, g.x + (c + 0.5) * g.c, g.y + 7 * g.c - (idx + 0.5) * g.c);
  }
  function rackLocal(s, n) {
    var r = s.items.rack, col = n % r.cols, row = Math.floor(n / r.cols);
    return { x: r.x + col * (r.s + r.gap) + r.s / 2, y: r.y + row * (r.s + r.gap) + r.s / 2 };
  }
  function matX(x) { return LO.bcx + x * LO.k; }
  function matY(y) { return LO.bcy + y * LO.k; }

  function applyLayout() {
    LO = computeLayout();
    stage.width = Math.round(LO.W * LO.dpr); stage.height = Math.round(LO.H * LO.dpr);
    sprites = {};
    buildBackground();
    LO.seats.forEach(function (s, p) {
      var e = seatEl[p], it = s.items, say = e.querySelector('.say'), acts = e.querySelector('.acts');
      e.style.width = s.lw + 'px'; e.style.height = s.lh + 'px';
      e.style.left = (s.cx - s.lw / 2) + 'px'; e.style.top = (s.cy - s.lh / 2) + 'px';
      e.style.transform = 'rotate(' + s.rot + 'rad)';
      say.style.left = it.say.x + 'px'; say.style.top = it.say.y + 'px'; say.style.width = it.say.w + 'px';
      say.style.maxHeight = Math.max(0, it.say.h) + 'px'; say.style.fontSize = it.say.fs + 'px';
      say.style.textAlign = it.say.right ? 'right' : 'left';
      placeActs(p);
      fitSay(p);
    });
    var mi = LO.seats[0].items.menu, mp = seatPoint(LO.seats[0], mi.x, mi.y);
    menuBtn.style.left = (mp.x - 22) + 'px'; menuBtn.style.top = (mp.y - 22) + 'px';
    // the title sits inside the pool
    var tw = Math.min(LO.B * (LO.full ? 0.5 : 0.62), 400), th = LO.B * (LO.full ? 0.62 : 0.78);
    titleEl.style.left = (LO.bcx - tw / 2) + 'px'; titleEl.style.width = tw + 'px';
    titleEl.style.top = (LO.bcy - th / 2) + 'px'; titleEl.style.height = th + 'px';
    titleEl.style.fontSize = clamp(tw / 17, 15, 21) + 'px';
    fitTitle();
    placeAwardsEntry();
    if (!$('pop').hidden) placePop(popWho);
    if (!$('found').hidden) placeFound();
    dirty = true; kick(0);
  }

  // ------------------------------------------------------------------ background: cloth, mat border, the pool
  function buildBackground() {
    bg = document.createElement('canvas'); bg.width = stage.width; bg.height = stage.height;
    var g = bg.getContext('2d'), k = LO.k, cx = LO.bcx, cy = LO.bcy, i;
    g.scale(LO.dpr, LO.dpr);
    g.fillStyle = CLOTH; g.fillRect(0, 0, LO.W, LO.H);
    if (LO.full && IMG.border) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(IMG.border, cx - MAT_HALF * k, cy - MAT_HALF * k, 2 * MAT_HALF * k, 2 * MAT_HALF * k);
    }
    // three scalloped ripples, outermost first; each is a radial fade clipped to a 44-lobed edge (measured from the mat art)
    var rings = A.pond.rings.slice().sort(function (a, b) { return b[0] - a[0]; });
    rings.forEach(function (rg) {
      var r0 = rg[0], amp = rg[1], n = 44 * 14;
      g.beginPath();
      for (i = 0; i <= n; i++) {
        var th = i / n * Math.PI * 2, r = (r0 - amp * Math.cos(44 * th)) * k;
        if (i === 0) g.moveTo(cx + r * Math.cos(th), cy + r * Math.sin(th)); else g.lineTo(cx + r * Math.cos(th), cy + r * Math.sin(th));
      }
      g.closePath();
      var gr = g.createRadialGradient(cx, cy, 0, cx, cy, r0 * k);
      A.pond.falloff.forEach(function (f) {
        gr.addColorStop(clamp((r0 - f[0]) / r0, 0, 1), 'rgb(' + Math.round(f[1]) + ',' + Math.round(f[2]) + ',' + Math.round(f[3]) + ')');
      });
      gr.addColorStop(0, '#000');
      g.fillStyle = gr; g.fill();
    });
  }

  // ------------------------------------------------------------------ sprites
  function flowerSprite(c, px) {
    px = Math.max(6, Math.round(px));
    var key = 'f' + c + ':' + px, s = sprites[key];
    if (s) return s;
    var pad = 2, cv = document.createElement('canvas'); cv.width = cv.height = px + pad * 2;
    var g = cv.getContext('2d'), sc = px / 200;
    g.translate(cv.width / 2, cv.height / 2); g.scale(sc, sc);
    g.fillStyle = A.flowers[c].color; g.fill(PATH[c].sil);
    // hairline edge so the dark blue and purple tokens hold their shape on black
    g.strokeStyle = 'rgba(255,241,231,.20)'; g.lineWidth = 0.8 / sc; g.stroke(PATH[c].sil);
    g.strokeStyle = CREAM; g.lineCap = 'round'; g.lineJoin = 'round';
    g.lineWidth = clamp(0.8 / sc, A.flowers[c].sw, A.flowers[c].sw * 1.9); g.stroke(PATH[c].lines);
    return (sprites[key] = cv);
  }
  function pawnSprite(p, px) {
    px = Math.max(8, Math.round(px));
    var key = 'p' + p + ':' + px, s = sprites[key];
    if (s) return s;
    var img = IMG[p === 0 ? 'medalGold' : 'medalSilver'], cv = document.createElement('canvas');
    cv.width = cv.height = px;
    var g = cv.getContext('2d');
    if (img) {
      // the art has a 6% margin around the pawn's footprint; step down in halves for a clean reduction
      var src = img, w = img.naturalWidth || img.width, full = px * 1.06;
      while (w / 2 > full) { var t = document.createElement('canvas'); t.width = t.height = Math.round(w / 2); var tg = t.getContext('2d'); tg.imageSmoothingQuality = 'high'; tg.drawImage(src, 0, 0, t.width, t.height); src = t; w = t.width; }
      g.imageSmoothingQuality = 'high'; g.drawImage(src, (px - full) / 2, (px - full) / 2, full, full);
    } else { g.fillStyle = METAL[p]; g.beginPath(); g.arc(px / 2, px / 2, px / 2, 0, 7); g.fill(); }
    return (sprites[key] = cv);
  }
  function drawFlower(c, x, y, size, rot, alpha) {
    var sp = flowerSprite(c, size * LO.dpr), w = sp.width / LO.dpr;
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    if (alpha < 1) ctx.globalAlpha = alpha;
    ctx.drawImage(sp, -w / 2, -w / 2, w, w); ctx.restore();
  }
  function drawPawn(p, x, y, size, alpha) {
    var sp = pawnSprite(p, size * LO.dpr), w = sp.width / LO.dpr;
    if (alpha < 1) { ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(sp, x - w / 2, y - w / 2, w, w); ctx.restore(); }
    else ctx.drawImage(sp, x - w / 2, y - w / 2, w, w);
  }

  // ------------------------------------------------------------------ view records
  function resetView() {
    var t = now(), F = G.state.flowers, slots = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]];
    V.fl = F.map(function (f) {
      var v = { loc: 'mat', sp: -1, sc: f.c, si: 0, fly: null, land: 0, pourT0: 0, pourDur: 0, px: 0, py: 0 };
      if (f.owner >= 0) { v.loc = 'tray'; v.sp = f.owner; v.si = slots[f.owner][f.c]++; }
      return v;
    });
    V.pawnT0 = G.state.pawns.map(function () { return 0; });
    // offer: the seven flowers held out before the pour, for the starting player to take one
    // (in a daily game only the day's flower is held out: `only` is its color)
    fx = { ripples: [], won: {}, final: G.state.phase === 'over', pourUntil: 0,
           offer: G.state.phase === 'bonus' ? { t0: t, gone: 0, taken: -1, only: G.daily ? dailyColor(G.daily) : -1 } : null };
    cnt = null;
    if (G.state.phase === 'over') cnt = { cells: G.state.pawns.map(function (pw, k) { return { poly: pawnCell(k), p: pw.p, t0: -1e9 }; }), active: null, pending: {}, duel: null, done: true, flash: null, log: [], say: '' };
    var sc0 = L.score(G.state);                                  // colors already won when a game is resumed should not chime again
    sc0.colorWinner.forEach(function (w, c) { if (w >= 0) fx.won[w + ':' + c] = 1; });
    kick(900);
  }
  // The pour: every flower still on the mat tumbles out from the middle of the pond.
  function pour(delay) {
    var t = now() + (delay || 0), F = G.state.flowers, tok = G.token;
    if (!reduceMotion) V.fl.forEach(function (v, i) {
      if (v.loc !== 'mat') return;
      var f = F[i], d = Math.hypot(f.x, f.y) / L.SCATTER_R, a = Math.atan2(f.y, f.x) + (Math.random() - 0.5) * 1.2;
      v.pourT0 = t + 120 + d * 420 + Math.random() * 160; v.pourDur = 520 + Math.random() * 260;
      v.px = Math.cos(a) * 14 * Math.random(); v.py = Math.sin(a) * 14 * Math.random();
    });
    fx.pourUntil = reduceMotion ? 0 : t + 1500;
    setTimeout(function () { if (G && G.token === tok) sfx.pour(); }, reduceMotion ? 0 : delay || 0);
    kick(1800 + (delay || 0));
  }
  // Before the pour the starting player takes one flower. Seven are held out in a ring at the middle of the pond, one
  // of each color: where color c sits and how big it is drawn, in mat millimetres, never too small for a fingertip.
  function offerSpot(c) {
    var a = -Math.PI / 2 + c * 2 * Math.PI / L.NCOL, r = Math.max(88, 68 / LO.k);
    if (fx.offer && fx.offer.only >= 0) return { x: 0, y: 0, size: Math.max(58, 46 / LO.k) };      // the day's flower, alone in the middle
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, size: Math.max(40, 31 / LO.k) };
  }
  function drawOffer(t, pulse) {
    var o = fx.offer, g = o.gone ? clamp((t - o.gone) / 280, 0, 1) : 0, c;
    if (g >= 1) { fx.offer = null; return; }                         // taken: the other six have gone back in the tube
    for (c = 0; c < L.NCOL; c++) {
      if ((o.gone && c === o.taken) || (o.only >= 0 && c !== o.only)) continue;      // on its way to a tray, or not the day's flower
      var q = offerSpot(c), u = reduceMotion ? 1 : clamp((t - o.t0 - 140 - (o.only >= 0 ? 0 : c * 50)) / 380, 0, 1), x = matX(q.x), y = matY(q.y);
      if (u <= 0) continue;
      var on = ui.bonus === c, size = q.size * LO.k * (0.55 + 0.45 * easeBack(u)) * (1 - 0.35 * easeOut(g)) * (on ? 1.1 : 1);
      drawFlower(c, x, y, size, (1 - easeOut(u)) * -1.4, clamp(u * 3, 0, 1) * (1 - g) * (ui.bonus >= 0 && !on ? 0.5 : 1));
      if (on && !o.gone) ring(x, y, size * 0.5 + 5 + pulse * 1.5, CREAM, 1.6, 0.95);
    }
  }
  function traySlotCount(p, c) {
    var n = 0;
    for (var i = 0; i < V.fl.length; i++) if (V.fl[i].loc !== 'mat' && V.fl[i].sp === p && V.fl[i].sc === c) n++;
    return n;
  }
  // from: where the flower sets off from when that is not its place on the mat ({x, y, size} in mat millimetres)
  function sendToTray(i, p, delay, dur, from) {
    var v = V.fl[i], f = G.state.flowers[i];
    v.si = traySlotCount(p, f.c); v.sp = p; v.loc = 'fly';
    v.fly = { t0: now() + (delay || 0), dur: reduceMotion ? 1 : dur || 560, x: from ? from.x : f.x, y: from ? from.y : f.y, rot: from ? 0 : f.rot, size: from ? from.size : 2 * L.FLOWER_R };
    kick((dur || 560) + 500 + (delay || 0));
  }
  function flowerPose(i, t) {
    var f = G.state.flowers[i], v = V.fl[i], pose;
    if (v.loc === 'mat') {
      pose = { x: matX(f.x), y: matY(f.y), size: LO.flower, rot: f.rot, a: 1 };
      if (v.pourT0 && t < v.pourT0 + v.pourDur) {
        var u = clamp((t - v.pourT0) / v.pourDur, 0, 1), e = easeBack(u);
        pose.x = matX(lerp(v.px, f.x, e)); pose.y = matY(lerp(v.py, f.y, e));
        pose.size *= lerp(0.5, 1, easeOut(u)); pose.rot = f.rot + (1 - easeOut(u)) * 2.4; pose.a = clamp(u * 4, 0, 1);
        if (t < v.pourT0) pose.a = 0;
      }
      return pose;
    }
    var s = LO.seats[v.sp], q = slotPoint(v.sp, v.sc, v.si), end = { x: q.x, y: q.y, size: s.items.grid.c * 0.88, rot: s.rot, a: 1 };
    if (v.loc === 'tray') return end;
    var fl = v.fly, w = clamp((t - fl.t0) / fl.dur, 0, 1), k = easeInOut(w);
    var x0 = matX(fl.x), y0 = matY(fl.y), dx = end.x - x0, dy = end.y - y0, d = Math.hypot(dx, dy) || 1, lift = Math.sin(Math.PI * w) * d * 0.1;
    if (w >= 1) { v.loc = 'tray'; v.fly = null; v.land = t; return end; }
    return { x: lerp(x0, end.x, k) + (-dy / d) * lift, y: lerp(y0, end.y, k) + (dx / d) * lift,
             size: lerp(fl.size * LO.k, end.size, k) * (1 + 0.28 * Math.sin(Math.PI * w)), rot: lerp(fl.rot, end.rot, k), a: 1 };
  }

  // ------------------------------------------------------------------ drawing
  function kick(ms) { animUntil = Math.max(animUntil, now() + ms); if (!rafId) rafId = requestAnimationFrame(frame); }
  function busyAnimating() { return ui.held || ui.sel || ui.bonus >= 0 || ui.flash || ui.think >= 0 || ui.back || ui.auto || (cnt && !cnt.done); }
  function frame() {
    rafId = 0;
    render(now());
    if (now() < animUntil || (screen === 'game' && busyAnimating())) rafId = requestAnimationFrame(frame);
  }

  function ring(x, y, r, color, w, alpha) {
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
  }
  function dashed(x0, y0, x1, y1, color, w, alpha, dash) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.setLineDash(dash || [w * 3.2, w * 3.4]); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.restore();
  }
  function cross(x, y, r, color, w) {
    ctx.save(); ctx.strokeStyle = CLOTH; ctx.lineWidth = w + 3; ctx.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) {
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = w;
    }
    ctx.restore();
  }
  function tick(x, y, r, color, w) {
    ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x - r * 0.25, y + r * 0.7); ctx.lineTo(x + r, y - r * 0.75); ctx.stroke(); ctx.restore();
  }

  function render(t) {
    if (!LO) return;
    ctx.setTransform(LO.dpr, 0, 0, LO.dpr, 0, 0);
    ctx.drawImage(bg, 0, 0, LO.W, LO.H);
    if (screen !== 'game' || !G) return;
    var st = G.state, F = st.flowers, k = LO.k, i, f, pose, pulse = 0.5 + 0.5 * Math.sin(t / 260);

    // ripples where pawns land
    fx.ripples = fx.ripples.filter(function (r) { return t - r.t0 < 900; });
    fx.ripples.forEach(function (r) {
      var u = (t - r.t0) / 900; if (u < 0) return;
      ring(matX(r.x), matY(r.y), (L.PAWN_R + 4 + 46 * easeOut(u)) * k, r.color || '#6a63e6', 1.6, (1 - u) * 0.7);
      if (u > 0.18) ring(matX(r.x), matY(r.y), (L.PAWN_R + 4 + 46 * easeOut(u - 0.18)) * k, r.color || '#6a63e6', 1.1, (1 - u) * 0.4);
    });

    // the count: water already measured, tinted by whose pawn is nearest
    var counting = !!cnt && !cnt.done, vt = cnt ? vnow(t) : 0, act = counting ? cnt.active : null, du = counting ? cnt.duel : null, linkOf = {};
    if (cnt) drawCells(t, vt);
    if (act) act.links.forEach(function (l) { if (!l.maybe) linkOf[l.flower] = l; });

    // a refused line, shown after letting go on one
    if (ui.flash && t < ui.flash.until) {
      var fa = F[ui.flash.i], fb = F[ui.flash.j], fu = 1 - (ui.flash.until - t) / ui.flash.dur;
      dashed(matX(fa.x), matY(fa.y), matX(fb.x), matY(fb.y), '#FF5C36', 1.8, fu < 0.75 ? 1 : (1 - fu) / 0.25);
    } else if (ui.flash) { ui.flash = null; refreshSeats(); }

    // the line the pawn in hand is on, and fainter, any other clear line within reach of the same spot
    var sel = st.phase === 'place' ? ui.sel : null;
    var showSel = !!sel && (!ui.auto || t >= ui.auto.t0 + ui.auto.dur * 0.82);
    var x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    if (showSel) {
      ui.alts.forEach(function (al) { dashed(matX(al.line.ax), matY(al.line.ay), matX(al.line.bx), matY(al.line.by), CREAM, 1.1, 0.17); });
      x0 = matX(sel.line.ax); y0 = matY(sel.line.ay); x1 = matX(sel.line.bx); y1 = matY(sel.line.by);
      dashed(x0, y0, x1, y1, CREAM, 1.5, 0.34);
      sel.line.spans.forEach(function (sp) { dashed(lerp(x0, x1, sp[0]), lerp(y0, y1, sp[0]), lerp(x0, x1, sp[1]), lerp(y0, y1, sp[1]), CREAM, 1.7, 0.95); });
    }

    // flowers on the mat; the two that would be collected stand a little proud
    var flying = [];
    for (i = 0; i < F.length; i++) {
      var v = V.fl[i];
      if (v.loc === 'tray') continue;
      if (v.loc === 'fly') { flying.push(i); continue; }
      if (st.phase === 'bonus') continue;                          // not poured yet
      pose = flowerPose(i, t); if (pose.a <= 0) continue;
      var mul = 1, al = 1;
      if (showSel && (i === sel.line.i || i === sel.line.j)) {     // stands proud, but never into a pawn waiting right beside it
        var sq = selPoint(); mul = clamp((Math.hypot(sq.x - F[i].x, sq.y - F[i].y) - L.PAWN_R) / L.FLOWER_R, 1, 1.16);
      }
      if (counting) {                                              // only what is being counted right now stays lit
        var lk = linkOf[i];
        if (du) al = i === du.flower ? 1 : 0.2;
        else if (lk) { var lu = reduceMotion ? 1 : clamp((vt - lk.t0) / 280, 0, 1); mul = 1 + 0.14 * easeOut(lu) + 0.3 * Math.sin(Math.PI * lu) * (1 - lu); }
        else if (act) al = cnt.pending[i] ? (act.maybe[i] ? 1 : 0.6) : 0.4;
      }
      drawFlower(F[i].c, pose.x, pose.y, pose.size * mul, pose.rot, pose.a * al);
    }

    // placed pawns
    for (i = 0; i < st.pawns.length; i++) {
      var pw = st.pawns[i], pu = V.pawnT0[i] ? clamp((t - V.pawnT0[i]) / 260, 0, 1) : 1;
      var pa = 1;
      if (counting) pa = du ? (i === du.pawn || i === du.rival ? 0 : 0.22) : act ? (i === act.pawn ? 0 : 0.6) : 1;   // 0: drawn later, above its lines
      if (pa > 0) drawPawn(pw.p, matX(pw.x), matY(pw.y), LO.pawn * (1 + 0.14 * (1 - easeOut(pu))), pa);
    }

    // marks
    var rr = LO.flower * 0.5;
    if (fx.offer && !fx.offer.gone && st.phase !== 'bonus') fx.offer = null;
    if (fx.offer) drawOffer(t, pulse);
    if (ui.flash && t < ui.flash.until) drawBlockers(ui.flash.i, ui.flash.j, ui.flash.check, 1);
    if (showSel) {
      ui.alts.forEach(function (al) {
        ring(matX(al.line.ax), matY(al.line.ay), rr + 3, CREAM, 1, 0.24); ring(matX(al.line.bx), matY(al.line.by), rr + 3, CREAM, 1, 0.24);
      });
      ring(x0, y0, rr * 1.16 + 4 + pulse * 1.5, CREAM, 1.7, 0.95); ring(x1, y1, rr * 1.16 + 4 + pulse * 1.5, CREAM, 1.7, 0.95);
    }

    // the pawn in hand
    var hp = handPawn(t);
    if (hp) {
      if (hp.on) ring(hp.x, hp.y, LO.pawn * 0.5 + 3 + pulse * 2, METAL[hp.p], 1.4, 0.55);
      drawPawn(hp.p, hp.x, hp.y, LO.pawn * hp.scale, hp.a);
    }

    if (counting) drawCount(t, vt, rr, pulse);

    // both sides of the table
    drawSeat(0, t); drawSeat(1, t);
    for (i = 0; i < F.length; i++) {
      var tv = V.fl[i]; if (tv.loc !== 'tray') continue;
      pose = flowerPose(i, t);
      var lu = tv.land ? (t - tv.land) / 340 : 1, bump = lu < 1 && !reduceMotion ? 1 + 0.45 * Math.sin(Math.PI * lu) * (1 - lu) : 1;      // a flower that has just landed makes itself known
      drawFlower(F[i].c, pose.x, pose.y, pose.size * bump, pose.rot, lu < 1 ? 1 : seatAlpha(tv.sp, F[i].c));
      if (lu < 1) ring(pose.x, pose.y, pose.size * 0.5 + 2 + 9 * easeOut(lu), METAL[tv.sp], 1.5, (1 - lu) * 0.9);
    }
    flying.forEach(function (j) {
      var fv = V.fl[j], g0 = F[j];
      if (fv.fly && t < fv.fly.t0) { drawFlower(g0.c, matX(fv.fly.x), matY(fv.fly.y), fv.fly.size * LO.k, fv.fly.rot, 1); return; }   // still waiting its turn to lift off
      pose = flowerPose(j, t); drawFlower(g0.c, pose.x, pose.y, pose.size, pose.rot, 1);
    });
  }

  // ---- the count -----------------------------------------------------------------------------------
  // It keeps its own clock, so that speeding up, or pausing behind the menu, moves every part of it in step.
  function vnow(t) { return CK.v0 + ((t == null ? now() : t) - CK.stamp) * CK.rate; }
  function armWait() {
    var w = waiting; if (!w) return;
    clearTimeout(w.timer);
    if (CK.rate <= 0) return;                                       // paused: armed again when the clock restarts
    var left = (w.target - vnow()) / CK.rate;
    if (left <= 0.25) { waiting = null; w.done(); } else w.timer = setTimeout(armWait, left);
  }
  function setRate(r) { var t = now(); CK.v0 = vnow(t); CK.stamp = t; CK.rate = r; armWait(); }
  function syncClock() {
    syncWake();
    if (!cnt || cnt.done) return;
    setRate(document.hidden || sheetOpen() ? 0 : hurry ? FAST : PACE[prefs.pace]);
  }
  var PACE = [0.7, 1, 1.8], FAST = 5;                               // slow, steady, quick; and while it is being hurried along

  // Hurrying the count along lasts only as long as something is held down: a finger on the pond or on a seat's
  // button (any number of them, from either side of the table), or the space bar. Let go of the last and the count
  // is back at its own pace.
  var holds = {}, hurry = false;
  // is a count playing, in the game on screen? (cnt can be left over from a game that was abandoned in the middle of one)
  function counting() { return !!(G && screen === 'game' && G.state.phase === 'over' && !fx.final && cnt && !cnt.done); }
  function syncHurry() {
    var on = false, k, p, bs, i;
    for (k in holds) on = true;
    on = on && counting() && !sheetOpen() && !document.hidden;
    for (p = 0; p < 2; p++) for (bs = seatEl[p].querySelectorAll('.acts .hold'), i = 0; i < bs.length; i++) bs[i].classList.toggle('on', on);
    if (on === hurry) return;
    hurry = on; syncClock();
    if (on) { sfx.tap(); if (!G.hurried) { G.hurried = true; award({ type: 'ui', what: 'hurry' }); } }
  }
  function holdStart(id) { if (!counting() || sheetOpen()) return; holds[id] = 1; syncHurry(); }
  function holdEnd(id) { if (id == null) holds = {}; else delete holds[id]; syncHurry(); }      // no id: everything is let go

  // Nobody touches the screen while the count plays, and a phone dims and locks a screen that nobody touches. So the
  // page asks the browser to keep the screen on from the start of the count until a little after it ends, time enough
  // to read how it came out. The browser takes that back by itself when the page is hidden, and the page gives it up
  // while the count is paused behind a menu. Where a browser has no such thing, or refuses, nothing happens.
  var wake = { want: false, lock: null, asking: false, timer: 0 }, WAKE_AFTER = 20000;
  function keepAwake(on) {
    clearTimeout(wake.timer); wake.timer = 0; wake.want = !!on;
    if (!on) { if (wake.lock) { var held = wake.lock; wake.lock = null; try { held.release(); } catch (e) { /* already gone */ } } return; }
    if (wake.lock || wake.asking || document.hidden) return;
    var asked = null;
    try { asked = navigator.wakeLock && navigator.wakeLock.request ? navigator.wakeLock.request('screen') : null; } catch (e) { asked = null; }
    if (!asked || !asked.then) return;
    wake.asking = true;
    asked.then(function (lock) {
      wake.asking = false;
      if (!wake.want) { try { lock.release(); } catch (e) { /* already gone */ } return; }      // the count ended while the browser was deciding
      wake.lock = lock;
      if (lock.addEventListener) lock.addEventListener('release', function () { if (wake.lock === lock) wake.lock = null; });
    }, function () { wake.asking = false; });
  }
  function syncWake() { if (counting()) keepAwake(!document.hidden && !sheetOpen()); }

  var TINT = ['242,185,59', '205,211,219'];
  function cellPath(poly) {
    ctx.beginPath();
    for (var i = 0; i < poly.length; i++) { if (i) ctx.lineTo(matX(poly[i][0]), matY(poly[i][1])); else ctx.moveTo(matX(poly[i][0]), matY(poly[i][1])); }
    ctx.closePath();
  }
  function drawCells(t, vt) {
    var cx = matX(0), cy = matY(0), k = LO.k, dim = cnt.duel && !cnt.done ? 0.5 : 1, fl = cnt.flash;
    var grad = [0, 1].map(function (p) {                           // the tint thins out toward the rim of the pond
      var g = ctx.createRadialGradient(cx, cy, 188 * k, cx, cy, 243 * k);
      g.addColorStop(0, 'rgba(' + TINT[p] + ',1)'); g.addColorStop(1, 'rgba(' + TINT[p] + ',0)'); return g;
    });
    ctx.save(); ctx.lineJoin = 'round';
    cnt.cells.forEach(function (c) {                              // pawns already counted: their water keeps a faint tint
      if (c.poly.length < 3) return;
      var u = clamp((vt - c.t0) / 500, 0, 1), fill = lerp(0.2, c.p === 0 ? 0.06 : 0.05, u), line = lerp(0.6, 0.27, u);
      if (fl && fl.p === c.p) { var w = 1 - clamp((t - fl.t0) / 1700, 0, 1); fill += 0.15 * w; line += 0.5 * w; }   // the winner's water glows at the end
      cellPath(c.poly); ctx.fillStyle = grad[c.p]; ctx.globalAlpha = fill * dim; ctx.fill();
      ctx.strokeStyle = grad[c.p]; ctx.lineWidth = 1; ctx.globalAlpha = Math.min(1, line) * dim; ctx.stroke();
    });
    var a = cnt.active;
    if (a && !cnt.done && !a.out && a.cell.length >= 3) {          // the pawn being counted: the water nearest to it lights up, spreading out from the pawn
      var pw = G.state.pawns[a.pawn], sw = reduceMotion ? 1 : easeOut(clamp((vt - a.t0) / 420, 0, 1));
      ctx.save(); cellPath(a.cell); ctx.clip();
      ctx.beginPath(); ctx.arc(matX(pw.x), matY(pw.y), a.reach * k * sw + 1, 0, 6.2832); ctx.fillStyle = grad[a.p]; ctx.globalAlpha = 0.2; ctx.fill();
      ctx.restore();
      cellPath(a.cell); ctx.strokeStyle = grad[a.p]; ctx.lineWidth = 1.3; ctx.globalAlpha = 0.6 * sw; ctx.stroke();
    }
    ctx.restore();
  }
  function drawCount(t, vt, rr, pulse) {
    var st = G.state, F = st.flowers, a = cnt.active, d = cnt.duel, key, i;
    for (key in cnt.pending) {                                     // set aside for the ruler: a slowly turning dashed ring
      i = +key; if (V.fl[i].loc !== 'mat' || (d && d.flower === i)) continue;
      ctx.save(); ctx.translate(matX(F[i].x), matY(F[i].y)); ctx.rotate(t / 1100); ctx.globalAlpha = d ? 0.25 : a && !a.maybe[i] ? 0.5 : 0.9;
      ctx.strokeStyle = CREAM; ctx.lineWidth = 1.3; ctx.setLineDash([3, 3.3]); ctx.beginPath(); ctx.arc(0, 0, rr + 4.5, 0, 6.2832); ctx.stroke(); ctx.restore();
    }
    if (a && !d) {
      var pw = st.pawns[a.pawn], px = matX(pw.x), py = matY(pw.y), stay = a.out ? 1 - clamp((vt - a.out) / 180, 0, 1) : 1;
      var up = (reduceMotion ? 1 : easeBack(clamp((vt - a.t0) / 340, 0, 1))) * stay, ringR = rr * 1.14 + 3.5, pr = LO.pawn * 0.56 + 4;
      a.links.forEach(function (l) {                               // a spoke to each flower this pawn is closest to; dotted to one still in doubt
        var f = F[l.flower], x = matX(f.x), y = matY(f.y), len = Math.hypot(x - px, y - py) || 1, ux = (x - px) / len, uy = (y - py) / len;
        var g = reduceMotion ? 1 : easeOut(clamp((vt - l.t0) / 230, 0, 1)), al = l.maybe ? stay : l.gone ? 1 - clamp((vt - l.gone) / 260, 0, 1) : 1;
        if (al <= 0) return;
        var end = Math.max(0, len - (l.maybe ? rr + 5.5 : ringR)), from = Math.min(pr, end), reach = lerp(from, end, g);
        if (l.maybe) { dashed(px + ux * from, py + uy * from, px + ux * reach, py + uy * reach, CREAM, 1.5, 0.8 * al, [1, 5]); return; }
        ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = METAL[a.p]; ctx.lineWidth = 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(px + ux * from, py + uy * from); ctx.lineTo(px + ux * reach, py + uy * reach); ctx.stroke(); ctx.restore();
        if (!l.gone && g > 0.85) ring(x, y, ringR, METAL[a.p], 1.8, 1);
      });
      ring(px, py, pr + pulse * 2, METAL[a.p], 1.8, 0.9 * clamp(up, 0, 1));
      drawPawn(a.p, px, py, LO.pawn * (1 + 0.16 * up), 1);
    }
    if (d) drawDuel(d, t, vt, rr, pulse);
  }
  // Two rulers run out from the two rival pawns at the same pace; the first to reach the flower is the closer.
  function duelLens(d, vt) {
    var u = clamp((vt - d.t0 - d.lead) / d.run, 0, 1), e = (1 - d.se) * (1 - Math.pow(1 - u, 2.6)) + d.se * u;
    var w = d.hit ? d.d : d.d * e;
    return { w: w, l: d.hit ? lerp(d.d, d.rd, easeInOut(clamp((vt - d.hit - 450) / 700, 0, 1))) : w };
  }
  function duelSides(d, len) {                                     // always gold first, so the layout never gives the result away
    var st = G.state, f = st.flowers[d.flower];
    var a = { pawn: d.pawn, p: d.owner, len: len.w, dist: d.d, lost: false }, b = { pawn: d.rival, p: 1 - d.owner, len: len.l, dist: d.rd, lost: !!d.hit && d.rd - d.d > 1e-9 };
    var sides = d.owner === 0 ? [a, b] : [b, a];
    sides.forEach(function (sd) { var pw = st.pawns[sd.pawn]; sd.ex = (f.x - pw.x) / sd.dist; sd.ey = (f.y - pw.y) / sd.dist; sd.px = matX(pw.x); sd.py = matY(pw.y); });
    var cr = sides[0].ex * sides[1].ey - sides[0].ey * sides[1].ex, ang = Math.acos(clamp(sides[0].ex * sides[1].ex + sides[0].ey * sides[1].ey, -1, 1));
    sides[0].side = cr < 0 ? -1 : 1; sides[1].side = -sides[0].side;                    // each ruler's marks face away from the other ruler
    sides[0].off = sides[1].off = ang < 0.3 ? 3 * (1 - ang / 0.3) : 0;                    // nearly in line: seen side by side under the glass
    return sides;
  }
  function drawDuel(d, t, vt, rr, pulse) {
    var st = G.state, f = st.flowers[d.flower], x0 = matX(f.x), y0 = matY(f.y), len = duelLens(d, vt), k = LO.k, sides = duelSides(d, len);
    var fade = d.out ? 1 - clamp((vt - d.out) / 320, 0, 1) : 1, come = easeOut(clamp((vt - d.t0) / 360, 0, 1)), split = d.rd - d.d > 1e-9;
    if (fade <= 0) return;
    if (d.lo !== LO) { d.loupe = loupeSpot(d); d.lo = LO; }      // placed for this screen; again if it turns
    sides.forEach(function (sd) {
      var al = fade * (sd.lost ? 0.5 : 1);
      if (sd.len > 0) {
        ctx.save(); ctx.globalAlpha = al; ctx.strokeStyle = METAL[sd.p]; ctx.lineCap = 'butt'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(sd.px, sd.py); ctx.lineTo(sd.px + sd.ex * sd.len * k, sd.py + sd.ey * sd.len * k); ctx.stroke();
        ctx.lineWidth = 1; ctx.beginPath();                        // ruler marks: every 5 mm, longer every 10
        for (var m = 5; m <= sd.len; m += 5) {
          var tl = (m % 10 === 0 ? 4.6 : 2.6) * sd.side, mx = sd.px + sd.ex * m * k, my = sd.py + sd.ey * m * k;
          ctx.moveTo(mx, my); ctx.lineTo(mx - sd.ey * tl, my + sd.ex * tl);
        }
        ctx.stroke(); ctx.restore();
      }
      ring(sd.px, sd.py, LO.pawn * 0.56 + 4 + pulse * 2, METAL[sd.p], 1.8, 0.9 * come * al);
      drawPawn(sd.p, sd.px, sd.py, LO.pawn * (1 + 0.14 * come), al);
    });
    ring(x0, y0, rr + 5 + pulse * 2.5, d.hit && split ? METAL[d.owner] : CREAM, 2, fade);
    if (d.hit && !reduceMotion) {                                  // the touch: a burst in the winner's metal
      var hu = (vt - d.hit) / 560;
      if (hu < 1) {
        ring(x0, y0, rr + 6 + 54 * easeOut(hu), split ? METAL[d.owner] : CREAM, 2.4, (1 - hu) * fade);
        ring(x0, y0, rr + 6 + 26 * easeOut(hu), '#FFFFFF', 1.5, (1 - hu) * 0.85 * fade);
        ctx.save(); ctx.globalAlpha = (1 - hu) * fade; ctx.strokeStyle = split ? METAL[d.owner] : CREAM; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath();
        for (var q = 0; q < 12; q++) {
          var an = q / 12 * 6.2832 + 0.26, r0 = rr + 10 + 30 * easeOut(hu), r1 = r0 + 9 * (1 - hu);
          ctx.moveTo(x0 + Math.cos(an) * r0, y0 + Math.sin(an) * r0); ctx.lineTo(x0 + Math.cos(an) * r1, y0 + Math.sin(an) * r1);
        }
        ctx.stroke(); ctx.restore();
      }
    }
    drawLoupe(d, vt, len, sides, fade * come);
  }
  // Where to hang the magnifying glass: near the flower, clear of the two rulers and their pawns, over the pond.
  // Its two readings ride on its rim, on the side of each person looking and turned to face them.
  function loupeSpot(d) {
    var st = G.state, f = st.flowers[d.flower], x0 = matX(f.x), y0 = matY(f.y), ox = matX(0), oy = matY(0);
    var P = [st.pawns[d.pawn], st.pawns[d.rival]].map(function (p) { return { x: matX(p.x), y: matY(p.y) }; });
    var r = clamp(246 * LO.k * 0.29, 52, 124), fs = clamp(r * 0.21, 14, 22), bw = fs * 3.35, bh = fs * 1.6, sa = clamp((bw + 5) / (2 * r), 0, 1), ca = Math.sqrt(1 - sa * sa);
    var rots = across() ? [LO.seats[0].rot, LO.seats[1].rot] : [LO.seats[0].rot], rel = [];
    rots.forEach(function (rot) {                                  // gold to the left as each person sees it, silver to the right
      var vx = -Math.sin(rot), vy = Math.cos(rot), ux = Math.cos(rot), uy = Math.sin(rot);
      rel.push({ x: r * (ca * vx - sa * ux), y: r * (ca * vy - sa * uy), rot: rot, p: 0 }, { x: r * (ca * vx + sa * ux), y: r * (ca * vy + sa * uy), rot: rot, p: 1 });
    });
    var lim = Math.min(258 * LO.k, LO.B / 2 - 2), fr = LO.flower * 0.5, pr = LO.pawn * 0.5, pts = [], best = null;
    P.forEach(function (p) { var n = Math.max(1, Math.ceil(Math.hypot(p.x - x0, p.y - y0) / 4)); for (var i = 0; i <= n; i++) pts.push([lerp(p.x, x0, i / n), lerp(p.y, y0, i / n)]); });
    var away = Math.atan2(-((P[0].y - y0) / d.d + (P[1].y - y0) / d.rd), -((P[0].x - x0) / d.d + (P[1].x - x0) / d.rd));
    for (var ai = 0; ai < 48; ai++) for (var di = 0; di < 7; di++) {
      var an = ai / 48 * 6.2832, dist = r + fr + 18 + di * 24, cx = x0 + Math.cos(an) * dist, cy = y0 + Math.sin(an) * dist;
      var cost = di * 9 - 8 * Math.cos(an - away), over = Math.hypot(cx - ox, cy - oy) + r - lim;
      if (over > 0) cost += 500 + over * 20;
      rel.forEach(function (b) {
        var bx = cx + b.x, by = cy + b.y, hw = bw / 2, hh = bh / 2, c = Math.cos(b.rot), sn = Math.sin(b.rot);
        function inside(qx, qy, m) { var lx = (qx - bx) * c + (qy - by) * sn, ly = -(qx - bx) * sn + (qy - by) * c; return Math.abs(lx) < hw + m && Math.abs(ly) < hh + m; }
        var o2 = Math.hypot(bx - ox, by - oy) + Math.hypot(hw, hh) - lim;
        if (o2 > 0) cost += 300 + o2 * 20;
        if (inside(x0, y0, fr + 6)) cost += 600;
        P.forEach(function (p) { if (inside(p.x, p.y, pr + 4)) cost += 400; });
        pts.forEach(function (q) { if (inside(q[0], q[1], 3)) cost += 3; });
      });
      P.forEach(function (p) { if (Math.hypot(p.x - cx, p.y - cy) < r + pr + 5) cost += 400; });
      pts.forEach(function (q) { if (Math.hypot(q[0] - cx, q[1] - cy) < r + 3) cost += 2; });
      if (!best || cost < best.cost) best = { cost: cost, dx: cx - x0, dy: cy - y0 };
    }
    best.r = r; best.fs = fs; best.bw = bw; best.bh = bh; best.pills = rel;
    return best;
  }
  function pill(x, y, w, h) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h); }
  function drawLoupe(d, vt, len, sides, alpha) {
    if (alpha <= 0) return;
    var f = G.state.flowers[d.flower], x0 = matX(f.x), y0 = matY(f.y), lp = d.loupe, split = d.rd - d.d > 1e-9;
    var pop = d.hit && !reduceMotion ? 1 + 0.07 * Math.sin(Math.PI * clamp((vt - d.hit) / 300, 0, 1)) : 1;
    // The glass starts 14.5 mm either side of the flower's center and pushes in as the leading ruler closes, as far as it
    // takes to tell the two apart. Both tips only ever move inward on the screen while it does.
    var cx = x0 + lp.dx, cy = y0 + lp.dy, r = lp.r * pop, view = clamp(d.vEnd + d.zc * (d.d - len.w), d.vEnd, 14.5), Z = r / view;
    var tl = Math.hypot(lp.dx, lp.dy) || 1, gapF = LO.flower * 0.5 + 8;
    if (tl - lp.r - gapF > 3) dashed(x0 + lp.dx / tl * gapF, y0 + lp.dy / tl * gapF, cx - lp.dx / tl * lp.r, cy - lp.dy / tl * lp.r, CREAM, 1.1, 0.5 * alpha, [2.5, 3.5]);
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 6.2832); ctx.fillStyle = '#020102'; ctx.fill();
    ctx.save(); ctx.clip();
    // the flower, drawn from its outlines so it stays sharp however far in the glass goes; held back so the rulers read over it
    var fsc = 2 * L.FLOWER_R * Z / 200;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(f.rot); ctx.scale(fsc, fsc); ctx.globalAlpha = alpha * 0.62;
    ctx.fillStyle = A.flowers[f.c].color; ctx.fill(PATH[f.c].sil);
    ctx.strokeStyle = CREAM; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(A.flowers[f.c].sw, 0.9 / fsc); ctx.stroke(PATH[f.c].lines);
    ctx.restore();
    // marks every 10, 5, 1, 0.5 and 0.1 mm; the finer ones come in as there is room for them
    var steps = [100, 50, 10, 5, 1], fin = 0;
    while (fin < steps.length - 1 && steps[fin + 1] / 10 * Z >= 4) fin++;
    var step = steps[fin], fineA = clamp((step / 10 * Z - 4) / 3, 0, 1), LEN = [4.5, 7.5, 11, 14, 14];
    sides.forEach(function (sd) {
      var togo = sd.dist - sd.len, far = view + 6 / Z;
      if (togo > far) return;                                      // its tip has not come into view yet
      var nx = -sd.ey * sd.side, ny = sd.ex * sd.side, bx = cx + nx * sd.off, by = cy + ny * sd.off, tx = bx - sd.ex * togo * Z, ty = by - sd.ey * togo * Z;
      var al = alpha * (sd.lost ? 0.55 : 1), m, lvl, k, q;
      for (var pass = 0; pass < 2; pass++) {                       // a dark casing first, then the metal
        ctx.save(); ctx.globalAlpha = pass ? al : al * 0.8; ctx.strokeStyle = pass ? METAL[sd.p] : '#060304'; ctx.lineCap = 'butt';
        ctx.lineWidth = pass ? 3 : 6; ctx.beginPath(); ctx.moveTo(bx - sd.ex * far * Z, by - sd.ey * far * Z); ctx.lineTo(tx, ty); ctx.stroke();
        for (lvl = 0; lvl < 2; lvl++) {                            // the finest marks apart, since they fade in
          ctx.globalAlpha = (pass ? al : al * 0.8) * (lvl ? 1 : fineA); ctx.lineWidth = pass ? 1.2 : 3.4; ctx.beginPath();
          for (m = Math.max(step, Math.ceil((sd.dist - far) * 10 / step) * step); m <= sd.len * 10 + 1e-6; m += step) {
            for (k = 0; k < fin && m % steps[k] !== 0; k++);       // which family this mark belongs to: 0 is every 10 mm
            if ((k === fin) !== (lvl === 0)) continue;
            q = LEN[fin - k]; var mx = bx - sd.ex * (sd.dist - m / 10) * Z, my = by - sd.ey * (sd.dist - m / 10) * Z;
            ctx.moveTo(mx, my); ctx.lineTo(mx + nx * q, my + ny * q);
          }
          ctx.stroke();
        }
        ctx.globalAlpha = pass ? al : al * 0.8; ctx.lineWidth = pass ? 2.4 : 4.6; ctx.beginPath(); ctx.moveTo(tx - nx * 3, ty - ny * 3); ctx.lineTo(tx + nx * 16, ty + ny * 16); ctx.stroke();   // the ruler's end
        ctx.restore();
      }
    });
    ctx.fillStyle = '#060304'; ctx.beginPath(); ctx.arc(cx, cy, 3.6, 0, 6.2832); ctx.fill();          // the mark to reach: the flower's center
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, 6.2832); ctx.fill();
    ring(cx, cy, 6, '#FFFFFF', 1, 0.75 * alpha);
    if (d.hit && !reduceMotion) { var hu = clamp((vt - d.hit) / 520, 0, 1); if (hu < 1) ring(cx, cy, 6 + r * 0.9 * easeOut(hu), split ? METAL[d.owner] : '#FFFFFF', 2.2, (1 - hu) * alpha); }
    ctx.restore();
    ring(cx, cy, r, d.hit && split ? METAL[d.owner] : CREAM, d.hit ? 2.6 : 1.6, alpha);
    ctx.restore();
    readouts(d, sides, x0 + lp.dx, y0 + lp.dy, lp, alpha);
  }
  // The two measurements, in millimetres on the real mat, once for each person looking and turned to face them.
  function readouts(d, sides, cx, cy, lp, alpha) {
    var fs = lp.fs, w = lp.bw, h = lp.bh, dec = d.rd - d.d < 0.15 ? 2 : 1;
    ctx.save(); ctx.font = '600 ' + (dec === 2 ? fs * 0.9 : fs).toFixed(1) + 'px ' + SERIF; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    lp.pills.forEach(function (b) {
      var sd = sides[b.p], won = !!d.hit && !sd.lost;
      ctx.save(); ctx.translate(cx + b.x, cy + b.y); ctx.rotate(b.rot);
      ctx.globalAlpha = alpha; pill(-w / 2, -h / 2, w, h); ctx.fillStyle = '#0a0506'; ctx.fill();          // solid, so the rim does not show through
      ctx.globalAlpha = alpha * (sd.lost ? 0.55 : 1);
      if (won) { ctx.fillStyle = METAL[sd.p]; ctx.fill(); }
      ctx.strokeStyle = METAL[sd.p]; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = won ? '#15100a' : METAL[sd.p]; ctx.fillText(sd.len.toFixed(dec), 0, fs * 0.34);
      ctx.restore();
    });
    ctx.restore();
  }

  function drawBlockers(i, j, check, alpha) {
    var F = G.state.flowers, a = F[i], b = F[j];
    if (check.reason !== 'blocked') return;
    var bl = check.blockers[0], x = matX(lerp(a.x, b.x, bl.t)), y = matY(lerp(a.y, b.y, bl.t));
    var c = bl.kind === 'flower' ? F[bl.index] : G.state.pawns[bl.index];
    ring(matX(c.x), matY(c.y), (bl.kind === 'flower' ? LO.flower : LO.pawn) * 0.5 + 3.5, '#FF5C36', 1.6, alpha);
    cross(x, y, clamp(LO.flower * 0.3, 4.5, 8), '#FF5C36', 2.2);
  }

  // a held color dims once the other side has taken it
  function seatAlpha(p, c) {
    var sc = scoreNow();
    return sc.colorWinner[c] === 1 - p ? 0.38 : 1;
  }
  var scoreCache = null, scoreKey = '';
  function scoreNow() {
    var key = G.token + ':' + G.state.pawns.length + ':' + G.state.phase + ':' + countOwned();
    if (key !== scoreKey) { scoreKey = key; scoreCache = visibleScore(); }
    return scoreCache;
  }
  function countOwned() { var n = 0; for (var i = 0; i < V.fl.length; i++) if (V.fl[i].loc === 'tray') n++; return n; }
  // score from what has visibly arrived in the trays, so marks appear as flowers land
  function visibleScore() {
    var counts = [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]], i;
    for (i = 0; i < V.fl.length; i++) if (V.fl[i].loc === 'tray') counts[V.fl[i].sp][V.fl[i].sc]++;
    var cw = [], won = [0, 0];
    for (i = 0; i < 7; i++) { var w = counts[0][i] >= 4 ? 0 : counts[1][i] >= 4 ? 1 : -1; cw.push(w); if (w >= 0) won[w]++; }
    return { counts: counts, colorWinner: cw, colorsWon: won };
  }

  function drawSeat(p, t) {
    var s = LO.seats[p], it = s.items, st = G.state, g = it.grid, i, c;
    ctx.save(); ctx.translate(s.cx, s.cy); ctx.rotate(s.rot); ctx.translate(-s.lw / 2, -s.lh / 2);
    // pawns still in hand
    var placed = 0; for (i = 0; i < st.pawns.length; i++) if (st.pawns[i].p === p) placed++;
    var holding = (st.turn === p && st.phase === 'place' && (ui.held || ui.sel || ui.auto)) || (ui.back && ui.back.p === p) ? 1 : 0, left = L.NPAWN - placed - holding;
    var active = st.phase !== 'over' && st.phase !== 'resolve' && st.turn === p;
    for (i = 0; i < left; i++) { var q = rackLocal(s, i); drawPawn(p, q.x, q.y, it.rack.s, active ? 1 : 0.62); }
    // seven columns of seven; fill past the line and the color is yours
    var sc = scoreNow(), base = g.y + 7 * g.c;
    ctx.fillStyle = 'rgba(255,241,231,.16)';
    for (c = 0; c < 7; c++) for (i = sc.counts[p][c]; i < 7; i++) { ctx.beginPath(); ctx.arc(g.x + (c + 0.5) * g.c, base - (i + 0.5) * g.c, Math.max(0.9, g.c * 0.07), 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(255,241,231,.30)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(g.x + 1, base - 3 * g.c); ctx.lineTo(g.x + 7 * g.c - 1, base - 3 * g.c); ctx.stroke();
    for (c = 0; c < 7; c++) {
      if (sc.colorWinner[c] !== p) continue;
      var wk = p + ':' + c, tx = g.x + (c + 0.5) * g.c, ty = base + g.c * 0.5;
      if (!fx.won[wk]) { fx.won[wk] = t; sfx.color(c); kick(650); }
      var wu = clamp((t - fx.won[wk]) / 480, 0, 1);
      if (wu < 1) {                                                // the moment a color is won: the mark lands with a ring
        ctx.save(); ctx.globalAlpha = 1 - wu; ctx.strokeStyle = METAL[p]; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(tx, ty, g.c * (0.4 + 1.5 * easeOut(wu)), 0, 6.2832); ctx.stroke(); ctx.restore();
      }
      tick(tx, ty, g.c * 0.26 * (1 + 1.3 * (1 - easeBack(wu))), wu < 1 ? METAL[p] : CREAM, Math.max(1.4, g.c * 0.11));
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------ what each side reads and can press
  function setSeat(p, text, buttons, opts) {
    var e = seatEl[p], say = e.querySelector('.say'), acts = e.querySelector('.acts');
    opts = opts || {};
    if (say.textContent !== text) { say.textContent = text; fitSay(p); }
    say.classList.toggle('alert', !!opts.alert);
    e.classList.toggle('on', !!opts.on);
    var sig = (buttons || []).map(function (b) { return b.cls + '|' + b.label; }).join(';');
    if (acts.dataset.sig !== sig) {
      acts.dataset.sig = sig; acts.textContent = '';
      (buttons || []).forEach(function (b) {
        var btn = el('button', b.cls, b.cls === 'x' ? '' : b.label);
        if (b.cls === 'x') btn.setAttribute('aria-label', b.label);
        if (b.hold) {
          // works for as long as it is pressed: letting go, anywhere, is heard by the window (below)
          btn.addEventListener('pointerdown', function (ev) {
            if (ev.button) return;
            ev.preventDefault(); audioUnlock();
            try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
            holdStart('p' + ev.pointerId);
          });
          btn.addEventListener('click', function (ev) { ev.preventDefault(); });
          if (hurry) btn.classList.add('on');
        } else btn.addEventListener('click', function (ev) { ev.preventDefault(); audioUnlock(); b.fn(); });
        acts.appendChild(btn);
      });
    }
  }
  function fitSay(p) {
    if (!LO) return;
    var say = seatEl[p].querySelector('.say'), it = LO.seats[p].items.say, fs = it.fs;
    say.style.fontSize = fs + 'px';
    while (fs > 12 && say.scrollHeight > it.h + 1) { fs -= 1; say.style.fontSize = fs + 'px'; }
  }
  function refreshSeats() {
    if (!G || screen !== 'game') return;
    var st = G.state, p, t = now();
    for (p = 0; p < 2; p++) {
      var mine = st.turn === p, name = NAMES[st.turn] || '', human = isHuman(p), text = '', btns = [], opt = { on: mine };
      if (st.phase === 'bonus') {
        if (G.daily) text = NAMES[st.start] + ' goes first. Today\u2019s flower is ' + COLOR_WORD[dailyColor(G.daily)] + '.';      // nobody chooses in a daily game
        else if (mine && human) {
          if (ui.bonus >= 0) { text = 'Take this ' + COLOR_WORD[ui.bonus] + ' flower?'; btns.push({ cls: 'go', label: 'Take this flower', fn: confirmBonus }); }
          else text = NAMES[p] + ' goes first. Take one flower before the rest are poured.';
        }
        else if (mine) text = NAMES[p] + ' goes first and takes a flower.';
        else text = name + ' goes first.';
      } else if (st.phase === 'place') {
        if (mine && !human) text = ui.think >= 0 ? NAMES[p] + ' is thinking…' : NAMES[p] + '’s turn.';
        else if (mine) {
          if (ui.note && t < ui.noteUntil) { text = ui.note; opt.alert = true; }
          else if (ui.sel) {
            text = 'Takes these two ' + COLOR_WORD[st.flowers[ui.sel.line.i].c] + ' flowers.';
            if (!ui.held && ui.alts.length) text += ' Tap the pawn for another pair here.';
          }
          else if (ui.held) text = 'Find a clear line between two matching flowers.';
          else text = NAMES[p] + ', drag a pawn onto the pond.';
          if (ui.sel && !ui.held && !ui.lock) btns.push({ cls: 'go', label: 'Place pawn', fn: confirmPlace });
        } else text = name + '’s turn.';
      } else if (st.phase === 'resolve' || (st.phase === 'over' && !fx.final)) {      // the count is still playing out on screen
        text = cnt && cnt.say ? cnt.say : st.stuck ? 'No clear lines are left. Every flower goes to the closest pawn.' : 'Every flower left goes to the closest pawn.'; opt.on = true;
        if (cnt && !cnt.done && (p === 0 || across())) btns.push({ cls: 'quiet hold', label: 'Hold to speed up', hold: true });      // the same words throughout, so it is the same button from press to release
      } else if (st.phase === 'over') {
        var sc = L.score(st);
        text = sc.winner < 0 ? 'No one took four colors.' : NAMES[sc.winner] + ' wins, ' + sc.colorsWon[sc.winner] + ' colors to ' + sc.colorsWon[1 - sc.winner] + '.'; opt.on = true;
        if (fx.final && (p === 0 || across())) {
          // a daily game ends on Share; playing its pond again is on the sheet that opens, and in the menu
          btns.push(G.daily && G.result ? { cls: 'go', label: 'Share', fn: shareNow } : { cls: 'go', label: 'Play again', fn: playAgain });
          btns.push({ cls: 'quiet', label: 'Menu', fn: toTitle });
        }
      }
      placeActs(p);
      setSeat(p, text, btns, opt);
    }
    dirty = true; kick(0);
  }
  function note(text, ms) { ui.note = text; ui.noteUntil = now() + ms; refreshSeats(); setTimeout(refreshSeats, ms + 30); }

  // ------------------------------------------------------------------ the pawn in hand
  // Every clear line this turn, with the stretches where a pawn fits. Rebuilt when a pawn goes down.
  var linesCache = [], linesKey = '';
  function turnLines() {
    var st = G.state, key = G.token + ':' + st.pawns.length + ':' + st.phase;
    if (key !== linesKey) {
      linesKey = key;
      linesCache = st.phase !== 'place' ? [] : L.legalPairs(st).map(function (pr) {
        var a = st.flowers[pr.i], b = st.flowers[pr.j];
        return { i: pr.i, j: pr.j, ax: a.x, ay: a.y, bx: b.x, by: b.y, spans: pr.spans, len: pr.len };
      });
    }
    return linesCache;
  }
  // Closest spot on a line where a pawn may stand, to a point on the mat. d is in screen points.
  // A pawn cannot stand on the two flowers it is collecting, but holding it over either of them still reaches the
  // line: it waits beside the flower, at the nearest spot where it fits.
  function nearestOn(ln, x, y) {
    var dx = ln.bx - ln.ax, dy = ln.by - ln.ay, l2 = dx * dx + dy * dy;
    var tp = clamp(((x - ln.ax) * dx + (y - ln.ay) * dy) / l2, 0, 1), t = L.snapToSpans(ln.spans, tp);
    var d = Math.hypot(ln.ax + dx * t - x, ln.ay + dy * t - y), ends = (L.PAWN_R + L.FLOWER_R) / Math.sqrt(l2);
    if (tp < ends || tp > 1 - ends) d = Math.min(d, Math.hypot(ln.ax + dx * tp - x, ln.ay + dy * tp - y));
    return { t: t, d: d * LO.k };
  }
  function selPoint() { var ln = ui.sel.line; return { x: lerp(ln.ax, ln.bx, ui.sel.t), y: lerp(ln.ay, ln.by, ui.sel.t) }; }
  function snapR() { return clamp(LO.pawn * 0.5, 9, 15); }        // how close the pawn must come to catch a line
  function holdR() { return snapR() * 1.15; }                     // a little slack before it lets go of the line it is on
  // While dragging by touch the pawn rides ahead of the fingertip, away from the player, so it stays in view.
  function liftVec(p) {
    var rot = LO.seats[p].rot, d = clamp(LO.pawn * 1.9, 40, 58);
    return { x: Math.sin(rot) * d, y: -Math.cos(rot) * d };
  }
  function pawnsLeft(p) { var n = L.NPAWN; G.state.pawns.forEach(function (q) { if (q.p === p) n--; }); return n; }
  function rackScreen(p) {                                         // where the pawn in hand came from
    var s = LO.seats[p], q = rackLocal(s, Math.max(0, pawnsLeft(p) - 1)), pt = seatPoint(s, q.x, q.y);
    return { x: pt.x, y: pt.y, s: s.items.rack.s };
  }
  function handPawn(t) {
    var st = G.state, p = st.turn, x, y, on = false, a = 1, scale = 1.12, u, e;
    if (ui.back) {                                                 // let go off every line: it glides home
      u = clamp((t - ui.back.t0) / 240, 0, 1);
      if (u >= 1) { ui.back = null; return null; }
      var home = rackScreen(ui.back.p); e = easeInOut(u);
      return { p: ui.back.p, x: lerp(ui.back.x, home.x, e), y: lerp(ui.back.y, home.y, e), on: false, a: 1, scale: lerp(1.12, home.s / LO.pawn, e) };
    }
    if (st.phase !== 'place' || p < 0) return null;
    if (ui.sel) { var q = selPoint(); x = matX(q.x); y = matY(q.y); on = true; scale = 1; }     // set down on a line: its true size, so it can be seen to fit
    else if (ui.held && ui.cur) { x = matX(ui.cur.x); y = matY(ui.cur.y); a = 0.8; }
    else return null;
    var from = ui.auto || ui.enter;
    if (from) {
      u = clamp((t - from.t0) / from.dur, 0, 1);
      if (u < 1) { e = easeInOut(u); x = lerp(from.x, x, e); y = lerp(from.y, y, e); scale = lerp(from.s / LO.pawn, scale, e); on = on && u > 0.82; }
      else if (!ui.auto) ui.enter = null;
    }
    return { p: p, x: x, y: y, on: on, a: a, scale: scale };
  }

  // Put the pawn where the finger says and work out which pair of flowers that spot would collect.
  // The closest clear line wins. Two things steady it: a line is only given up for one that is clearly closer,
  // and while the pawn is being slid along a line, lines that merely cross it are ignored.
  function moveCursor(p, fresh) {
    var d = ui.drag, s = d.blend < 1 ? 1 : Math.min(1, d.path / d.blend);
    var cx = (p.x + lerp(d.grab.x, d.lift.x, s) - LO.bcx) / LO.k, cy = (p.y + lerp(d.grab.y, d.lift.y, s) - LO.bcy) / LO.k;
    var lines = turnLines(), R = snapR(), prev = ui.sel, near = [], cur = null, best = null, i, n;
    ui.cur = { x: cx, y: cy };
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i]; n = nearestOn(ln, cx, cy);
      if (prev && ln === prev.line) {
        // still over its own line, even along a stretch where it cannot stand: it waits at the nearest spot it can
        var off = L.distPointSeg(cx, cy, ln.ax, ln.ay, ln.bx, ln.by).d * LO.k;
        if (off <= holdR()) cur = { line: ln, t: n.t, d: off };
      }
      if (n.d <= R) near.push({ line: ln, t: n.t, d: n.d });
    }
    near.sort(function (a, b) { return a.d - b.d; });
    var speed = Math.hypot(d.vx, d.vy) * 1000;
    function along(ln) { var lx = ln.bx - ln.ax, ly = ln.by - ln.ay; return Math.abs(d.vx * lx + d.vy * ly) / ((Math.hypot(d.vx, d.vy) || 1) * Math.hypot(lx, ly)); }
    var pick = near[0] || null, k;
    if (fresh) {
      // tapping one flower and then its match picks that pair
      var tf = flowerAt(cx, cy), was = ui.tapFlower;
      if (tf >= 0 && was >= 0 && was !== tf) for (k = 0; k < near.length; k++) {
        if ((near[k].line.i === tf && near[k].line.j === was) || (near[k].line.j === tf && near[k].line.i === was)) { pick = near[k]; break; }
      }
      ui.tapFlower = tf;
    } else if (pick && speed > 60) {
      // among lines equally close, take the one running the way the finger is going
      for (k = 1; k < near.length && near[k].d <= near[0].d + 3; k++) if (along(near[k].line) > along(pick.line) + 0.15) pick = near[k];
    }
    if (fresh || !cur) best = pick;
    else if (!pick || pick.line === cur.line) best = cur;
    else if (speed > 60 && along(cur.line) >= 0.8 && cur.d <= R * 0.7) best = cur;      // sliding along its line
    else best = pick.d + R * 0.35 < cur.d ? pick : cur;                                   // only for a clearly closer line
    ui.alts = near.filter(function (x) { return !best || x.line !== best.line; }).slice(0, 4);
    var changed = (best ? best.line : null) !== (prev ? prev.line : null);
    ui.sel = best ? { line: best.line, t: best.t } : null;
    if (changed) {
      if (best && now() - ui.lastTick > 70) { sfx.tap(); ui.lastTick = now(); }
      refreshSeats();
    }
    kick(0);
  }
  function flowerAt(x, y) {                                        // the flower a point on the mat falls on, if any
    var F = G.state.flowers;
    for (var i = 0; i < F.length; i++) if (F[i].owner === -1 && Math.hypot(F[i].x - x, F[i].y - y) <= L.FLOWER_R) return i;
    return -1;
  }
  // Where several clear lines pass through the same spot, a tap on the pawn steps through them.
  function cycleLine() {
    var c = ui.cur || selPoint(), lines = turnLines(), R = snapR(), list = [], i, at = -1;
    for (i = 0; i < lines.length; i++) {
      var n = nearestOn(lines[i], c.x, c.y);
      if (n.d <= R || lines[i] === ui.sel.line) list.push({ line: lines[i], t: n.t, d: n.d });
    }
    if (list.length < 2) return false;
    list.sort(function (a, b) { return a.d - b.d; });               // likeliest first: the lines closest to where the pawn was put
    for (i = 0; i < list.length; i++) if (list[i].line === ui.sel.line) at = i;
    var nx = list[(at + 1) % list.length];
    ui.sel = { line: nx.line, t: nx.t };
    ui.alts = list.filter(function (x) { return x.line !== nx.line; }).slice(0, 4);
    sfx.line(); award({ type: 'cycle' }, G.state.turn); return true;
  }
  // Let go where no clear line runs: the pawn goes home, and if a blocked line is right there, say what blocks it.
  function missed() {
    var c = ui.cur, st = G.state, F = st.flowers, legal = {}, best = null, bd = snapR() * 1.7, i, j;
    if (!c) return;
    ui.back = { t0: now(), x: matX(c.x), y: matY(c.y), p: st.turn }; kick(320);
    if (Math.hypot(c.x, c.y) > L.SCATTER_R + 12) return;            // let go off the pond: nothing to explain
    turnLines().forEach(function (ln) { legal[ln.i + ':' + ln.j] = 1; });
    for (i = 0; i < F.length; i++) {
      if (F[i].owner !== -1) continue;
      for (j = i + 1; j < F.length; j++) {
        if (F[j].owner !== -1 || F[j].c !== F[i].c || legal[i + ':' + j]) continue;
        var d = L.distPointSeg(c.x, c.y, F[i].x, F[i].y, F[j].x, F[j].y).d * LO.k;
        if (d >= bd) continue;
        var r = L.lineCheck(st, i, j);
        if (!r.ok && (r.reason === 'blocked' || r.reason === 'noroom')) { bd = d; best = { i: i, j: j, check: r }; }
      }
    }
    sfx.no();
    if (turn) turn.misses++;
    award({ type: 'miss', reason: best ? (best.check.reason === 'noroom' ? 'noroom' : 'blocked') : 'none', count: turn ? turn.misses : 1 }, st.turn);
    if (best) {
      ui.flash = { i: best.i, j: best.j, check: best.check, until: now() + 1600, dur: 1600 };
      note(best.check.reason === 'noroom' ? 'That line is clear, but a pawn won’t fit on it.'
        : best.check.blockers[0].kind === 'pawn' ? 'Blocked. A pawn is on that line.' : 'Blocked. Another flower is on that line.', 1800);
      kick(1700);
    } else note('That spot isn’t on a clear line between two matching flowers.', 1800);
  }
  function putBack() {
    if (!ui.sel) return;
    var q = selPoint(); ui.back = { t0: now(), x: matX(q.x), y: matY(q.y), p: G.state.turn };
    ui.sel = null; ui.alts = []; ui.cur = null; kick(320); refreshSeats();
  }

  // ------------------------------------------------------------------ touch
  function pointerXY(ev) { var r = stage.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
  function pickFlower(x, y, radius, filter) {
    var F = G.state.flowers, best = -1, bd = radius;
    for (var i = 0; i < F.length; i++) {
      if (F[i].owner !== -1 || V.fl[i].loc !== 'mat') continue;
      if (filter && !filter(i)) continue;
      var d = Math.hypot(matX(F[i].x) - x, matY(F[i].y) - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function pickBonus(p) {                                            // the offered flower under the finger: ui.bonus is its color
    var best = -1, bd = Infinity, c, q, d;
    for (c = 0; c < L.NCOL; c++) { q = offerSpot(c); d = Math.hypot(matX(q.x) - p.x, matY(q.y) - p.y); if (d < bd) { bd = d; best = c; } }
    if (bd <= Math.max(offerSpot(0).size * LO.k * 0.5 + 12, 28) && best !== ui.bonus) { sfx.tap(); ui.bonus = best; refreshSeats(); }
    kick(0);
  }
  var activePointer = null;
  function canTouch() {                                              // (a daily game's opening flower is dealt, never picked)
    return screen === 'game' && G && !ui.lock && ((G.state.phase === 'bonus' && !G.daily) || G.state.phase === 'place') && isHuman(G.state.turn) && now() > fx.pourUntil - 500;
  }

  stage.addEventListener('pointerdown', function (ev) {
    audioUnlock();
    if (!$('found').hidden) hideFound();                            // a tap on the pond puts the list of achievements away
    if (screen !== 'game' || !G) return;
    if (G.state.phase === 'resolve' || (G.state.phase === 'over' && !fx.final)) {      // the count plays itself: a finger held anywhere hurries it along
      if (ev.button) return;
      ev.preventDefault();
      try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
      holdStart('p' + ev.pointerId); return;
    }
    if (activePointer !== null || !canTouch()) return;
    ev.preventDefault();
    activePointer = ev.pointerId; try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* older browsers */ }
    var p = pointerXY(ev), st = G.state, t = now();
    if (st.phase === 'bonus') { ui.drag = { kind: 'bonus' }; pickBonus(p); return; }
    var lift = ev.pointerType === 'mouse' ? { x: 0, y: 0 } : liftVec(st.turn), grab = null, onPawn = false, zone = Math.max(LO.pawn * 0.5 + 12, 24), from;
    if (ui.sel) {
      var q = selPoint(), sx = matX(q.x), sy = matY(q.y);
      onPawn = Math.hypot(p.x - sx, p.y - sy) <= zone;
      // touching the pawn, or the spot just behind it where a steering finger rests, picks it up without moving it
      if (L.distPointSeg(p.x, p.y, sx, sy, sx - lift.x, sy - lift.y).d <= zone) grab = { x: sx - p.x, y: sy - p.y };
      from = { x: sx, y: sy, s: LO.pawn };
    } else from = rackScreen(st.turn);
    ui.back = null; ui.flash = null; ui.note = null;
    ui.drag = { kind: 'pawn', lx: p.x, ly: p.y, lt: t, t0: t, path: 0, vx: 0, vy: 0, lift: lift, grab: grab || { x: 0, y: 0 }, kept: !!grab, onPawn: onPawn, hadSel: !!ui.sel };
    ui.drag.blend = Math.hypot(lift.x - ui.drag.grab.x, lift.y - ui.drag.grab.y);
    ui.held = true;
    if (!grab) { ui.enter = { t0: t, dur: 140, x: from.x, y: from.y, s: from.s }; moveCursor(p, true); }
    refreshSeats();
  });

  stage.addEventListener('pointermove', function (ev) {
    if (ev.pointerId !== activePointer || !ui.drag || !G) return;
    var p = pointerXY(ev), d = ui.drag;
    if (d.kind === 'bonus') { pickBonus(p); return; }
    var t = now(), dt = Math.max(1, t - d.lt);
    d.path += Math.hypot(p.x - d.lx, p.y - d.ly);
    d.vx = lerp(d.vx, (p.x - d.lx) / dt, 0.45); d.vy = lerp(d.vy, (p.y - d.ly) / dt, 0.45);
    d.lx = p.x; d.ly = p.y; d.lt = t;
    moveCursor(p, false);
    // once the finger comes to rest, judge the spot on its own, without the benefit given to the line being slid along
    clearTimeout(d.rest);
    d.rest = setTimeout(function () { if (ui.drag === d) { d.vx = d.vy = 0; moveCursor({ x: d.lx, y: d.ly }, false); } }, 110);
  });

  function pointerEnd(ev, cancelled) {
    if (ev.pointerId !== activePointer) return;
    activePointer = null; try { stage.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    var d = ui.drag;
    if (!d || !G) { ui.drag = null; ui.held = false; return; }
    if (d.kind === 'pawn') {
      var p = pointerXY(ev), tap = d.path < 8 && now() - d.t0 < 450;
      clearTimeout(d.rest);
      if (!cancelled && !tap && d.path >= 8) { d.vx = d.vy = 0; moveCursor(p, false); ui.tapFlower = -1; }   // settle on where it was let go
      if (!cancelled) {
        if (tap && d.onPawn && d.hadSel) cycleLine();
        else if (tap && d.kept) { d.grab = { x: 0, y: 0 }; d.path = 0; d.blend = Math.hypot(d.lift.x, d.lift.y); moveCursor(p, true); }   // a tap beside the pawn means "here"
      }
      ui.held = false;
      if (!ui.sel) missed(); else noteTry();
    }
    ui.drag = null; refreshSeats();
  }
  stage.addEventListener('pointerup', function (ev) { pointerEnd(ev, false); });
  stage.addEventListener('pointercancel', function (ev) { pointerEnd(ev, true); });
  document.addEventListener('gesturestart', function (ev) { ev.preventDefault(); });
  document.addEventListener('dblclick', function (ev) { ev.preventDefault(); });
  // letting go, wherever the finger has got to by then; and anything that takes the screen away lets go of everything
  window.addEventListener('pointerup', function (ev) { holdEnd('p' + ev.pointerId); }, true);
  window.addEventListener('pointercancel', function (ev) { holdEnd('p' + ev.pointerId); }, true);
  window.addEventListener('blur', function () { holdEnd(); });
  document.addEventListener('contextmenu', function (ev) { if (ev.target === stage || (ev.target.closest && ev.target.closest('.acts'))) ev.preventDefault(); });      // a long press is not a right click
  // the space bar, unless it is some other button's to press; or Enter on the button itself
  function holdKey(ev) {
    var tg = ev.target, own = !!(tg && tg.classList && tg.classList.contains('hold'));
    if (ev.key === 'Enter') return own;
    return (ev.key === ' ' || ev.key === 'Spacebar') && (own || !tg || !tg.closest || !tg.closest('button, a, input, select, textarea'));
  }
  document.addEventListener('keyup', function (ev) { if (ev.key === ' ' || ev.key === 'Spacebar' || ev.key === 'Enter') holdEnd('key'); });      // wherever the focus has got to by then
  document.addEventListener('keydown', function (ev) {
    if (counting() && !sheetOpen() && holdKey(ev)) { ev.preventDefault(); if (!ev.repeat) holdStart('key'); return; }      // the space bar, held, does what a finger does
    if (ev.key === 'Escape') { if (sheetOpen()) closeSheets(); else if (screen === 'game' && G && ui.sel && !ui.held && !ui.lock) putBack(); }
    if (ev.key === 'Enter' && screen === 'game' && G && canTouch()) { if (ui.sel && !ui.held) confirmPlace(); else if (ui.bonus >= 0) confirmBonus(); }
  });

  // ------------------------------------------------------------------ turn flow
  // What to keep if the page goes away now: the game as it stands or, while the count is still playing, as it stood
  // just before, so that coming back plays the count again. A finished game is not kept.
  function savedForm() {
    if (!G) return null;
    if (G.state.phase === 'over' && !(G.before && !fx.final)) return null;
    var keep = { state: G.state.phase === 'over' ? G.before : G.state, mode: G.mode, skill: G.skill };
    if (G.daily) { keep.daily = G.daily; keep.try = G.try; }
    // for the achievements: each pawn's side and color and how long it took, the opening flower, and when this was kept
    keep.moves = G.moves; keep.bonus = G.bonus; keep.at = clock().t;
    keep.spent = G.spent == null ? null : Math.max(0, G.spent + clock().t - G.t0);
    if (G.hurried) keep.hurried = true;
    if (G.state.phase === 'over') keep.mid = true;                      // left while the count was playing
    return keep;
  }
  function persist() { if (!G) return; var keep = savedForm(); if (keep) store.set('lacuna.save.v1', keep); else store.del('lacuna.save.v1'); }
  function snapshot() { return G && screen === 'game' ? savedForm() : null; }

  // Who places first in a new game. Against the computer that is a setting; take turns starts with a coin toss.
  function whoStarts(mode, again) {
    var coin = Math.random() < 0.5 ? 0 : 1;
    if (mode !== 'ai') return again && prefs.lastStart >= 0 ? 1 - prefs.lastStart : coin;
    return prefs.first === 'you' ? 0 : prefs.first === 'computer' ? 1 : prefs.aiStart >= 0 ? 1 - prefs.aiStart : coin;
  }
  function startGame(mode, opts, saved) {
    var start, tok = (G ? G.token : 0) + 1;
    // a game saved before there were six levels carries one of the old three
    if (saved) G = { state: saved.state, mode: saved.mode === 'ai' ? 'ai' : '2p', skill: saved.skill != null ? clampSkill(saved.skill) : saved.level != null ? OLD_LEVEL[saved.level] || prefs.skill : prefs.skill, token: tok, daily: saved.daily || null, try: saved.daily ? saved.try || dailyTryOf(saved.daily) : 0 };
    else if (opts.daily) {
      // the daily game: the pond and who places first come from the date, and the computer is always the same level
      G = { state: L.newGame(dailySeed(opts.daily), dailyStart(opts.daily)), mode: 'ai', skill: DAILY_SKILL, token: tok, daily: opts.daily, try: dailyBegin(opts.daily) };
    } else {
      start = opts.start != null ? opts.start : whoStarts(mode, !!opts.again);
      G = { state: L.newGame((Math.random() * 4294967296) >>> 0, start), mode: mode, skill: opts.skill == null ? prefs.skill : clampSkill(opts.skill), token: tok, daily: null };
      prefs.lastStart = start; if (mode === 'ai') prefs.aiStart = start;
      savePrefs();
    }
    // what the achievements go by: every pawn so far as { p, c, ms }, the opening flower as { p, c }, how long the game has taken
    G.moves = saved && Array.isArray(saved.moves) ? saved.moves : []; G.bonus = (saved && saved.bonus) || null;
    G.t0 = clock().t; G.spent = !saved ? 0 : typeof saved.spent === 'number' ? saved.spent : null;      // time played before this sitting (unknown for an older save)
    G.hurried = !!(saved && saved.hurried); G.resumed = !!(saved && saved.mid);
    if (G.moves.length !== G.state.pawns.length) {                    // a game kept before there was a log: count its pawns, leave their colors unknown
      G.moves = G.state.pawns.map(function (pw) { return { p: pw.p, c: -1, ms: null }; }); G.partial = true;
    }
    ui = freshUI(); hurry = false; holds = {}; keepAwake(false); screen = 'game'; turn = null; heldPops = []; hideFound();
    showTitle(false); closeSheets();
    seatEl[0].hidden = seatEl[1].hidden = false; menuBtn.hidden = false;
    applyLayout(); resetView();
    var st = G.state, kept = saved && saved.at ? (clock().t - saved.at) / 3600000 : 0;
    persist(); refreshSeats();
    if (saved) { award({ type: 'ui', what: 'resume', hours: kept }); if (saved.mid) award({ type: 'ui', what: 'countback' }); }
    else award({ type: 'start', mode: G.mode, level: G.skill, daily: G.daily, tryNo: G.try || 1, fresh: true });
    if (st.phase === 'resolve') runCount();
    else if (G.daily && st.phase === 'bonus') dealDaily();
    else if (st.phase !== 'over' && !isHuman(st.turn)) computerTurn();
    else if (st.phase === 'place') newTurn(!saved);
  }
  function playAgain() { startGame(G.mode, G.daily ? { daily: G.daily } : { again: true }); }      // a daily game again: the same pond

  // ------------------------------------------------------------------ the daily game
  // One pond a day, the same for everyone who plays that day where they are: the scatter, who places first, and the
  // computer's answer to any position all follow from the date. Always against the same level.
  var DAILY_SKILL = 3, MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], fakeToday = null;
  function today() {
    var d = new Date(), two = function (v) { return (v < 10 ? '0' : '') + v; };
    return fakeToday || d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
  }
  function hash32(str) {                                              // FNV-1a
    var h = 2166136261, i;
    for (i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function dailySeed(date) { return hash32('lacuna daily ' + date); }
  function dayNumber(date) { var p = date.split('-'); return Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000); }
  function dailyStart(date) { return dayNumber(date) % 2; }           // the player and the computer take turns starting, day by day
  function dailyLabel(date) { var p = date.split('-'); return MONTHS[+p[1] - 1] + ' ' + (+p[2]); }
  // the computer's dice for one decision of a daily game: the same for everyone who has reached the same turn
  function dailyDice(st) { return L.mulberry32(hash32(G.daily + '/' + st.phase + '/' + st.pawns.length)); }
  // The day's flower. Whoever places first in a daily game is given it: nobody chooses, so everyone who plays that
  // day starts from the same position. (It is the draw the computer's dice already made on the days it places first.)
  function dailyColor(date) { return Math.floor(L.mulberry32(hash32(date + '/bonus/0'))() * L.NCOL); }
  var DEAL_MS = 1900;                                                 // long enough to read which flower it is
  function dealDaily() {
    var tok = G.token, st = G.state;
    ui.lock = true; refreshSeats(); kick(DEAL_MS);
    setTimeout(function () {                                          // reading time, so not cut short for reduced motion
      if (!G || G.token !== tok || screen !== 'game' || st.phase !== 'bonus') return;
      ui.bonus = dailyColor(G.daily); ui.lock = false; confirmBonus();
    }, DEAL_MS);
  }
  // What the player made of each day's pond. Kept for a day: starts, the times its pond has been begun afresh; plays,
  // the games finished on it; and the result of the first of those, with try saying which start that game was:
  // won, colors [the player's, the computer's], flowers likewise, counts (the flowers of each color either side holds)
  // and ruler ({ c, mm, tie }) where the game came down to a measurement. Results kept before counts and ruler were
  // have neither.
  var DAILY_KEY = 'lacuna.daily.v1';
  function dailyStore(all) {
    var days = Object.keys(all).sort();
    while (days.length > 40) delete all[days.shift()];                 // keep six weeks or so
    store.set(DAILY_KEY, all);
  }
  function dailyRecord(date) { var e = (store.get(DAILY_KEY) || {})[date]; return e && e.won != null ? e : null; }      // null until a game on it is finished
  function dailyBegin(date) {                                         // a fresh start on that day's pond: which try it is
    var all = store.get(DAILY_KEY) || {}, e = all[date] || (all[date] = {});
    e.starts = Math.max(e.starts || 0, e.plays || 0) + 1;
    dailyStore(all); return e.starts;
  }
  function dailyTryOf(date) {                                         // for a game begun before tries were counted
    var e = (store.get(DAILY_KEY) || {})[date] || {};
    return Math.max(1, e.starts || 0, (e.plays || 0) + 1);
  }
  // A verdict (logic.js) as the page keeps and shares it: from the player's side of the table.
  function resultOf(v) {
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var res = { won: v.winner === 0, colors: [v.colors[0], v.colors[1]], flowers: [sum(v.counts[0]), sum(v.counts[1])], counts: [v.counts[0].slice(), v.counts[1].slice()] };
    if (v.ruler) res.ruler = { c: v.ruler.c, mm: +v.ruler.mm.toFixed(3), tie: !!v.ruler.tie };
    if (v.winner < 0) res.drawn = true;                              // nobody on four colors: flowers left dead level between the sides
    return res;
  }
  function outcome(res) { return res.drawn ? 'Drew' : res.won ? 'Won' : 'Lost'; }
  function recordDaily(date, res, tryNo) {
    var all = store.get(DAILY_KEY) || {}, e = all[date] || (all[date] = {}), k;
    if (e.won == null) { for (k in res) e[k] = res[k]; e.try = tryNo || 1; }      // the first result is the one on record
    e.plays = (e.plays || 0) + 1; e.starts = Math.max(e.starts || 0, e.plays);
    dailyStore(all);
  }
  function startDaily() {
    var date = today(), saved = store.get('lacuna.save.v1');
    if (saved && saved.daily === date && saved.state && saved.state.v === 1 && saved.state.phase !== 'over') startGame(null, null, saved);      // today's, left unfinished: carry on
    else startGame('ai', { daily: date });
  }
  // ------------------------------------------------------------------ achievements
  // The rules are in awards.js. This is the page's side of it: telling the rules what happened, keeping what has been
  // found, and showing it. One found while pawns are being placed pops up on the pond's rim, on the side of whoever
  // found it. Nothing pops up over the count: what turns up then, and what the finished game earns, is listed on the
  // pond for a few seconds once the count is done.
  var AW = window.LacunaAwards, AWARDS_KEY = 'lacuna.awards.v1', awards = AW.mend(store.get(AWARDS_KEY)), fakeNow = null;
  var popQueue = [], heldPops = [], popTimer = 0, popWho = 0, foundTimer = 0, knocks = 0, soundOffAt = -1e9, FOUND_MAX = 5;
  function saveAwards() { store.set(AWARDS_KEY, awards); }
  function spell(n) { return ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] || String(n); }
  function foundCount() { return Object.keys(awards.got).filter(function (id) { return AW.BY[id]; }).length; }
  // the time, as the rules want it: in the player's own time zone
  function clock() {
    var d = fakeNow != null ? new Date(fakeNow) : new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), wd: d.getDay(), h: d.getHours(), min: d.getMinutes(), t: d.getTime() };
  }
  // Tell the rules what happened; show what was found. who: the seat that did it, which decides where it pops up.
  function award(ev, who) {
    var ids = [];
    if (!ev.at && !ev.t) ev.t = clock().t;
    try { ids = AW.on(awards, ev); } catch (e) { setTimeout(function () { throw e; }, 0); }      // a rule gone wrong must not stop the game
    saveAwards();
    if (ids.length) announce(ids, who || 0, ev.type === 'end');
    return ids;
  }
  function announce(ids, who, atEnd) {
    refreshAwardsEntry();
    if (prefs.awards === 'off') { heldPops = []; return; }
    if (atEnd) { showFound(ids.concat(heldPops)); heldPops = []; return; }
    // Nothing pops up over the count: what turns up while it plays (the last pawn's, too) is listed when it ends.
    // And nothing pops up during the game at all where the setting says to wait for the end.
    var playing = screen === 'game' && G && !sheetOpen() && !fx.final, counting = playing && G.state.phase !== 'bonus' && G.state.phase !== 'place';
    if (counting || (playing && prefs.awards === 'end')) { heldPops = heldPops.concat(ids); return; }
    ids.forEach(function (id) { popQueue.push({ id: id, who: who }); });
    nextPop();
  }
  function awardRow(a, cls) {                                         // emoji, name and how, as the list and the page both show one
    var row = el(cls === 'li' ? 'li' : 'span', cls === 'li' ? null : 'row'), tx = el('span', 'tx');
    var e = el('span', 'pe', a.e); e.setAttribute('aria-hidden', 'true');
    tx.appendChild(el('b', null, a.name)); tx.appendChild(el('i', null, a.how));
    row.appendChild(e); row.appendChild(tx); return row;
  }
  function placePop(who) {
    var box = $('pop'), rot = 0, x = LO.W / 2, y = LO.H - LO.safe.b - 40, hh, d, m;      // over a sheet: the foot of the screen
    box.style.fontSize = clamp(LO.B / 26, 15, 18) + 'px';
    if (!sheetOpen()) {
      // On the pond's outer ripples, beyond where flowers land and short of anything on the players' sides (or as
      // near to that as the screen allows): on the finder's side, and turned to face them when two people sit
      // across the screen.
      rot = screen === 'game' && across() ? LO.seats[who].rot : 0;
      hh = box.firstElementChild.offsetHeight / 2 || 17; m = hh + 3;
      d = Math.min((L.SCATTER_R + L.FLOWER_R) * LO.k + 2 + hh, LO.clearR - 1 - hh);
      x = clamp(LO.bcx - Math.sin(rot) * d, LO.safe.l + m, LO.W - LO.safe.r - m); y = clamp(LO.bcy + Math.cos(rot) * d, LO.safe.t + m, LO.H - LO.safe.b - m);
    }
    popWho = who; box.style.left = x + 'px'; box.style.top = y + 'px'; box.style.setProperty('--rot', rot + 'rad');
  }
  function nextPop() {
    if (popTimer || !popQueue.length) return;
    var q = popQueue.shift(), a = AW.BY[q.id], box = $('pop'), inner = box.firstElementChild, e = el('span', 'pe', a.e);
    e.setAttribute('aria-hidden', 'true');
    inner.textContent = ''; inner.appendChild(e); inner.appendChild(el('span', 'pn', a.name));
    $('awSay').textContent = 'Achievement: ' + a.name + (/[.?!\u2026]$/.test(a.name) ? ' ' : '. ') + a.how;
    box.hidden = false; box.className = 'pop'; placePop(q.who); void box.offsetWidth; box.className = 'pop in';
    sfx.award();
    popTimer = setTimeout(function () {
      box.className = 'pop out';
      popTimer = setTimeout(function () { box.hidden = true; popTimer = 0; nextPop(); }, reduceMotion ? 60 : 240);
    }, popQueue.length ? 1500 : 2300);                                // quicker when more are waiting behind it
  }
  // The list on the pond when a game ends: up to five lines, the last a count of the rest where there are more. It
  // stays a few seconds, or until the pond is tapped, so that it does not sit over how the game ended; tapping the
  // list itself opens the full page.
  function placeFound() {
    var box = $('found');
    var fs = clamp(LO.B / 25.4, 14.5, 17.5);
    box.style.left = LO.bcx + 'px'; box.style.top = LO.bcy + 'px'; box.style.fontSize = fs + 'px'; box.style.maxWidth = Math.min(LO.B - 44, 21.5 * fs) + 'px';
    box.style.setProperty('--rot', (across() ? LO.seats[0].rot : 0) + 'rad');      // two players: it faces gold, whose side the menu is on
    box.setAttribute('data-tiny', LO.B < 240 ? '1' : '');            // on a very small pond, the names alone
  }
  function showFound(ids) {
    var max = LO.B < 300 ? FOUND_MAX - 2 : LO.B < 420 ? FOUND_MAX - 1 : FOUND_MAX;      // a phone's pond has room for four lines, a small window's for three
    var box = $('found'), tok = G ? G.token : -1, shown = ids.length > max ? max - 1 : ids.length;
    if (!ids.length) return;
    clearTimeout(foundTimer);
    foundTimer = setTimeout(function () {                             // a beat after the result, so that is read first
      if (screen !== 'game' || !G || G.token !== tok || sheetOpen()) return;
      box.textContent = '';
      ids.slice(0, shown).forEach(function (id) { box.appendChild(awardRow(AW.BY[id])); });
      $('awSay').textContent = (ids.length === 1 ? 'An achievement: ' : cap(spell(ids.length)) + ' achievements: ') + ids.map(function (id) { return AW.BY[id].name; }).join(', ') + '.';
      if (ids.length > shown) box.appendChild(el('span', 'rest', 'and ' + spell(ids.length - shown) + ' more'));
      placeFound(); box.hidden = false; box.className = ''; void box.offsetWidth; box.className = 'in';
      sfx.award();
      foundTimer = setTimeout(hideFound, 9000);
    }, reduceMotion ? 400 : 1800);                                    // the result and the pond as it ended get a moment to themselves first
  }
  function hideFound() { clearTimeout(foundTimer); foundTimer = 0; if ($('found')) $('found').hidden = true; }
  // The way in from the title: the last three found, and how many of how many.
  function refreshAwardsEntry() {
    var got = awards.got, ids = Object.keys(got).filter(function (id) { return AW.BY[id]; }), last = $('awBtn').querySelector('.last'), k;
    ids.sort(function (a, b) { return got[b] - got[a] || AW.LIST.indexOf(AW.BY[b]) - AW.LIST.indexOf(AW.BY[a]); });
    last.textContent = '';
    for (k = 0; k < 3; k++) last.appendChild(ids[k] ? el('span', null, AW.BY[ids[k]].e) : el('span', 'none'));
    $('awBtn').querySelector('.num').textContent = ids.length + ' of ' + AW.LIST.length;
  }
  function showTitle(on) { titleEl.hidden = !on; $('awBtn').hidden = !on; if (on) { refreshAwardsEntry(); placeAwardsEntry(); } }
  // It sits on the cloth beside the pool: under it on an upright screen, to its right on a wide one, and in either
  // case far enough round the pool's edge to stay clear of the water.
  function placeAwardsEntry() {
    var ab = $('awBtn'), hw = ab.offsetWidth / 2 || 57, hh = ab.offsetHeight / 2 || 40, R = LO.clearR + 2, x, y, d;
    if (LO.portrait) {
      x = LO.bcx; y = (LO.by + LO.B + LO.H - LO.safe.b) / 2;
      y = Math.min(Math.max(y, LO.bcy + R + hh), LO.H - LO.safe.b - hh - 4);
    } else {
      x = (LO.bx + LO.B + LO.W - LO.safe.r) / 2; y = LO.bcy; d = x - hw - LO.bcx;      // how far its near edge is from the middle of the pool
      if (d < R) y = Math.min(LO.bcy + hh + Math.sqrt(R * R - d * d), LO.H - LO.safe.b - hh - 4);
    }
    ab.style.left = x + 'px'; ab.style.top = y + 'px';
  }
  // The page of them. What has been found is listed with how; the rest are named, as clues, except the secret ones.
  function buildAwards() {
    var host = $('awList'), got = awards.got, seen = awards.seen || 0, n = foundCount();
    host.textContent = '';
    $('awCount').textContent = n + ' of ' + AW.LIST.length + ' found.';
    AW.SECTIONS.forEach(function (title, k) {
      var all = AW.LIST.filter(function (a) { return a.sec === k; }), have = all.filter(function (a) { return got[a.id]; }), rest = all.filter(function (a) { return !got[a.id]; });
      var h = el('h2'), ul = el('ul', 'aw');
      h.appendChild(el('span', null, title)); h.appendChild(el('small', null, have.length + ' of ' + all.length)); host.appendChild(h);
      have.forEach(function (a) { var li = awardRow(a, 'li'); if (seen && got[a.id] > seen) li.className = 'new'; ul.appendChild(li); });
      if (have.length) host.appendChild(ul);
      if (!rest.length) return;
      var named = rest.filter(function (a) { return !a.secret; }).map(function (a) { return a.name; }), hid = rest.length - named.length, p = el('p', 'still');
      if (named.length) p.textContent = 'Still to find: ' + named.join(', ') + (hid ? ', and ' + spell(hid) + ' kept secret.' : '.');
      else p.textContent = cap(spell(hid)) + (have.length ? ' more' : '') + (hid === 1 ? ' is' : ' are') + ' kept out of sight until you find ' + (hid === 1 ? 'it.' : 'them.');
      host.appendChild(p);
    });
  }

  // ------------------------------------------------------------------ sharing a result
  // A daily game's result as a few lines of text to paste anywhere: the day, the score with the measurement that
  // settled it where one did, and a row for each color in the order of the trays: a heart of that color for every
  // flower the player holds and a white one for each of the computer's. A ruler marks the color the game turned on.
  // Hearts, because they are the one set of emoji that comes in all seven of Lacuna's colors (circles and squares
  // have no pink and no teal): teal is the light blue heart and olive the brown one. The pink and light blue hearts
  // joined emoji in 2022, so a device that has not been updated since shows those two as empty boxes.
  var SHARE_HEART = { red: '\u2764\uFE0F', teal: '\uD83E\uDE75', olive: '\uD83E\uDD0E', orange: '\uD83E\uDDE1', pink: '\uD83E\uDE77', purple: '\uD83D\uDC9C', blue: '\uD83D\uDC99' };
  var WHITE_HEART = '\uD83E\uDD0D', SPARE_HEART = '\uD83D\uDC9B', RULER_MARK = '\uD83D\uDCCF';
  function shareRow(c, mine, theirs, mark) {
    var heart = SHARE_HEART[COLOR_WORD[c]];
    // (a color this list does not know falls back to a yellow heart and its name)
    return times(heart || SPARE_HEART, mine) + times(WHITE_HEART, theirs) + (heart ? '' : ' ' + COLOR_WORD[c]) + (mark ? ' ' + RULER_MARK : '');
  }
  function times(str, n) { var out = ''; while (n-- > 0) out += str; return out; }
  // how a measurement settled it, in the words the count used: "by a hair" under a twentieth of a millimetre
  function margin(ru) { return ru.tie ? 'on a tie-break' : ru.mm < 0.05 ? 'by a hair' : 'by ' + ru.mm.toFixed(1) + ' mm'; }
  // The address to put under a result: this page's own, where it is the hosted page (the one with a web app manifest)
  // and not a copy of the file opened somewhere else.
  function linkFor(loc, hosted) { return hosted && loc.protocol === 'https:' ? loc.origin + loc.pathname.replace(/index\.html$/, '') : ''; }
  function shareText(date, res, tryNo, link) {
    var lines = ['Lacuna daily, ' + dailyLabel(date) + (tryNo > 1 ? ' (try ' + tryNo + ')' : '')], c;
    lines.push(outcome(res) + ' ' + res.colors[0] + '\u2013' + res.colors[1] + (res.ruler ? ' ' + margin(res.ruler) : ''));
    if (res.counts) {
      lines.push('');
      for (c = 0; c < L.NCOL; c++) lines.push(shareRow(c, res.counts[0][c], res.counts[1][c], !!res.ruler && res.ruler.c === c));
    }
    if (link) lines.push('', link);
    return lines.join('\n');
  }
  function shareSpoken(date, res, tryNo) {                             // the same, for a screen reader, which would read the circles out one by one
    var out = 'Lacuna daily, ' + dailyLabel(date) + (tryNo > 1 ? ', try ' + tryNo : '') + '. ' + outcome(res) + ', ' + res.colors[0] + ' colors to ' + res.colors[1];
    out += (res.ruler ? ', ' + margin(res.ruler).replace(' mm', ' millimetres') : '') + '.';
    if (res.counts) for (var c = 0; c < L.NCOL; c++) out += ' ' + COLOR_WORD[c] + ', ' + res.counts[0][c] + ' to ' + res.counts[1][c] + (res.ruler && res.ruler.c === c ? ', settled by the ruler' : '') + '.';
    return out;
  }
  // Puts text on the clipboard: resolves to whether it did. The old way is tried first, since it answers at once and
  // also works where a page inside a frame may not use the clipboard directly; then the new way.
  function copyText(text) {
    var ta = el('textarea'), was = document.activeElement, ok = false;
    ta.value = text; ta.readOnly = true; ta.tabIndex = -1; ta.setAttribute('aria-hidden', 'true');
    ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;-webkit-user-select:text;user-select:text';
    document.body.appendChild(ta);
    try { ta.focus({ preventScroll: true }); ta.select(); ta.setSelectionRange(0, text.length); ok = !!document.execCommand && document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    try { if (was && was.focus) was.focus({ preventScroll: true }); } catch (e2) { /* nothing to go back to */ }
    if (ok) return Promise.resolve(true);
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; }); } catch (e3) { /* not allowed here */ }
    return Promise.resolve(false);
  }
  var shareCtx = null;                                                // what the sheet is showing: { date, text }
  // copyNow: the player pressed Share, so the text goes straight to the clipboard and the sheet says so
  function openShare(date, res, tryNo, copyNow) {
    var text = shareText(date, res, tryNo, linkFor(location, !!document.querySelector('link[rel="manifest"]'))), box = $('shareText'), m = $('shareMenu');
    shareCtx = { date: date, text: text, lost: !res.won && !res.drawn };
    box.textContent = text; box.setAttribute('aria-label', shareSpoken(date, res, tryNo));
    // the device's own share sheet, where there is one and this page may use it
    var can = typeof navigator.share === 'function';
    try { if (can && typeof navigator.canShare === 'function' && !navigator.canShare({ text: text })) can = false; } catch (e) { can = false; }
    $('shareSend').hidden = !can;
    $('shareSay').textContent = '';
    m.textContent = '';
    m.appendChild(menuItem(3, 'Play again', 'same pond', function () { startGame('ai', { daily: date }); }));
    openSheet('share');
    if (copyNow) copyShare();
  }
  function copyShare(lead) {
    var ctx = shareCtx; if (!ctx) return;
    copyText(ctx.text).then(function (ok) {
      if (shareCtx !== ctx) return;
      var say = $('shareSay');
      if (ok) award({ type: 'ui', what: 'copy', date: ctx.date, lost: ctx.lost });
      say.textContent = (lead || '') + (ok ? 'Copied. Paste it wherever you like.' : 'This page can\u2019t copy here. Select the text above and copy it.');
      if (say.scrollIntoView) say.scrollIntoView({ block: 'nearest' });       // on a short screen it sits below the text
      if (!ok) try { var sel = window.getSelection(), r = document.createRange(); r.selectNodeContents($('shareText')); sel.removeAllRanges(); sel.addRange(r); } catch (e) { /* they can still select it by hand */ }
    });
  }
  function sendShare() {
    var ctx = shareCtx; if (!ctx) return;
    // put away without sending: nothing to say. Not allowed here: take the button away and copy instead
    var failed = function (e) { if (e && e.name === 'AbortError') return; $('shareSend').hidden = true; copyShare('Sending isn\u2019t available here. '); };
    try { navigator.share({ text: ctx.text }).then(function () { award({ type: 'ui', what: 'send', lost: ctx.lost }); if (shareCtx === ctx) $('shareSay').textContent = ''; }, failed); } catch (e) { failed(e); }
  }
  function shareNow() { if (G && G.daily && G.result) openShare(G.daily, G.result, G.try, true); }

  function toTitle() {
    if (G) G.token++;
    screen = 'title'; ui = freshUI(); heldPops = []; hideFound(); knocks = 0; hurry = false; holds = {}; keepAwake(false);
    seatEl[0].hidden = seatEl[1].hidden = true; menuBtn.hidden = true; closeSheets();
    showTitle(true); buildMainMenu(); applyLayout();
  }

  function confirmBonus() {
    if (!G || G.state.phase !== 'bonus' || ui.bonus < 0) return;
    var st = G.state, p = st.start, c = ui.bonus, i = L.bonusFlower(st, c);
    L.takeBonus(st, i); ui.bonus = -1;
    G.bonus = { p: p, c: c }; award({ type: 'bonus', human: isHuman(p) }, p);
    // the chosen flower goes to its tray, the other six go back, and the rest are poured
    sfx.take(0); sendToTray(i, p, 0, 620, offerSpot(c));
    if (fx.offer) { fx.offer.gone = now(); fx.offer.taken = c; }
    pour(reduceMotion ? 0 : 420);
    afterMove();
  }
  function confirmPlace() {
    if (!G || G.state.phase !== 'place' || !ui.sel || ui.held || ui.lock) return;
    commitMove(ui.sel.line.i, ui.sel.line.j, ui.sel.t);
  }
  function commitMove(i, j, t) {
    var st = G.state, p = st.turn, mine = isHuman(p), spent = mine && turn && turn.t0 != null ? Math.max(0, now() - turn.t0) : null, tried = mine && turn ? turn.tried : 0;
    try { L.place(st, i, j, t); } catch (e) { note('That spot isn’t free.', 1400); return; }
    var pw = st.pawns[st.pawns.length - 1];
    V.pawnT0.push(now()); fx.ripples.push({ x: pw.x, y: pw.y, t0: now() + 60 });
    sfx.place(); sfx.take(120); sfx.take(250);
    sendToTray(i, p, 140); sendToTray(j, p, 260);
    ui = freshUI(); kick(1000);
    G.moves.push({ p: p, c: st.flowers[i].c, ms: spent });
    if (mine) award({ type: 'place', state: st, move: { i: i, j: j, t: t }, moves: G.moves, bonus: G.bonus, human: [isHuman(0), isHuman(1)], ms: spent, tried: tried }, p);
    afterMove();
  }
  function afterMove() {
    var st = G.state;
    persist(); refreshSeats();
    if (st.phase === 'resolve') runCount();
    else if (!isHuman(st.turn)) computerTurn();
    else newTurn(true);
  }
  // A person's turn begins: how long they take over it, how many pairs they try and how often they miss are all
  // counted from here. timed: false for a turn picked up from a saved game, whose start nobody saw.
  var turn = null;
  function newTurn(timed) { turn = { t0: timed ? Math.max(now(), fx.pourUntil - 500) : null, seen: {}, tried: 0, misses: 0 }; }
  function noteTry() {
    if (!turn || !ui.sel) return;
    var key = ui.sel.line.i + ':' + ui.sel.line.j;
    if (!turn.seen[key]) { turn.seen[key] = 1; turn.tried++; }
  }

  function computerTurn() {
    var tok = G.token, st = G.state, p = st.turn, rng = G.daily ? dailyDice(st) : Math.random;
    ui.lock = true; ui.think = p; refreshSeats();
    // Not before the flowers have settled, or before the seven on offer have all appeared. And where the top level is
    // about to work the end of the game out, which can hold the screen still for a moment at a time, not before the
    // last move's flowers have reached their tray.
    var deep = st.phase === 'place' && (AI.LEVELS[G.skill - 1].exact || 0) >= 2 * L.NPAWN - st.pawns.length;
    sleep(Math.max(st.phase === 'bonus' ? 1100 : deep ? 1050 : 650, fx.pourUntil - now() + 150)).then(function () {
      if (!G || G.token !== tok) return;
      if (st.phase === 'bonus') {
        ui.bonus = st.flowers[L.chooseBonus(st, rng)].c; sfx.tap(); kick(800);
        return sleep(800).then(function () { if (!G || G.token !== tok) return; ui.think = -1; ui.lock = false; confirmBonus(); });
      }
      return ponder(st, tok, rng).then(function (m) {
        if (!G || G.token !== tok) return;
        if (!m) { ui.think = -1; ui.lock = false; refreshSeats(); return; }
        var r = L.lineCheck(st, m.i, m.j), a = st.flowers[m.i], b = st.flowers[m.j], home = rackScreen(p), dur = reduceMotion ? 1 : 720;
        // carry the pawn from the rack to its spot; the pair lights up as it arrives
        ui.think = -1; ui.alts = [];
        ui.sel = { line: { i: m.i, j: m.j, ax: a.x, ay: a.y, bx: b.x, by: b.y, spans: r.spans, len: r.len }, t: m.t };
        ui.auto = { t0: now(), dur: dur, x: home.x, y: home.y, s: home.s };
        refreshSeats(); kick(dur + 900);
        return sleep(dur * 0.85).then(function () { if (G && G.token === tok) sfx.line(); return sleep(dur * 0.15 + 620); }).then(function () {
          if (!G || G.token !== tok) return;
          ui.lock = false; ui.auto = null; commitMove(m.i, m.j, m.t);
        });
      });
    });
  }
  // The computer's choice of spot. Every level answers at once except the top one near the end of the game, which
  // works the last pawns out exactly: that runs in short bursts so the screen stays alive, for THINK_MS at most.
  var THINK_MS = 1500;
  function ponder(st, tok, rng) {
    var th = AI.thinkAbout(st, G.skill, rng || Math.random, { ms: THINK_MS });
    return new Promise(function (resolve) {
      (function burst() {
        if (!G || G.token !== tok) { resolve(null); return; }
        try { if (th.step(14)) resolve(th.move); else setTimeout(burst, 0); }
        catch (e) {                                                   // never leave the game waiting on a pawn: play a plain move, and let the error be seen
          resolve(L.chooseMove(st, 1, Math.random)); setTimeout(function () { throw e; }, 0);
        }
      })();
    });
  }

  // ------------------------------------------------------------------ the second half: closest pawn takes each flower
  var CLOSE_MM = 6, CLOSE_MAX = 3;      // leftovers closer than this between the two sides get the ruler; at most this many, the tightest ones
  // The part of the pool nearer to pawn k than to any other pawn, as a polygon in mat millimetres.
  function pawnCell(k) {
    var P = G.state.pawns, me = P[k], R = 246, poly = [], i, j;
    for (i = 0; i < 72; i++) poly.push([R * Math.cos(i / 72 * 6.283185), R * Math.sin(i / 72 * 6.283185)]);
    for (j = 0; j < P.length && poly.length; j++) {
      if (j === k) continue;
      var nx = P[j].x - me.x, ny = P[j].y - me.y, mx = (P[j].x + me.x) / 2, my = (P[j].y + me.y) / 2, out = [];
      for (i = 0; i < poly.length; i++) {
        var a = poly[i], b = poly[(i + 1) % poly.length];
        var da = (a[0] - mx) * nx + (a[1] - my) * ny, db = (b[0] - mx) * nx + (b[1] - my) * ny;      // negative: on this pawn's side
        if (da <= 0) out.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) { var u = da / (da - db); out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
      }
      poly = out;
    }
    return poly;
  }
  var WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function word(n) { return n < WORDS.length ? WORDS[n] : String(n); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // One pawn at a time: light the water nearest to it, draw a line to each flower it is closest to, send those to its
  // side, clear them off the pond. Flowers too close to call wait for the ruler, which comes out once every pawn has
  // had its turn. The order is the one with the most suspense (countPlan in logic.js): the flower that wins the game
  // as late as that allows, the ruler's call where a close one can be it, and before it whatever has least riding on it.
  function runCount() {
    var tok = G.token, st = G.state;
    ui = freshUI(); ui.lock = true; hurry = false; holds = {};
    if (waiting) { clearTimeout(waiting.timer); waiting = null; }
    heldPops = heldPops.concat(popQueue.map(function (q) { return q.id; })); popQueue = [];      // achievements still waiting to pop up wait for the end now
    CK = { v0: 0, stamp: now(), rate: 1 };
    G.before = JSON.parse(JSON.stringify(st));
    var results = L.resolveAll(st), by = {};
    persist();
    results.forEach(function (r) { by[r.flower] = r; });
    var plan = L.countPlan(st, results, { closeMm: CLOSE_MM, closeMax: CLOSE_MAX });
    var close = plan.ruler.map(function (i) { return by[i]; });       // in the order the ruler will take them
    // have: what each side holds as the count goes, which is all that anyone watching knows
    var C = cnt = { cells: [], active: null, pending: {}, duel: null, done: false, flash: null, log: [], plan: plan,
                    have: [[0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0]],
                    say: st.stuck ? 'No clear lines are left. Every flower goes to the closest pawn.' : 'Every flower left goes to the closest pawn.' };
    G.before.flowers.forEach(function (f) { if (f.owner >= 0) C.have[f.owner][f.c]++; });
    close.forEach(function (r) { C.pending[r.flower] = true; });
    function alive() { return !!G && G.token === tok && cnt === C; }
    function until(v) { return new Promise(function (res) { waiting = { target: v, done: res, timer: 0 }; armWait(); }); }
    function wait(ms) { return until(vnow() + ms); }
    syncClock(); refreshSeats(); kick(0);

    (async function () {
      await wait(1500); if (!alive()) return;
      for (var n = 0; n < plan.acts.length; n++) {
        if (plan.acts[n].ruler) {                                    // the ruler, for the flowers too close to call
          C.active = null;
          C.say = cap(word(close.length)) + (close.length === 1 ? ' flower is' : ' flowers are') + ' too close to call. Out comes the ruler.';
          C.log.push({ ruler: close.length });
          refreshSeats();
          await wait(1700); if (!alive()) return;
          for (var q = 0; q < close.length; q++) { await duel(C, close[q], wait, until, alive); if (!alive()) return; }
          continue;
        }
        var k = plan.acts[n].pawn, pw = st.pawns[k], p = pw.p, cell = pawnCell(k), reach = 0, m;
        cell.forEach(function (c) { reach = Math.max(reach, Math.hypot(c[0] - pw.x, c[1] - pw.y)); });
        var mine = plan.acts[n].flowers.map(function (i) { return by[i]; });
        var held = close.filter(function (r) { return C.pending[r.flower] && (r.pawn === k || r.rivalPawn === k); });      // in doubt for this pawn, whichever way it will fall
        var a = C.active = { pawn: k, p: p, t0: vnow(), links: [], maybe: {}, cell: cell, reach: reach, out: 0 };
        held.forEach(function (r) { a.maybe[r.flower] = true; });
        C.say = 'Closest to this ' + NAMES[p].toLowerCase() + ' pawn: ' + (mine.length ? word(mine.length) + (mine.length === 1 ? ' flower' : ' flowers') : held.length ? 'nothing for sure' : 'nothing') + '.' +
          (held.length ? ' ' + cap(word(held.length)) + (mine.length ? ' more' : '') + (held.length === 1 ? ' is' : ' are') + ' too close to call.' : '');
        C.log.push({ pawn: k, took: mine.length, held: held.length });
        sfx.pawnUp(p); refreshSeats();
        await wait(520); if (!alive()) return;
        for (m = 0; m < mine.length; m++) {                          // first show everything this pawn is closest to...
          a.links.push({ flower: mine[m].flower, t0: vnow(), gone: 0, maybe: false }); sfx.link(m, p);
          await wait(330); if (!alive()) return;
        }
        for (m = 0; m < held.length; m++) {
          a.links.push({ flower: held[m].flower, t0: vnow(), gone: 0, maybe: true }); sfx.maybe();
          await wait(300); if (!alive()) return;
        }
        await wait(mine.length || held.length ? 650 : 300); if (!alive()) return;
        for (m = 0; m < mine.length; m++) {                          // ...then score them one at a time: each lands before the next leaves
          var wins = mine[m].flower === plan.decider;
          if (wins) {                                                // a breath before the flower that wins the game
            C.say = 'This one wins the game for ' + NAMES[p] + '.'; C.log.push({ wins: mine[m].flower, pawn: k });
            refreshSeats(); sfx.drum();
            await wait(1300); if (!alive()) return;
          }
          a.links[m].gone = vnow();
          await scoreFlower(mine[m].flower, p, wait, wins ? 1.5 : 1); if (!alive()) return;
          C.have[p][mine[m].c]++;
        }
        a.out = vnow(); C.cells.push({ poly: cell, p: p, t0: a.out });
        await wait(260); if (!alive()) return;
      }
      C.active = null;
      C.done = true; kick(900);
      await wait(650); if (!alive()) return;
      fx.final = true; ui.lock = false; G.before = null; persist(); sfx.win();
      holds = {}; hurry = false;
      if (wake.want) wake.timer = setTimeout(function () { keepAwake(false); }, WAKE_AFTER);      // long enough to read how it came out, then the screen is the phone's again
      var sc = L.score(st);
      // what it came down to: kept with the day's result, what Share hands over, and what the achievements go by
      var verdict = L.verdict(st, results, plan), rec = G.daily ? dailyRecord(G.daily) : null;
      if (G.daily) { G.result = resultOf(verdict); recordDaily(G.daily, G.result, G.try); }
      award({ type: 'end', state: st, results: results, plan: plan, verdict: verdict, moves: G.partial ? [] : G.moves, bonus: G.bonus, mode: G.mode, level: G.skill,
              human: [isHuman(0), isHuman(1)], names: COLOR_WORD, hurried: !!G.hurried, pace: prefs.pace, resumed: !!G.resumed, sound: !!prefs.sound,
              daily: G.daily ? { date: G.daily, tryNo: G.try || 1, first: !rec, priorLost: !!rec && !rec.won && !rec.drawn } : null,
              ms: G.spent == null ? null : Math.max(0, G.spent + clock().t - G.t0), at: clock() });
      if (sc.winner >= 0) {
        C.flash = { p: sc.winner, t0: now() };
        st.pawns.forEach(function (pn, n) { if (pn.p === sc.winner) fx.ripples.push({ x: pn.x, y: pn.y, t0: now() + n * 80, color: METAL[sc.winner] }); });
      }
      refreshSeats(); kick(2600);
    })();
  }
  // One flower leaves the pond, crosses to its side and lands, with a note that climbs as that color fills up.
  // slow: how much longer than usual the crossing takes (the flower that wins the game takes its time).
  var FLY = 640;
  async function scoreFlower(i, p, wait, slow) {
    var fly = FLY * (slow || 1);
    sendToTray(i, p, 0, fly / Math.max(1, CK.rate)); sfx.lift();
    await wait(fly + 30);
    sfx.score(V.fl[i].si + 1);
    await wait(240);
  }
  // How far the glass ends up pushed in (mm either side of center), how fast it goes there, and how slowly the rulers
  // finish, all set by how close the call is, so that the last moment can be followed at that magnification.
  function duelOptics(d) {
    var gap = d.rd - d.d;
    d.vEnd = clamp(gap * 5, 1.2, 12); d.zc = Math.min(3, 0.9 * d.vEnd / Math.max(gap, 1e-6));
    d.se = clamp(0.25 * d.vEnd * (d.run / 1000) / d.d, 0.004, 0.2);
    return d;
  }
  // Each pair of rival pawns the ruler has to try: the closest of each side and, while those are dead level, the next-closest.
  function duelRounds(st, r) {
    var f = st.flowers[r.flower], by = [[], []], rounds = [], k;
    st.pawns.forEach(function (p, n) { by[p.p].push({ pawn: n, d: Math.hypot(p.x - f.x, p.y - f.y) }); });
    by[0].sort(function (a, b) { return a.d - b.d; }); by[1].sort(function (a, b) { return a.d - b.d; });
    for (k = 0; k < Math.min(by[0].length, by[1].length); k++) {
      rounds.push({ mine: by[r.owner][k], rival: by[1 - r.owner][k] });
      if (Math.abs(by[0][k].d - by[1][k].d) > 1e-9) break;
    }
    return rounds;
  }
  async function duel(C, r, wait, until, alive) {
    var st = G.state, have = C.have, won = [0, 0], rounds = duelRounds(st, r), c, i, k, d = null, tied = false;
    for (c = 0; c < 7; c++) { if (have[0][c] >= 4) won[0]++; else if (have[1][c] >= 4) won[1]++; }
    // What rides on it, from what both sides can see: taking this flower would give a side the color (1) or, if that
    // is its fourth color, the game (2). Either pawn may turn out the closer, as far as anyone watching knows.
    var open = have[0][r.c] < 4 && have[1][r.c] < 4, can = [0, 1].map(function (s) { return open && have[s][r.c] === 3 ? (won[s] === 3 ? 2 : 1) : 0; });
    var forGame = can[0] === 2 && can[1] === 2, oneGame = forGame ? -1 : can[0] === 2 ? 0 : can[1] === 2 ? 1 : -1, forColor = can[0] >= 1 && can[1] >= 1;
    var oneColor = forColor || oneGame >= 0 ? -1 : can[0] === 1 ? 0 : can[1] === 1 ? 1 : -1;
    for (k = 0; k < rounds.length; k++) {
      var a = rounds[k].mine, b = rounds[k].rival, gap = b.d - a.d;
      tied = gap <= 1e-9;
      d = C.duel = duelOptics({ flower: r.flower, c: r.c, owner: r.owner, pawn: a.pawn, rival: b.pawn, d: a.d, rd: b.d, t0: vnow(), lead: 900,
                                run: 2600 + 1600 * (1 - clamp(gap / CLOSE_MM, 0, 1)), hit: 0, out: 0, loupe: null, lo: null });
      C.say = k ? 'The next-closest pawns decide it.' : forGame ? 'Too close to call. This one decides the game.'
        : oneGame >= 0 ? 'Too close to call. If ' + NAMES[oneGame] + ' is closer, ' + NAMES[oneGame] + ' wins the game.'
        : forColor ? 'Too close to call. This one decides the ' + COLOR_WORD[r.c] + ' flowers.'
        : oneColor >= 0 ? 'Too close to call. If ' + NAMES[oneColor] + ' is closer, the ' + COLOR_WORD[r.c] + ' flowers are ' + NAMES[oneColor] + '\u2019s.' : 'Too close to call\u2026';
      refreshSeats(); sfx.drum();
      // ticks that slow as the rulers creep in; together they last exactly as long as the run
      var steps = Math.round(d.run / 175), sum = 0, due = d.t0 + d.lead;
      for (i = 0; i < steps; i++) sum += 1 + 2.2 * i / steps;
      await until(due); if (!alive()) return;
      for (i = 0; i < steps; i++) { sfx.creep(i / steps); due += d.run * (1 + 2.2 * i / steps) / sum; await until(due); if (!alive()) return; }
      d.hit = vnow();
      if (tied) sfx.tie(); else sfx.hit(r.owner);
      C.say = tied ? 'Dead level, at ' + a.d.toFixed(2) + ' mm each.' : NAMES[r.owner] + ' is closer, by ' + (gap < 0.05 ? 'a hair' : gap.toFixed(1) + ' mm') + '.';
      C.log.push({ duel: r.flower, round: k, tied: tied, owner: r.owner, gap: gap, forColor: forColor, forGame: forGame, oneGame: oneGame, oneColor: oneColor });
      refreshSeats();
      await wait(tied ? 1700 : 1900); if (!alive()) return;
      d.out = vnow();
      if (tied) { await wait(420); if (!alive()) return; }
    }
    if (tied) {                                                    // level all the way down: the side with a pawn left over has it
      C.duel = null; C.say = NAMES[r.owner] + ' has a pawn to spare, and takes it.'; refreshSeats();
      await wait(1500); if (!alive()) return;
    }
    delete C.pending[r.flower];
    await scoreFlower(r.flower, r.owner, wait, r.flower === C.plan.decider ? 1.5 : 1); if (!alive()) return;
    C.have[r.owner][r.c]++;
    C.duel = null;
  }

  // ------------------------------------------------------------------ sound: a few soft synthesized taps
  var AC = null, master = null;
  function audioUnlock() {
    if (!prefs.sound) return;
    try {
      if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return; AC = new C(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); }
      if (AC.state === 'suspended') AC.resume();
    } catch (e) { AC = null; }
  }
  function tone(freq, dur, type, vol, delay, slide) {
    if (!AC || !prefs.sound) return;
    try {
      var t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }
  var SCALE = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3];
  var sfx = {
    tap: function () { tone(880, 0.06, 'triangle', 0.10); },
    no: function () { tone(150, 0.16, 'sine', 0.22, 0, 90); },
    line: function () { tone(660, 0.16, 'sine', 0.14); tone(990, 0.2, 'sine', 0.07, 0.03); },
    place: function () { tone(1760, 0.5, 'sine', 0.10); tone(2637, 0.35, 'sine', 0.05); tone(120, 0.14, 'sine', 0.25, 0, 70); },
    take: function (ms) { tone(520 + Math.random() * 80, 0.07, 'triangle', 0.12, (ms || 0) / 1000); },
    pour: function () { for (var i = 0; i < 22; i++) tone(500 + Math.random() * 700, 0.05, 'triangle', 0.05, 0.1 + i * 0.045 + Math.random() * 0.03); },
    pawnUp: function (p) { tone(p === 0 ? 392 : 329.6, 0.22, 'sine', 0.11); tone(p === 0 ? 784 : 659.3, 0.16, 'sine', 0.04, 0.02); },
    link: function (n, p) { tone((p === 0 ? 587.3 : 493.9) * Math.pow(2, Math.min(n, 9) / 6), 0.26, 'triangle', 0.10); },
    lift: function () { tone(430 + Math.random() * 40, 0.06, 'triangle', 0.08); },
    score: function (n) { var f = 523.3 * Math.pow(2, (Math.min(n, 7) - 1) / 6); tone(f, 0.18, 'triangle', 0.12); tone(f * 2, 0.12, 'sine', 0.04, 0.01); },
    tie: function () { tone(1568, 0.8, 'sine', 0.10); tone(1318.5, 0.8, 'sine', 0.10); tone(104, 0.24, 'sine', 0.26, 0, 60); },
    maybe: function () { tone(415.3, 0.24, 'sine', 0.08, 0, 392); },
    drum: function () { tone(82, 0.9, 'sine', 0.22, 0, 55); tone(164, 0.5, 'triangle', 0.05, 0.05); },
    creep: function (u) { tone(620 + 520 * u, 0.05, 'triangle', 0.07 + 0.05 * u); },
    hit: function (p) { tone(p === 0 ? 1568 : 1318.5, 0.9, 'sine', 0.15); tone(p === 0 ? 2093 : 1760, 0.6, 'sine', 0.07, 0.02); tone(104, 0.24, 'sine', 0.3, 0, 60); },
    color: function (c) { tone(SCALE[c] * 2, 0.5, 'sine', 0.10); tone(SCALE[c] * 3, 0.5, 'sine', 0.06, 0.05); },
    win: function () { [523.3, 659.3, 784, 1046.5].forEach(function (f, i) { tone(f, 0.7, 'sine', 0.11, i * 0.11); }); },
    award: function () { tone(1318.5, 0.2, 'sine', 0.06); tone(1975.5, 0.5, 'sine', 0.05, 0.08); }
  };

  // ------------------------------------------------------------------ menus
  function flowerSVG(c, extra) {
    var f = A.flowers[c];
    return '<svg viewBox="-104 -104 208 208" aria-hidden="true"' + (extra || '') + '><path d="' + f.sil + '" fill="' + f.color + '"/><path d="' + f.lines + '" fill="none" stroke="' + CREAM + '" stroke-width="' + (f.sw * 1.4) + '" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  function flowerG(c, x, y, r, deg) {
    var f = A.flowers[c];
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + (deg || 0) + ') scale(' + (r / 100) + ')"><path d="' + f.sil + '" fill="' + f.color + '"/><path d="' + f.lines + '" fill="none" stroke="' + CREAM + '" stroke-width="' + (f.sw * 1.3) + '" stroke-linecap="round" stroke-linejoin="round"/></g>';
  }
  function pawnG(p, x, y, r) { var s = r * 2 * 1.06; return '<image href="' + A.img[p === 0 ? 'medalGold' : 'medalSilver'] + '" x="' + (x - s / 2) + '" y="' + (y - s / 2) + '" width="' + s + '" height="' + s + '"/>'; }
  function menuItem(c, label, hint, fn) {
    var li = el('li'), b = el('button');
    b.innerHTML = flowerSVG(c) + '<span></span>' + (hint ? '<small></small>' : '');
    b.querySelector('span').textContent = label; if (hint) b.querySelector('small').textContent = hint;
    b.addEventListener('click', function () { audioUnlock(); sfx.tap(); fn(); });
    li.appendChild(b); return li;
  }
  function backItem(fn) { var li = el('li'), b = el('button', 'back', 'Back'); b.addEventListener('click', fn); li.appendChild(b); return li; }
  function buildMainMenu() {
    var m = $('mainMenu'), saved = store.get('lacuna.save.v1'); m.textContent = '';
    var date = today(), rec = dailyRecord(date), live = saved && saved.state && saved.state.v === 1 && saved.state.phase !== 'over';
    // today's daily game left unfinished is carried on from its own row; any other game in hand has a row of its own
    if (live && saved.daily !== date) m.appendChild(menuItem(4, 'Continue', saved.daily ? 'daily game' : saved.mode === 'ai' ? 'one player' : 'two players', function () { startGame(null, null, saved); }));
    m.appendChild(menuItem(0, 'Two players', null, function () { startGame('2p', {}); }));
    m.appendChild(menuItem(1, 'One player', SKILLS[prefs.skill - 1][0].toLowerCase(), function () { startGame('ai', {}); }));
    // the daily game: carried on if it was left unfinished; once played, its row opens the result, to share or to play again
    var mid = live && saved.daily === date;
    m.appendChild(menuItem(3, 'Daily game', mid ? 'continue' : rec ? outcome(rec).toLowerCase() + ' ' + rec.colors[0] + '\u2013' + rec.colors[1] : dailyLabel(date),
      rec && !mid ? function () { openShare(date, rec, rec.try || 1, false); } : startDaily));
    // the two that are not games sit side by side underneath, to leave the pool to the rest
    var more = el('li', 'more');
    [['How to play', 'how'], ['Settings', 'settings']].forEach(function (it) {
      var b = el('button', null, it[0]); b.addEventListener('click', function () { audioUnlock(); sfx.tap(); openSheet(it[1]); }); more.appendChild(b);
    });
    m.appendChild(more);
    fitTitle();
  }
  // The title has to fit inside the pool. Where it does not, the pawns shrink, then the definition goes, then the pawns,
  // and last the rows close up.
  function fitTitle() {
    var steps = ['', ' fit1', ' fit1 fit2', ' fit1 fit2 fit3', ' fit1 fit2 fit3 fit4', ' fit1 fit2 fit3 fit4 fit5'], kids = titleEl.children, k;
    if (titleEl.hidden || !kids.length) return;
    for (k = 0; k < steps.length; k++) {
      titleEl.className = 'center' + steps[k];
      if (kids[kids.length - 1].getBoundingClientRect().bottom - (kids[0].offsetParent ? kids[0] : kids[1]).getBoundingClientRect().top <= titleEl.clientHeight + 0.5) break;
    }
  }
  function buildPauseMenu() {
    var m = $('pauseMenu'); m.textContent = '';
    m.appendChild(menuItem(1, 'Back to the game', null, closeSheets));
    m.appendChild(menuItem(5, 'How to play', null, function () { $('pause').hidden = true; openSheet('how'); }));
    m.appendChild(menuItem(2, 'Settings', null, function () { $('pause').hidden = true; openSheet('settings'); }));
    m.appendChild(menuItem(3, 'Achievements', foundCount() + ' of ' + AW.LIST.length, function () { $('pause').hidden = true; openSheet('awards'); }));
    m.appendChild(menuItem(0, 'Start over', G.daily ? 'same pond' : 'new scatter', function () {
      award({ type: 'ui', what: 'startover' });
      startGame(G.mode, G.daily ? { daily: G.daily } : { skill: G.skill, start: G.state.start });
    }));
    m.appendChild(menuItem(6, 'Leave this game', null, function () { persist(); toTitle(); }));
  }
  var SHEETS = ['how', 'pause', 'settings', 'share', 'awards'];
  function sheetOpen() { return SHEETS.some(function (id) { return !$(id).hidden; }); }
  function openSheet(id) {
    if (id === 'pause') buildPauseMenu();
    if (id === 'settings') refreshSettings();
    hideFound();
    $(id).hidden = false;                                            // open before anything is found by opening it, so that pops up over the sheet
    if (id === 'how') award({ type: 'ui', what: 'rules' });
    if (id === 'awards') { award({ type: 'ui', what: 'album' }); buildAwards(); }
    $(id).scrollTop = 0; holdEnd(); syncClock();
  }
  function closeSheets() {
    if (!$('awards').hidden) { awards.seen = clock().t; saveAwards(); }      // what was new on this visit is not new on the next
    SHEETS.forEach(function (id) { $(id).hidden = true; });
    if (screen === 'title') buildMainMenu();                        // the level named beside One player may have changed
    syncClock();
  }

  // ------------------------------------------------------------------ settings
  // The computer's six levels, as ai.js plays them. Each is drawn as one of the pond's flowers.
  var SKILLS = [
    ['Beginner', 'Glances at two spots and takes the better one.'],
    ['Easy', 'Weighs up six spots each turn.'],
    ['Medium', 'Weighs up sixteen spots each turn.'],
    ['Hard', 'Finds the best spot on the pond, every turn.'],
    ['Expert', 'Finds its best spots, then tests each one against your reply.'],
    ['Master', 'Does all of that, and works out the last four pawns exactly.']
  ];
  var SKILL_FLOWER = [1, 6, 0, 3, 5, 4];
  function choices(host, options, pick) {
    options.forEach(function (o) {
      var b = el('button', null, o[1]); b._v = o[0];
      b.addEventListener('click', function () {
        var changed = b.getAttribute('aria-pressed') !== 'true';
        audioUnlock(); pick(o[0]); savePrefs(); sfx.tap(); refreshSettings();
        if (changed) award({ type: 'ui', what: 'setting' });
      });
      host.appendChild(b);
    });
  }
  function buildSettings() {
    SKILLS.forEach(function (sk, k) {
      var b = el('button'); b.innerHTML = flowerSVG(SKILL_FLOWER[k]); b.setAttribute('aria-label', 'Level ' + (k + 1) + ', ' + sk[0]);
      b.addEventListener('click', function () {
        var changed = b.getAttribute('aria-pressed') !== 'true';
        audioUnlock(); prefs.skill = k + 1; savePrefs();
        if (G && G.mode === 'ai' && !G.daily) { G.skill = k + 1; persist(); }      // takes effect from the computer's next pawn
        sfx.score(k + 1); refreshSettings();
        if (changed) { award({ type: 'ui', what: 'setting' }); award({ type: 'ui', what: 'level' }); }
      });
      $('levels').appendChild(b);
    });
    choices($('segFirst'), [['turns', 'Take turns'], ['you', 'You'], ['computer', 'The computer']], function (v) { prefs.first = v; });
    choices($('segPace'), [[0, 'Slow'], [1, 'Steady'], [2, 'Quick']], function (v) { prefs.pace = v; prefs.paceSet = true; });
    choices($('segSound'), [[true, 'On'], [false, 'Off']], function (v) {
      var was = prefs.sound; prefs.sound = v;
      if (was && !v) soundOffAt = now();
      if (!was && v) { audioUnlock(); award({ type: 'ui', what: 'sound', on: true, quick: now() - soundOffAt < 5000 }); }
    });
    choices($('segAwards'), [['now', 'Right away'], ['end', 'At the end'], ['off', 'Never']], function (v) { prefs.awards = v; if (v !== 'end') heldPops = []; });
  }
  function refreshSettings() {
    var inGame = G && screen === 'game', k = inGame && G.mode === 'ai' && !G.daily ? G.skill : prefs.skill;
    $('dailyNote').hidden = !(inGame && G.daily);
    function press(id, v) { Array.prototype.forEach.call($(id).children, function (b) { b.setAttribute('aria-pressed', b._v === v ? 'true' : 'false'); }); }
    Array.prototype.forEach.call($('levels').children, function (b, i) {
      b.classList.toggle('lit', i < k); b.classList.toggle('on', i === k - 1); b.setAttribute('aria-pressed', i === k - 1 ? 'true' : 'false');
    });
    $('levelName').textContent = SKILLS[k - 1][0] + '.'; $('levelSay').textContent = SKILLS[k - 1][1];
    press('segFirst', prefs.first); press('segPace', prefs.pace); press('segSound', prefs.sound); press('segAwards', prefs.awards);
  }
  Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', closeSheets); });
  $('shareCopy').addEventListener('click', function () { audioUnlock(); sfx.tap(); copyShare(); });
  $('shareSend').addEventListener('click', function () { audioUnlock(); sfx.tap(); sendShare(); });
  menuBtn.addEventListener('click', function () { audioUnlock(); openSheet('pause'); });
  $('awBtn').addEventListener('click', function () { audioUnlock(); sfx.tap(); openSheet('awards'); });
  $('found').addEventListener('click', function () { audioUnlock(); sfx.tap(); openSheet('awards'); });

  function buildStatics() {
    buildSettings();
    // wordmark, drawn from the rulebook's lettering
    var lg = A.logo, svg = '<svg class="word" viewBox="0 0 ' + lg.w + ' ' + lg.h + '" role="img" aria-label="Lacuna">';
    lg.paths.forEach(function (p) { svg += '<path d="' + p.d + '" fill="' + p.fill + '"/>'; });
    titleEl.querySelector('.wordslot').outerHTML = svg + '</svg>';
    titleEl.querySelector('.word').addEventListener('click', function () { audioUnlock(); if (++knocks === 7) award({ type: 'ui', what: 'knock' }); });
    titleEl.querySelector('.pair').innerHTML = '<img alt="" src="' + A.img.standGold + '"><img alt="" src="' + A.img.standSilver + '">';
    $('seven').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(function (c) { return flowerSVG(c); }).join('');
    var dash = 'stroke="' + CREAM + '" stroke-width="1.6" stroke-dasharray="5 5" stroke-linecap="round" fill="none"';
    var no = function (x, y) { return '<path d="M' + (x - 7) + ' ' + (y - 7) + 'L' + (x + 7) + ' ' + (y + 7) + 'M' + (x + 7) + ' ' + (y - 7) + 'L' + (x - 7) + ' ' + (y + 7) + '" stroke="#FF5C36" stroke-width="4" stroke-linecap="round"/>'; };
    var yes = function (x, y) { return '<path d="M' + (x - 8) + ' ' + y + 'L' + (x - 2) + ' ' + (y + 6) + 'L' + (x + 9) + ' ' + (y - 7) + '" stroke="#3A9AB1" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'; };
    $('figMove').innerHTML = '<svg viewBox="0 0 320 120" role="img" aria-label="A gold pawn on the line between two teal flowers">' +
      '<path d="M36 92L284 30" ' + dash + '/>' + flowerG(1, 36, 92, 15, 10) + flowerG(1, 284, 30, 15, 40) + pawnG(0, 135.2, 67.2, 19) +
      '<path d="M176 43l22 -5.5m-6 -5l6 5l-3 7M98 62.5l-22 5.5m6 5l-6 -5l3 -7" stroke="' + CREAM + '" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/></svg>';
    $('figBlocked').innerHTML = '<svg viewBox="0 0 320 132" role="img" aria-label="A clear line, a line blocked by a flower, and a line blocked by a pawn">' +
      '<path d="M22 28L112 60" ' + dash + '/>' + flowerG(6, 22, 28, 13, 0) + flowerG(6, 112, 60, 13, 30) + flowerG(2, 84, 24, 13, 15) + yes(60, 62) +
      '<path d="M212 22L300 62" ' + dash + '/>' + flowerG(5, 212, 22, 13, 0) + flowerG(5, 300, 62, 13, 20) + flowerG(4, 254, 41, 13, 0) + no(262, 70) +
      '<path d="M96 108L232 100" ' + dash + '/>' + flowerG(3, 96, 108, 13, 0) + flowerG(3, 232, 100, 13, 12) + pawnG(1, 160, 104.2, 16.5) + no(190, 122) + '</svg>';
    $('figNear').innerHTML = '<svg viewBox="0 0 320 96" role="img" aria-label="A flower goes to the closer of two pawns">' +
      '<path d="M92 50L190 44" stroke="' + METAL[0] + '" stroke-width="2" stroke-linecap="round"/><path d="M190 44L296 62" stroke="' + METAL[1] + '" stroke-width="1.4" stroke-dasharray="4 5" stroke-linecap="round" opacity=".8"/>' +
      pawnG(0, 92, 50, 19) + pawnG(1, 296, 62, 19) + flowerG(0, 190, 44, 15, 8) + '</svg>';
  }

  // ------------------------------------------------------------------ boot
  function loadImages(done) {
    var names = ['border', 'medalGold', 'medalSilver'], left = names.length;
    names.forEach(function (n) {
      var im = new Image();
      im.onload = im.onerror = function () { if (im.naturalWidth) IMG[n] = im; if (--left === 0) done(); };
      im.src = A.img[n];
    });
  }
  function boot(hot) {
    buildStatics(); buildMainMenu(); applyLayout(); showTitle(true);
    loadImages(function () {
      sprites = {}; applyLayout();
      if (hot && hot.state && hot.state.v === 1) startGame(null, null, hot);
    });
    var rt = 0;
    function onResize() {
      clearTimeout(rt);
      rt = setTimeout(function () {
        var was = LO.portrait; applyLayout();
        if (screen === 'game') { refreshSeats(); if (LO.portrait !== was && G && G.state.phase === 'place') award({ type: 'ui', what: 'turn' }); }
      }, 60);
    }
    window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', function () { if (document.hidden) holdEnd(); syncClock(); if (!document.hidden) { dirty = true; kick(50); } else persist(); });
  }
  var hotApi = window.claude && window.claude.hot;
  if (hotApi && hotApi.snapshot) { try { hotApi.snapshot(snapshot); } catch (e) { /* ignore */ } }
  if (hotApi && hotApi.ready) hotApi.ready(function (d) { boot(d || null); }); else boot((hotApi && hotApi.data) || null);

  // Layout self-check used by the play-tests: every tray element on screen, clear of the others and of the pool.
  function audit() {
    var out = [], boxes = [];
    LO.seats.forEach(function (s, p) {
      var it = s.items, g = it.grid, r = it.rack, rows = Math.ceil(6 / r.cols);
      var list = [['grid' + p, g.x, g.y, 7 * g.c, 7.95 * g.c], ['rack' + p, r.x, r.y, r.cols * r.s + (r.cols - 1) * r.gap, rows * r.s + (rows - 1) * r.gap],
                  ['say' + p, it.say.x, it.say.y, it.say.w, Math.min(it.say.h, seatEl[p].querySelector('.say').scrollHeight || it.say.h)], ['acts' + p, it.acts.x, it.acts.y, it.acts.w, it.acts.h], ['over' + p, it.acts.over.x, it.acts.over.y, it.acts.over.w, it.acts.over.h]];
      if (it.menu) list.push(['menu', it.menu.x - 22, it.menu.y - 22, 44, 44]);
      list.forEach(function (b) {
        var a = seatPoint(s, b[1], b[2]), c = seatPoint(s, b[1] + b[3], b[2] + b[4]);
        boxes.push({ n: b[0], x0: Math.min(a.x, c.x), y0: Math.min(a.y, c.y), x1: Math.max(a.x, c.x), y1: Math.max(a.y, c.y) });
      });
    });
    boxes.forEach(function (b, i) {
      if (b.x0 < -0.5 || b.y0 < -0.5 || b.x1 > LO.W + 0.5 || b.y1 > LO.H + 0.5) out.push(b.n + ' off screen');
      if (b.x1 - b.x0 < 1 || b.y1 - b.y0 < 1) out.push(b.n + ' has no room');
      // the pool (or, on big screens, the whole mat) must stay clear
      if (LO.full) { if (b.x0 < LO.bx + LO.B - 0.5 && b.x1 > LO.bx + 0.5 && b.y0 < LO.by + LO.B - 0.5 && b.y1 > LO.by + 0.5) out.push(b.n + ' over the mat'); }
      else if (b.n === 'menu') { if (Math.hypot((b.x0 + b.x1) / 2 - LO.bcx, (b.y0 + b.y1) / 2 - LO.bcy) - 22 < RING_OUT * LO.k - 0.5) out.push('menu over the pool'); }
      else { var qx = clamp(LO.bcx, b.x0, b.x1), qy = clamp(LO.bcy, b.y0, b.y1); if (Math.hypot(qx - LO.bcx, qy - LO.bcy) < RING_OUT * LO.k - 0.5) out.push(b.n + ' over the pool'); }
      for (var j = i + 1; j < boxes.length; j++) {
        var c = boxes[j]; if (b.n.slice(-1) !== c.n.slice(-1) && b.n !== 'menu' && c.n !== 'menu') continue;
        var pair = b.n.slice(0, 4) + c.n.slice(0, 4);
        if (pair === 'actsover' || pair === 'rackover' || pair === 'overrack' || pair === 'overacts') continue;   // the end-of-game strip replaces these
        if ((b.n.indexOf('say') === 0 && c.n.indexOf('acts') === 0) || (b.n.indexOf('acts') === 0 && c.n.indexOf('say') === 0)) { if (b.x0 < c.x1 - 0.5 && b.x1 > c.x0 + 0.5 && b.y0 < c.y1 - 0.5 && b.y1 > c.y0 + 0.5) out.push(b.n + ' overlaps ' + c.n); continue; }
        if (b.x0 < c.x1 - 0.5 && b.x1 > c.x0 + 0.5 && b.y0 < c.y1 - 0.5 && b.y1 > c.y0 + 0.5) out.push(b.n + ' overlaps ' + c.n);
      }
    });
    return { problems: out, flower: +LO.flower.toFixed(1), pawn: +LO.pawn.toFixed(1), board: +LO.B.toFixed(0), tray: +LO.T.toFixed(0), full: LO.full,
             cell: [+LO.seats[0].items.grid.c.toFixed(1), +LO.seats[1].items.grid.c.toFixed(1)], say: [+LO.seats[0].items.say.fs.toFixed(1), +LO.seats[0].items.say.h.toFixed(0)] };
  }

  // handle for automated play-testing
  window.__lacuna = {
    audit: audit, runCount: function () { runCount(); }, resetView: resetView, refresh: refreshSeats, get count() { return cnt; }, set count(v) { cnt = v; }, get clock() { return CK; }, rate: setRate, get hurry() { return hurry; }, get holds() { return Object.keys(holds); }, get wake() { return { want: wake.want, held: !!wake.lock, asking: wake.asking, lingering: !!wake.timer }; }, wakeAfter: function (ms) { WAKE_AFTER = ms; }, loupeSpot: loupeSpot, duelOptics: duelOptics, lines: turnLines, liftVec: liftVec, snapR: snapR, holdR: holdR,
    rackScreen: rackScreen, pawnAt: function () { return handPawn(now()); },
    get game() { return G; }, get ui() { return ui; }, get layout() { return LO; }, get fx() { return fx; }, get view() { return V; },
    logic: L, ai: AI, prefs: prefs, think: ponder, start: startGame, toTitle: toTitle, commit: commitMove,
    daily: { today: today, seed: dailySeed, starts: dailyStart, label: dailyLabel, record: dailyRecord, start: startDaily, color: dailyColor, text: shareText, linkFor: linkFor, open: openShare, tryOf: dailyTryOf, pretend: function (d) { fakeToday = d || null; }, skill: DAILY_SKILL },
    // achievements: what is kept, a clean slate, a pretend time (ms since 1970, or nothing for the real one), and the rules' own entry point
    awards: { get store() { return awards; }, list: AW.LIST, sections: AW.SECTIONS, reset: function () { awards = AW.fresh(); saveAwards(); heldPops = []; popQueue = []; refreshAwardsEntry(); },
              pretend: function (t) { fakeNow = t == null ? null : t; }, send: award, show: function (ids, who, atEnd) { announce(ids, who || 0, !!atEnd); },
              get held() { return heldPops.slice(); }, get turn() { return turn; }, get queue() { return popQueue.length; } }, screenOf: function (i) { var f = G.state.flowers[i]; return { x: matX(f.x), y: matY(f.y) }; },
    matPoint: function (x, y) { return { x: matX(x), y: matY(y) }; },
    offerScreen: function (c) { var q = offerSpot(c); return { x: matX(q.x), y: matY(q.y), size: q.size * LO.k }; }, pour: pour
  };
})();
