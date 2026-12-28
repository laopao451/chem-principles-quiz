/* 化工原理刷题导图 · 交互逻辑（纯原生 JS，无依赖，可直接双击 index.html 打开） */
(function () {
  'use strict';

  var DATA = window.CHEM_DATA;
  var QS = DATA.questions;
  var CHAPTERS = DATA.chapters;
  var LS_KEY = 'chem_principle_quiz_v1';
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var FONT = '"PingFang SC","Microsoft YaHei","Noto Sans SC","Segoe UI",system-ui,sans-serif';

  var TYPE_LABEL = { choice: '选择题', fill: '填空题', tf: '判断题', short: '简答题', calc: '计算题' };
  var TYPE_SHORT = { choice: '选择', fill: '填空', tf: '判断', short: '简答', calc: '计算' };
  var TYPE_ORDER = ['choice', 'fill', 'tf', 'short', 'calc'];

  /* ---------- 索引 ---------- */
  var CH_BY_ID = {}, KP_BY_ID = {}, KP_LIST = [], Q_BY_ID = {};
  CHAPTERS.forEach(function (ch) {
    CH_BY_ID[ch.id] = ch;
    ch.kps.forEach(function (kp) {
      var k = { id: kp.id, name: kp.name, chapter: ch.id, chapterName: ch.name, chapterShort: ch.short, color: ch.color };
      KP_BY_ID[kp.id] = k;
      KP_LIST.push(k);
    });
  });
  QS.forEach(function (q) { Q_BY_ID[q.id] = q; });

  function $(sel) { return document.querySelector(sel); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  /* ---------- 进度存储 ---------- */
  var progress = loadProgress();
  function loadProgress() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      var obj = raw ? JSON.parse(raw) : {};
      return obj && typeof obj === 'object' ? obj : {};
    } catch (e) { return {}; }
  }
  function saveProgress() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(progress)); } catch (e) { /* 忽略隐私模式等异常 */ }
  }
  function record(q, correct) {
    var p = progress[q.id] || (progress[q.id] = { c: 0, w: 0, last: 0 });
    if (correct) { p.c++; p.last = 1; } else { p.w++; p.last = -1; }
    saveProgress();
    updateAllProgressUI();
  }

  function computeKpStats() {
    var stats = {};
    KP_LIST.forEach(function (kp) { stats[kp.id] = { total: 0, done: 0, mastered: 0, wrong: 0, attempts: 0, correct: 0 }; });
    QS.forEach(function (q) {
      var s = stats[q.kp];
      if (!s) return;
      s.total++;
      var p = progress[q.id];
      if (!p) return;
      var a = (p.c || 0) + (p.w || 0);
      if (!a) return;
      s.attempts += a;
      s.correct += (p.c || 0);
      if (p.last === 1) s.mastered++;
      if (p.last === -1) s.wrong++;
      s.done = s.mastered + s.wrong;
    });
    return stats;
  }
  function computeTotals() {
    var t = { done: 0, mastered: 0, wrong: 0, attempts: 0, correct: 0, acc: 0 };
    QS.forEach(function (q) {
      var p = progress[q.id];
      if (!p) return;
      var a = (p.c || 0) + (p.w || 0);
      if (!a) return;
      t.done++;
      t.attempts += a;
      t.correct += (p.c || 0);
      if (p.last === 1) t.mastered++;
      if (p.last === -1) t.wrong++;
    });
    t.acc = t.attempts ? Math.round(t.correct / t.attempts * 100) : 0;
    return t;
  }

  /* ---------- 状态 ---------- */
  var state = {
    view: 'map',
    group: null,      // {title, subtitle, pool, key}
    typeFilter: 'all',
    shuffled: false,
    list: [],
    index: 0,
    finished: false,
    answers: {},      // qid -> {selected} | {text, revealed, graded, correct}
    multiSel: [],
    activeNode: null
  };
  function currentQ() {
    if (state.finished || !state.list.length) return null;
    return state.list[state.index] || null;
  }
  function ensureAnswer(q) {
    if (!state.answers[q.id]) state.answers[q.id] = {};
    return state.answers[q.id];
  }
  function answerRecorded(a) {
    if (!a) return false;
    if (a.selected !== undefined) return true;
    return a.graded !== undefined;
  }

  /* =====================================================
     思维导图（SVG）
     ===================================================== */
  var svg = document.getElementById('mindmap');
  var vp = null;
  var nodeRefs = {};
  var view = { scale: 1, tx: 0, ty: 0, fit: 1 };

  /* 经典左右分栏布局：右侧 3 章、左侧 3 章，每章的知识点在其外侧竖向排开 */
  var CH_X = 285, KP_X = 560, KP_DY = 42;
  var CH_Y = [-320, 0, 320];

  function svgEl(name, attrs, parent) {
    var el = document.createElementNS(SVG_NS, name);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) el.setAttribute(k, attrs[k]);
      }
    }
    if (parent) parent.appendChild(el);
    return el;
  }
  function measureText(text, font) {
    if (!measureText.ctx) measureText.ctx = document.createElement('canvas').getContext('2d');
    measureText.ctx.font = font;
    return measureText.ctx.measureText(text).width;
  }
  function buildMindMap() {
    svg.innerHTML = '';
    nodeRefs = {};
    var defs = svgEl('defs', null, svg);
    var grad = svgEl('linearGradient', { id: 'rootGrad', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
    svgEl('stop', { offset: '0%', 'stop-color': '#1f6f5c' }, grad);
    svgEl('stop', { offset: '100%', 'stop-color': '#17414d' }, grad);

    vp = svgEl('g', { id: 'vp' }, svg);
    var linkG = svgEl('g', { class: 'links' }, vp);
    var nodeG = svgEl('g', { class: 'nodes' }, vp);

    var rootW = 208, rootH = 76;

    /* 预计算各节点尺寸与位置 */
    var chapterLayout = {};
    var kpLayout = {};
    CHAPTERS.forEach(function (ch, idx) {
      var side = idx < 3 ? 1 : -1;
      var row = idx % 3;
      var nameW = measureText(ch.name, '800 16px ' + FONT);
      var cw = 18 + nameW + 10 + 50 + 14;
      var chH = 54;
      var cx = side * CH_X, cy = CH_Y[row];
      chapterLayout[ch.id] = { ch: ch, side: side, x: cx, y: cy, w: cw, h: chH };

      var n = ch.kps.length;
      ch.kps.forEach(function (kp, i) {
        var kW = measureText(kp.name, '600 13px ' + FONT);
        var w = 16 + Math.max(72, kW) + 8 + 46 + 8;
        kpLayout[kp.id] = {
          kp: kp, ch: ch, side: side,
          x: side * KP_X, y: cy + (i - (n - 1) / 2) * KP_DY, w: w, h: 36
        };
      });
    });

    /* 根 → 章节 连线 */
    CHAPTERS.forEach(function (ch) {
      var cl = chapterLayout[ch.id];
      var x1 = cl.side * rootW / 2, y1 = cl.y * 0.08;
      var x2 = cl.x - cl.side * cl.w / 2, y2 = cl.y;
      var dx = x2 - x1;
      svgEl('path', {
        d: 'M' + x1 + ',' + y1 + ' C' + (x1 + dx * 0.5) + ',' + y1 + ' ' + (x2 - dx * 0.5) + ',' + y2 + ' ' + x2 + ',' + y2,
        fill: 'none', stroke: '#9aa7a4', 'stroke-width': 3, 'stroke-opacity': 0.45, 'stroke-linecap': 'round'
      }, linkG);
    });

    /* 章节 → 知识点 连线 */
    CHAPTERS.forEach(function (ch) {
      var cl = chapterLayout[ch.id];
      ch.kps.forEach(function (kp) {
        var kl = kpLayout[kp.id];
        var x1 = cl.x + cl.side * cl.w / 2, y1 = cl.y;
        var x2 = kl.x - kl.side * kl.w / 2, y2 = kl.y;
        var dx = x2 - x1;
        svgEl('path', {
          d: 'M' + x1 + ',' + y1 + ' C' + (x1 + dx * 0.5) + ',' + y1 + ' ' + (x2 - dx * 0.5) + ',' + y2 + ' ' + x2 + ',' + y2,
          fill: 'none', stroke: ch.color, 'stroke-width': 1.8, 'stroke-opacity': 0.4, 'stroke-linecap': 'round'
        }, linkG);
      });
    });

    /* ---------- 根节点 ---------- */
    var rootG = svgEl('g', { class: 'node', 'data-id': '__all' }, nodeG);
    svgEl('rect', {
      class: 'node-card', x: -rootW / 2, y: -rootH / 2, width: rootW, height: rootH, rx: 22,
      fill: 'url(#rootGrad)', stroke: '#16403f', 'stroke-width': 1.5
    }, rootG);
    var rt1 = svgEl('text', { x: 0, y: -9, 'text-anchor': 'middle', 'font-size': 22, 'font-weight': 800, fill: '#ffffff', 'font-family': FONT }, rootG);
    rt1.textContent = '化工原理';
    var rt2 = svgEl('text', { x: 0, y: 17, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 500, fill: 'rgba(255,255,255,.82)', 'font-family': FONT }, rootG);
    rt2.textContent = CHAPTERS.length + ' 大章节 · ' + QS.length + ' 题';
    var rbRect = svgEl('rect', {
      x: rootW / 2 - 50, y: -rootH / 2 - 10, width: 56, height: 22, rx: 11,
      fill: '#fffdf8', stroke: '#d9d0bf', 'stroke-width': 1
    }, rootG);
    var rbText = svgEl('text', { x: rootW / 2 - 22, y: -rootH / 2 + 5, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#1f6f5c', 'font-family': FONT }, rootG);
    rbText.textContent = '0/' + QS.length;

    nodeRefs.__all = {
      id: '__all', g: rootG, badgeRect: rbRect, badgeText: rbText, total: QS.length, kind: 'root',
      defFill: '#fffdf8', defText: '#1f6f5c', doneFill: '#1f6f5c', doneText: '#ffffff', hasStroke: true
    };
    rootG.addEventListener('click', function () { startAllQuiz(true); });

    /* ---------- 章节节点 ---------- */
    CHAPTERS.forEach(function (ch) {
      var cl = chapterLayout[ch.id];
      var cx = cl.x, cy = cl.y, cw = cl.w, chH = cl.h;
      var total = QS.filter(function (q) { return q.chapter === ch.id; }).length;

      var g = svgEl('g', { class: 'node', 'data-id': ch.id }, nodeG);
      svgEl('rect', {
        class: 'node-card', x: cx - cw / 2, y: cy - chH / 2, width: cw, height: chH, rx: 16,
        fill: ch.color, stroke: ch.color, 'stroke-width': 1.6
      }, g);
      var t = svgEl('text', { x: cx - cw / 2 + 18, y: cy + 5.5, 'font-size': 16, 'font-weight': 800, fill: '#ffffff', 'font-family': FONT }, g);
      t.textContent = ch.name;

      var bw = 50, bh = 22;
      var bx = cx + cw / 2 - 14 - bw, by = cy - bh / 2;
      var br = svgEl('rect', { x: bx, y: by, width: bw, height: bh, rx: 11, fill: 'rgba(255,255,255,.22)' }, g);
      var bt = svgEl('text', { x: bx + bw / 2, y: cy + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#ffffff', 'font-family': FONT }, g);
      bt.textContent = '0/' + total;

      nodeRefs[ch.id] = {
        id: ch.id, g: g, badgeRect: br, badgeText: bt, total: total, kind: 'chapter',
        defFill: 'rgba(255,255,255,.22)', defText: '#ffffff', doneFill: '#ffffff', doneText: ch.color, hasStroke: false
      };
      g.addEventListener('click', function () { startChapterQuiz(ch.id); });
    });

    /* ---------- 知识点节点 ---------- */
    KP_LIST.forEach(function (kp) {
      var kl = kpLayout[kp.id];
      var ch = CH_BY_ID[kp.chapter];
      var kx = kl.x, ky = kl.y, kw = kl.w, kh = kl.h;
      var total = QS.filter(function (q) { return q.kp === kp.id; }).length;

      var g = svgEl('g', { class: 'node', 'data-id': kp.id }, nodeG);
      svgEl('rect', {
        class: 'node-card', x: kx - kw / 2, y: ky - kh / 2, width: kw, height: kh, rx: 12,
        fill: '#fffdf8', stroke: ch.color, 'stroke-width': 1.6, 'stroke-opacity': 0.85
      }, g);
      svgEl('rect', { x: kx - kw / 2 + 5, y: ky - kh / 2 + 7, width: 4, height: kh - 14, rx: 2, fill: ch.color }, g);
      var t = svgEl('text', { x: kx - kw / 2 + 16, y: ky + 4.5, 'font-size': 13, 'font-weight': 600, fill: '#253238', 'font-family': FONT }, g);
      t.textContent = kp.name;

      var bw = 46, bh = 20;
      var bx = kx + kw / 2 - 8 - bw, by = ky - bh / 2;
      var br = svgEl('rect', { x: bx, y: by, width: bw, height: bh, rx: 10, fill: '#f0ece2' }, g);
      var bt = svgEl('text', { x: bx + bw / 2, y: by + 14, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#6b7a80', 'font-family': FONT }, g);
      bt.textContent = '0/' + total;

      svgEl('circle', {
        class: 'wrong-dot', cx: kx - kw / 2 + 7, cy: ky - kh / 2 + 4, r: 6,
        fill: '#c94f4a', stroke: '#fffdf8', 'stroke-width': 2
      }, g);

      nodeRefs[kp.id] = {
        id: kp.id, g: g, badgeRect: br, badgeText: bt, total: total, kind: 'kp',
        defFill: '#f0ece2', defText: '#6b7a80', doneFill: ch.color, doneText: '#ffffff', hasStroke: false
      };
      g.addEventListener('click', function () { startKpQuiz(kp.id); });
    });
  }

  function applyView() {
    if (!vp) return;
    vp.setAttribute('transform', 'translate(' + view.tx.toFixed(2) + ',' + view.ty.toFixed(2) + ') scale(' + view.scale.toFixed(4) + ')');
  }
  function fitView() {
    if (!vp) return;
    var rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    svg.setAttribute('viewBox', '0 0 ' + rect.width + ' ' + rect.height);
    var b = vp.getBBox();
    if (!b.width || !b.height) return;
    var padX = 36, padY = 60;
    var s = Math.min((rect.width - padX * 2) / b.width, (rect.height - padY * 2) / b.height);
    view.fit = s;
    view.scale = s;
    view.tx = rect.width / 2 - (b.x + b.width / 2) * s;
    view.ty = rect.height / 2 - (b.y + b.height / 2) * s;
    applyView();
  }
  function zoomAt(cx, cy, factor) {
    var ns = Math.min(view.fit * 4, Math.max(view.fit * 0.4, view.scale * factor));
    var k = ns / view.scale;
    view.tx = cx - (cx - view.tx) * k;
    view.ty = cy - (cy - view.ty) * k;
    view.scale = ns;
    applyView();
  }
  function setActiveNode(id) {
    Object.keys(nodeRefs).forEach(function (k) {
      nodeRefs[k].g.classList.toggle('active', k === id);
    });
  }

  /* 节点进度角标 */
  function applyBadge(ref, done, total, mastered, wrong) {
    ref.badgeText.textContent = done + '/' + total;
    var fill = ref.defFill, tfill = ref.defText;
    if (done === total && total > 0) {
      if (ref.kind !== 'root' && mastered === total) { fill = '#2e8b57'; tfill = '#ffffff'; }
      else { fill = ref.doneFill; tfill = ref.doneText; }
    }
    ref.badgeRect.setAttribute('fill', fill);
    ref.badgeText.setAttribute('fill', tfill);
    if (ref.hasStroke) ref.badgeRect.setAttribute('stroke', (done === total && total > 0) ? fill : '#d9d0bf');
    ref.g.classList.toggle('has-wrong', wrong > 0);
  }

  function updateAllProgressUI() {
    var kpStats = computeKpStats();
    CHAPTERS.forEach(function (ch) {
      var total = 0, done = 0, mastered = 0, wrong = 0;
      ch.kps.forEach(function (kp) {
        var s = kpStats[kp.id];
        total += s.total; done += s.done; mastered += s.mastered; wrong += s.wrong;
      });
      var ref = nodeRefs[ch.id];
      if (ref) applyBadge(ref, done, total, mastered, wrong);
    });
    KP_LIST.forEach(function (kp) {
      var s = kpStats[kp.id];
      var ref = nodeRefs[kp.id];
      if (ref) applyBadge(ref, s.done, s.total, s.mastered, s.wrong);
    });
    var t = computeTotals();
    if (nodeRefs.__all) applyBadge(nodeRefs.__all, t.done, QS.length, t.mastered, t.wrong);

    var pill = $('#wrongCount');
    pill.textContent = t.wrong;
    pill.classList.toggle('zero', t.wrong === 0);

    if (state.view === 'wrong') renderWrong();
    if (state.view === 'stats') renderStats();
  }

  /* =====================================================
     刷题面板
     ===================================================== */
  function startAllQuiz(shuffleOrder) {
    var pool = QS.slice();
    if (shuffleOrder) pool = shuffle(pool);
    openQuiz(pool, { title: '全部题目', subtitle: '共 ' + QS.length + ' 题' + (shuffleOrder ? ' · 随机顺序' : ''), key: '__all', shuffle: false });
  }
  function startChapterQuiz(chId) {
    var ch = CH_BY_ID[chId];
    if (!ch) return;
    var pool = QS.filter(function (q) { return q.chapter === chId; });
    openQuiz(pool, { title: ch.name, subtitle: '本章共 ' + pool.length + ' 题', key: chId, shuffle: false });
  }
  function startKpQuiz(kpId, startQid) {
    var kp = KP_BY_ID[kpId];
    if (!kp) return;
    var pool = QS.filter(function (q) { return q.kp === kpId; });
    openQuiz(pool, { title: kp.name, subtitle: kp.chapterName + ' · 共 ' + pool.length + ' 题', key: kpId, startQid: startQid, shuffle: false });
  }
  function wrongQuestions() {
    return QS.filter(function (q) { return progress[q.id] && progress[q.id].last === -1; });
  }
  function startWrongQuiz(startQid) {
    var pool = wrongQuestions();
    if (!pool.length) { toast('当前没有错题'); return; }
    if (state.view !== 'map') setView('map');
    openQuiz(pool, { title: '错题本', subtitle: '共 ' + pool.length + ' 题', key: null, startQid: startQid, shuffle: false });
  }

  function openQuiz(pool, meta) {
    if (!pool || !pool.length) { toast('这里暂时没有题目'); return; }
    meta = meta || {};
    state.group = { title: meta.title || '刷题', subtitle: meta.subtitle || '', pool: pool.slice(), key: meta.key || null };
    state.typeFilter = 'all';
    state.shuffled = !!meta.shuffle;
    state.answers = {};
    state.finished = false;
    state.multiSel = [];
    state.activeNode = meta.key || null;

    setActiveNode(meta.key || null);
    $('#quizTitle').textContent = state.group.title;
    $('#quizSubtitle').textContent = state.group.subtitle;
    $('#quizPane').classList.remove('closed');
    syncShuffleBtn();
    buildChips();
    rebuildList(meta.startQid);
    requestAnimationFrame(fitView);
  }
  function closeQuiz() {
    $('#quizPane').classList.add('closed');
    state.activeNode = null;
    setActiveNode(null);
    requestAnimationFrame(fitView);
  }
  function restartGroup() {
    state.answers = {};
    state.multiSel = [];
    rebuildList();
  }
  function retrySessionWrong() {
    var wrongs = state.list.filter(function (q) {
      var a = state.answers[q.id];
      return answerRecorded(a) && !a.correct;
    });
    if (!wrongs.length) { toast('本组没有错题，太棒了'); return; }
    openQuiz(wrongs, {
      title: (state.group ? state.group.title : '') + ' · 错题',
      subtitle: '只练本组答错的 ' + wrongs.length + ' 道题',
      key: state.group ? state.group.key : null,
      shuffle: false
    });
  }

  function syncShuffleBtn() {
    var b = $('#btnShuffle');
    b.classList.toggle('on', state.shuffled);
    b.textContent = state.shuffled ? '🔀 随机' : '🔀 顺序';
  }
  function buildChips() {
    var pool = state.group.pool;
    var counts = {};
    pool.forEach(function (q) { counts[q.type] = (counts[q.type] || 0) + 1; });
    var html = '<button class="chip active" data-type="all">全部 · ' + pool.length + '</button>';
    TYPE_ORDER.forEach(function (t) {
      if (counts[t]) html += '<button class="chip" data-type="' + t + '">' + TYPE_SHORT[t] + ' · ' + counts[t] + '</button>';
    });
    $('#typeChips').innerHTML = html;
  }
  function setChipActive() {
    document.querySelectorAll('#typeChips .chip').forEach(function (c) {
      c.classList.toggle('active', c.dataset.type === state.typeFilter);
    });
  }
  function rebuildList(startQid) {
    var arr = state.group.pool.filter(function (q) {
      return state.typeFilter === 'all' || q.type === state.typeFilter;
    });
    if (state.shuffled) arr = shuffle(arr.slice());
    state.list = arr;
    state.finished = false;
    state.multiSel = [];
    if (startQid) {
      var i = -1;
      for (var k = 0; k < arr.length; k++) { if (arr[k].id === startQid) { i = k; break; } }
      state.index = i >= 0 ? i : 0;
    } else {
      state.index = 0;
    }
    renderQuestion();
  }

  function updateFooter() {
    var total = state.list ? state.list.length : 0;
    var foot = $('#quizFoot');
    foot.style.display = (total && !state.finished) ? 'flex' : 'none';
    $('#quizPos').textContent = total ? ((state.finished ? total : state.index + 1) + ' / ' + total) : '0 / 0';
    $('#btnPrev').disabled = !total || state.finished || state.index <= 0;
    var nextBtn = $('#btnNext');
    var last = total > 0 && state.index >= total - 1;
    nextBtn.disabled = !total || state.finished;
    nextBtn.textContent = last ? '查看结果 →' : '下一题 →';
  }

  function renderQuestion(opts) {
    opts = opts || {};
    var body = $('#quizBody');
    var prevScroll = body.scrollTop;
    var total = state.list.length;
    var idx = state.index;
    updateFooter();
    var pct = state.finished ? 100 : (total ? (idx + 1) / total * 100 : 0);
    $('#progressFill').style.width = pct + '%';

    if (!total) {
      body.innerHTML = '<div class="empty"><div class="emoji">📭</div><p>这一组没有题目</p></div>';
      return;
    }
    if (state.finished) {
      body.innerHTML = renderSummary();
      body.scrollTop = 0;
      return;
    }
    var q = state.list[idx];
    body.innerHTML = renderCard(q, idx, total);
    body.scrollTop = opts.keepScroll ? prevScroll : 0;
    if (opts.scrollToReveal) {
      var rv = body.querySelector('[data-reveal]');
      if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function renderCard(q, idx, total) {
    var ch = CH_BY_ID[q.chapter], kp = KP_BY_ID[q.kp];
    var a = state.answers[q.id];
    var html = '<div class="qcard" data-id="' + q.id + '">';
    html += '<div class="qmeta">';
    html += '<span class="tag type-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>';
    html += '<span class="tag src">' + esc(q.source) + '</span>';
    html += '<span class="tag src">' + esc(ch ? ch.short : '') + ' · ' + esc(kp ? kp.name : '') + '</span>';
    html += '<span class="qindex">' + (idx + 1) + ' / ' + total + '</span>';
    html += '</div>';
    html += '<div class="qtext">' + esc(q.q) + '</div>';
    if (q.type === 'choice' || q.type === 'tf') html += renderOptions(q, a);
    else html += renderOpen(q, a);
    html += '</div>';
    return html;
  }

  function feedbackHTML(correct) {
    return '<div class="feedback-banner ' + (correct ? 'ok' : 'no') + '" style="margin-top:12px">' +
      (correct ? '✓ 回答正确' : '✗ 回答错误，已加入错题本') + '</div>';
  }
  function nextRowHTML() {
    var last = state.index >= state.list.length - 1;
    return '<div class="next-row"><button class="btn ' + (last ? 'primary' : 'ghost') + '" data-act="next">' +
      (last ? '查看结果 →' : '下一题 →') + '</button></div>';
  }
  function answerContentHTML(q) {
    if (q.type === 'fill') {
      var nums = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];
      var h = '<div class="ans-chips">';
      (q.answers || []).forEach(function (ans, i) {
        h += '<span class="ans-chip">' + (q.answers.length > 1 ? '<span class="num">' + (nums[i] || (i + 1)) + '</span>' : '') + esc(ans) + '</span>';
      });
      h += '</div>';
      if (q.explain) h += '<div class="explain-body"><div class="para">' + esc(q.explain) + '</div></div>';
      return h;
    }
    var out = '';
    if (q.explain) {
      if (Array.isArray(q.explain)) {
        out += '<div class="explain-body">' + q.explain.map(function (s) { return '<div class="step">' + esc(s) + '</div>'; }).join('') + '</div>';
      } else {
        out += '<div class="explain-body">' + String(q.explain).split('\n').map(function (s) { return '<div class="para">' + esc(s) + '</div>'; }).join('') + '</div>';
      }
    }
    return out;
  }
  function revealBlock(q, cls) {
    var title = q.type === 'calc' ? '参考解答' : '参考答案';
    return '<div class="' + cls + '" data-reveal><div class="reveal-title">📘 ' + title + '</div>' + answerContentHTML(q) + '</div>';
  }

  function renderOptions(q, a) {
    var answered = !!(a && a.selected);
    var multi = !!q.multi;
    var keys = q.type === 'tf' ? ['✓', '✗'] : ['A', 'B', 'C', 'D', 'E', 'F'];
    var ansArr = answered ? (Array.isArray(q.answer) ? q.answer : [q.answer]) : [];
    var html = '<div class="opts">';
    q.options.forEach(function (opt, i) {
      var cls = 'opt';
      var mark = '';
      if (answered) {
        cls += ' locked';
        var isSel = a.selected.indexOf(i) >= 0;
        var isAns = ansArr.indexOf(i) >= 0;
        if (isAns) { cls += ' correct'; mark = '<span class="mark">✓</span>'; }
        if (isSel && !isAns) { cls += ' wrong'; mark = '<span class="mark">✗</span>'; }
      } else if (multi && state.multiSel.indexOf(i) >= 0) {
        cls += ' sel';
      }
      html += '<button class="' + cls + '" data-act="opt" data-i="' + i + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="opt-key">' + (keys[i] || (i + 1)) + '</span>' +
        '<span class="opt-text">' + esc(opt) + mark + '</span></button>';
    });
    html += '</div>';
    if (!answered && multi) {
      html += '<div class="actions" style="margin-top:12px">' +
        '<button class="btn primary" data-act="submit-multi"' + (state.multiSel.length ? '' : ' disabled') + '>提交答案</button>' +
        '<span class="hint">多选题：选好后点提交</span></div>';
    }
    if (answered) {
      html += feedbackHTML(a.correct);
      if (q.explain) html += revealBlock(q, 'reveal ' + (a.correct ? 'good' : 'wrong'));
      html += nextRowHTML();
    }
    return html;
  }

  function renderOpen(q, a) {
    var revealed = !!(a && a.revealed);
    var graded = !!(a && a.graded !== undefined);
    var text = (a && a.text) || '';
    var html = '';
    if (!revealed) {
      var rows = q.type === 'fill' ? 2 : (q.type === 'calc' ? 6 : 4);
      var ph = q.type === 'fill' ? '输入你的答案（多空可用分号隔开）' : (q.type === 'calc' ? '写出你的计算过程与结果' : '写出你的要点');
      var btn = q.type === 'fill' ? '查看答案' : (q.type === 'calc' ? '查看解答' : '查看参考答案');
      html += '<div class="fill-box">';
      html += '<textarea id="fillInput" class="fill-input" rows="' + rows + '" placeholder="' + ph + '">' + esc(text) + '</textarea>';
      html += '<div class="actions"><button class="btn primary" data-act="reveal">' + btn + '</button><span class="hint">先自己作答，再对照答案自评</span></div>';
      html += '</div>';
      return html;
    }
    if (text.trim()) {
      var tRows = Math.min(6, Math.max(2, text.split('\n').length + 1));
      html += '<div class="fill-box" style="margin-bottom:12px"><textarea class="fill-input" rows="' + tRows + '" readonly>' + esc(text) + '</textarea></div>';
    }
    if (graded) html += feedbackHTML(a.correct);
    html += revealBlock(q, graded ? ('reveal ' + (a.correct ? 'good' : 'wrong')) : 'reveal');
    if (!graded) {
      html += '<div class="grade-row"><span class="grade-tip">对照答案，你答对了吗？</span>' +
        '<button class="btn good small" data-act="grade" data-ok="1">✓ 我答对了</button>' +
        '<button class="btn bad small" data-act="grade" data-ok="0">✗ 我答错了</button></div>';
    } else {
      html += nextRowHTML();
    }
    return html;
  }

  function renderSummary() {
    var list = state.list;
    var answered = 0, correct = 0;
    list.forEach(function (q) {
      var a = state.answers[q.id];
      if (answerRecorded(a)) { answered++; if (a.correct) correct++; }
    });
    var wrong = answered - correct;
    var pct = answered ? Math.round(correct / answered * 100) : 0;
    var emoji = answered === 0 ? '🤔' : (pct >= 90 ? '🏆' : (pct >= 60 ? '💪' : '📚'));
    var title = answered === 0 ? '还没有作答哦' : (pct >= 80 ? '太棒了，继续加油！' : '本组练习完成');
    var html = '<div class="summary">';
    html += '<div class="summary-emoji">' + emoji + '</div>';
    html += '<h3>' + title + '</h3>';
    html += '<div class="big">' + (answered ? pct + '%' : '—') + '</div>';
    html += '<p>共 ' + list.length + ' 题 · 已作答 ' + answered + ' 题 · 答对 ' + correct + ' 题' +
      (wrong ? ' · 错 ' + wrong + ' 题' : '') + '<br>答错的题已自动收入错题本，重做答对后自动移出。</p>';
    html += '<div class="summary-actions">';
    html += '<button class="btn ghost" data-act="restart">重做本组</button>';
    if (wrong) html += '<button class="btn primary" data-act="retry-wrong">只练本组错题</button>';
    html += '<button class="btn ghost" data-act="back-map">返回导图</button>';
    html += '</div></div>';
    return html;
  }

  /* ---------- 作答 ---------- */
  function answerChoice(q, selected) {
    var ans = Array.isArray(q.answer) ? q.answer.slice().sort(function (x, y) { return x - y; }) : [q.answer];
    var sel = selected.slice().sort(function (x, y) { return x - y; });
    var ok = ans.length === sel.length && ans.every(function (v, i) { return v === sel[i]; });
    state.answers[q.id] = { selected: selected.slice(), correct: ok };
    record(q, ok);
    renderQuestion({ keepScroll: true });
  }
  function selectOption(q, i) {
    if (state.answers[q.id]) return;
    if (q.multi) {
      var k = state.multiSel.indexOf(i);
      if (k >= 0) state.multiSel.splice(k, 1); else state.multiSel.push(i);
      renderQuestion({ keepScroll: true });
    } else {
      answerChoice(q, [i]);
    }
  }
  function submitMulti(q) {
    if (state.answers[q.id]) return;
    if (!state.multiSel.length) { toast('请先选择至少一个选项'); return; }
    answerChoice(q, state.multiSel.slice());
  }
  function revealAnswer(q) {
    var ta = document.getElementById('fillInput');
    var a = ensureAnswer(q);
    if (ta) a.text = ta.value;
    a.revealed = true;
    renderQuestion({ keepScroll: true, scrollToReveal: true });
  }
  function gradeSelf(q, ok) {
    var a = ensureAnswer(q);
    a.revealed = true;
    a.graded = !!ok;
    a.correct = !!ok;
    record(q, !!ok);
    renderQuestion({ keepScroll: true });
  }
  function nextQuestion() {
    if (!state.list.length) return;
    if (state.index >= state.list.length - 1) {
      state.finished = true;
      state.multiSel = [];
      renderQuestion();
      return;
    }
    state.index++;
    state.multiSel = [];
    renderQuestion();
  }
  function prevQuestion() {
    if (state.index <= 0 || state.finished) return;
    state.index--;
    state.multiSel = [];
    renderQuestion();
  }

  /* =====================================================
     错题本 / 学习数据
     ===================================================== */
  function answerText(q) {
    if (q.type === 'choice' || q.type === 'tf') {
      var keys = q.type === 'tf' ? ['正确', '错误'] : ['A', 'B', 'C', 'D', 'E', 'F'];
      if (Array.isArray(q.answer)) {
        return q.answer.map(function (i) { return keys[i] + '. ' + q.options[i]; }).join('；');
      }
      if (q.type === 'tf') return q.options[q.answer];
      return keys[q.answer] + '. ' + q.options[q.answer];
    }
    if (q.type === 'fill') return (q.answers || []).join('；');
    var s = Array.isArray(q.explain) ? q.explain.join(' ') : String(q.explain || '见解析');
    return s.length > 220 ? s.slice(0, 220) + '…' : s;
  }

  function renderWrong() {
    var list = wrongQuestions();
    $('#wrongSubtitle').textContent = list.length
      ? '最近一次答错共 ' + list.length + ' 道题；重做并答对后会自动移出。'
      : '还没有错题。答错的题会自动收进来；在这里重做答对后会自动移出。';
    $('#btnPracticeWrong').disabled = !list.length;
    var box = $('#wrongList');
    if (!list.length) {
      box.innerHTML = '<div class="empty" style="grid-column:1 / -1"><div class="emoji">🎯</div><p>错题本是空的。<br>去思维导图里挑个知识点开始刷题吧。</p></div>';
      return;
    }
    box.innerHTML = list.map(function (q) {
      var ch = CH_BY_ID[q.chapter], kp = KP_BY_ID[q.kp];
      return '<div class="wrong-card">' +
        '<div class="wrong-card-top"><span class="tag type-' + q.type + '">' + TYPE_LABEL[q.type] + '</span>' +
        '<span class="tag src">' + esc(q.source) + '</span></div>' +
        '<div class="wrong-q">' + esc(q.q) + '</div>' +
        '<div class="wrong-ans"><b>答案：</b>' + esc(answerText(q)) + '</div>' +
        '<div class="wrong-foot"><span class="wrong-path">' + esc(ch ? ch.name : '') + ' › ' + esc(kp ? kp.name : '') + '</span>' +
        '<button class="link-btn" data-qid="' + q.id + '">重做这道题 →</button></div>' +
        '</div>';
    }).join('');
  }

  function renderStats() {
    var t = computeTotals();
    $('#statCards').innerHTML =
      '<div class="stat-card accent"><div class="label">已练题目</div><div class="value">' + t.done + '<small>/ ' + QS.length + '</small></div></div>' +
      '<div class="stat-card"><div class="label">累计作答</div><div class="value">' + t.attempts + '<small>次</small></div></div>' +
      '<div class="stat-card"><div class="label">正确率</div><div class="value">' + t.acc + '<small>%</small></div></div>' +
      '<div class="stat-card"><div class="label">已掌握（最近答对）</div><div class="value">' + t.mastered + '</div></div>' +
      '<div class="stat-card"><div class="label">当前错题</div><div class="value">' + t.wrong + '</div></div>';

    var kpStats = computeKpStats();
    $('#chapterStats').innerHTML = CHAPTERS.map(function (ch) {
      var total = 0, done = 0, mastered = 0, attempts = 0, correct = 0;
      ch.kps.forEach(function (kp) {
        var s = kpStats[kp.id];
        total += s.total; done += s.done; mastered += s.mastered; attempts += s.attempts; correct += s.correct;
      });
      var pct = total ? Math.round(done / total * 100) : 0;
      var acc = attempts ? Math.round(correct / attempts * 100) : null;
      return '<div class="chapter-stat">' +
        '<div class="name"><i style="background:' + ch.color + '"></i>' + esc(ch.name) + '</div>' +
        '<div class="bar"><i style="width:' + pct + '%;background:' + ch.color + '"></i></div>' +
        '<div class="nums">已练 ' + done + '/' + total + '（' + pct + '%）· ' +
        (acc === null ? '暂无作答' : '正确率 ' + acc + '%') + ' · 掌握 ' + mastered + '</div>' +
        '</div>';
    }).join('');

    var weak = [];
    KP_LIST.forEach(function (kp) {
      var s = kpStats[kp.id];
      if (s.attempts >= 3) weak.push({ kp: kp, s: s, acc: s.correct / s.attempts });
    });
    weak = weak.filter(function (x) { return x.acc < 0.7; }).sort(function (a, b) { return a.acc - b.acc; });
    if (!weak.length) {
      $('#weakList').innerHTML = '<div class="muted-note">暂无薄弱知识点（累计作答 ≥ 3 次且正确率 < 70% 的知识点会出现在这里）。继续刷题吧～</div>';
    } else {
      $('#weakList').innerHTML = weak.map(function (x) {
        return '<div class="weak-item" data-kp="' + x.kp.id + '">' +
          '<div><div class="kp-name">' + esc(x.kp.name) + '</div><div class="kp-path">' + esc(x.kp.chapterName) + '</div></div>' +
          '<span class="cnt">作答 ' + x.s.attempts + ' 次</span>' +
          '<span class="acc">' + Math.round(x.acc * 100) + '%</span></div>';
      }).join('');
    }
  }

  /* =====================================================
     搜索
     ===================================================== */
  function highlight(text, qstr) {
    var safe = esc(text);
    var escQ = esc(qstr).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try { return safe.replace(new RegExp(escQ, 'ig'), function (m) { return '<mark>' + m + '</mark>'; }); }
    catch (e) { return safe; }
  }
  function renderSearch() {
    var input = $('#searchInput');
    var dd = $('#searchDropdown');
    var qstr = input.value.trim();
    if (!qstr) { dd.classList.remove('open'); dd.innerHTML = ''; return; }
    var lower = qstr.toLowerCase();
    var res = [];
    for (var i = 0; i < QS.length && res.length < 30; i++) {
      var q = QS[i];
      var kp = KP_BY_ID[q.kp], ch = CH_BY_ID[q.chapter];
      var hay = [q.q, q.options ? q.options.join(' ') : '', kp ? kp.name : '', ch ? ch.name : '', q.source || ''].join(' ').toLowerCase();
      if (hay.indexOf(lower) >= 0) res.push(q);
    }
    if (!res.length) {
      dd.innerHTML = '<div class="sr-empty">没有找到相关题目，换个关键词试试</div>';
      dd.classList.add('open');
      return;
    }
    dd.innerHTML = res.map(function (q) {
      var kp = KP_BY_ID[q.kp], ch = CH_BY_ID[q.chapter];
      var text = q.q.length > 80 ? q.q.slice(0, 80) + '…' : q.q;
      return '<button class="sr-item" data-qid="' + q.id + '">' +
        '<span class="sr-text">' + highlight(text, qstr) + '</span>' +
        '<span class="sr-path">' + esc(ch ? ch.short : '') + ' › ' + esc(kp ? kp.name : '') + '</span></button>';
    }).join('');
    dd.classList.add('open');
  }
  function openSearchResult(q) {
    if (!q) return;
    $('#searchInput').value = '';
    $('#searchDropdown').classList.remove('open');
    $('#searchDropdown').innerHTML = '';
    $('#searchInput').blur();
    if (state.view !== 'map') setView('map');
    startKpQuiz(q.kp, q.id);
  }

  /* =====================================================
     视图切换
     ===================================================== */
  function setView(name) {
    state.view = name;
    document.querySelectorAll('.tab').forEach(function (b) {
      b.classList.toggle('active', b.dataset.view === name);
    });
    document.querySelectorAll('.view').forEach(function (v) {
      v.classList.toggle('active', v.id === 'view-' + name);
    });
    if (name === 'wrong') renderWrong();
    if (name === 'stats') renderStats();
    if (name === 'map') requestAnimationFrame(fitView);
  }

  /* =====================================================
     事件绑定
     ===================================================== */
  function wireEvents() {
    /* 顶部标签 */
    $('#tabs').addEventListener('click', function (e) {
      var t = e.target.closest('.tab');
      if (t) setView(t.dataset.view);
    });

    /* 搜索 */
    var searchInput = $('#searchInput');
    searchInput.addEventListener('input', renderSearch);
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var first = $('#searchDropdown .sr-item');
        if (first) { e.preventDefault(); first.click(); }
      } else if (e.key === 'Escape') {
        searchInput.value = '';
        searchInput.blur();
        $('#searchDropdown').classList.remove('open');
      }
    });
    $('#searchDropdown').addEventListener('click', function (e) {
      var item = e.target.closest('.sr-item');
      if (!item) return;
      openSearchResult(Q_BY_ID[item.dataset.qid]);
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#searchBox')) $('#searchDropdown').classList.remove('open');
    });

    /* 刷题面板头部 / 底部 */
    $('#btnQuizBack').addEventListener('click', closeQuiz);
    $('#btnQuizClose').addEventListener('click', closeQuiz);
    $('#btnPrev').addEventListener('click', prevQuestion);
    $('#btnNext').addEventListener('click', nextQuestion);
    $('#btnShuffle').addEventListener('click', function () {
      if (!state.group) return;
      state.shuffled = !state.shuffled;
      syncShuffleBtn();
      rebuildList();
    });
    $('#typeChips').addEventListener('click', function (e) {
      var c = e.target.closest('.chip');
      if (!c) return;
      state.typeFilter = c.dataset.type;
      setChipActive();
      rebuildList();
    });

    /* 题目卡片交互（事件委托） */
    $('#quizBody').addEventListener('click', function (e) {
      var t = e.target.closest('[data-act]');
      if (!t || t.disabled) return;
      var act = t.dataset.act;
      if (act === 'restart') { restartGroup(); return; }
      if (act === 'retry-wrong') { retrySessionWrong(); return; }
      if (act === 'back-map') { closeQuiz(); return; }
      var q = currentQ();
      if (!q) return;
      if (act === 'opt') selectOption(q, Number(t.dataset.i));
      else if (act === 'submit-multi') submitMulti(q);
      else if (act === 'reveal') revealAnswer(q);
      else if (act === 'grade') gradeSelf(q, t.dataset.ok === '1');
      else if (act === 'next') nextQuestion();
    });
    $('#quizBody').addEventListener('input', function (e) {
      var ta = e.target.closest('.fill-input');
      if (!ta) return;
      var q = currentQ();
      if (!q) return;
      ensureAnswer(q).text = ta.value;
    });

    /* 随机 20 题 */
    $('#btnRandom').addEventListener('click', function () {
      var pool = shuffle(QS.slice()).slice(0, 20);
      openQuiz(pool, { title: '随机 20 题', subtitle: '从全部 ' + QS.length + ' 题中随机抽取', key: null, shuffle: false });
    });

    /* 错题本 */
    $('#btnPracticeWrong').addEventListener('click', function () { startWrongQuiz(); });
    $('#wrongList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-qid]');
      if (!b) return;
      startWrongQuiz(b.dataset.qid);
    });

    /* 学习数据 */
    $('#weakList').addEventListener('click', function (e) {
      var item = e.target.closest('.weak-item');
      if (!item) return;
      setView('map');
      startKpQuiz(item.dataset.kp);
    });
    $('#btnReset').addEventListener('click', function () {
      if (!Object.keys(progress).length) { toast('还没有刷题记录'); return; }
      if (!window.confirm('确定要清空所有刷题进度吗？此操作不可恢复。')) return;
      progress = {};
      saveProgress();
      updateAllProgressUI();
      toast('已重置所有数据');
    });

    /* 导图缩放 / 平移 */
    $('#btnZoomIn').addEventListener('click', function () {
      var r = svg.getBoundingClientRect();
      zoomAt(r.width / 2, r.height / 2, 1.25);
    });
    $('#btnZoomOut').addEventListener('click', function () {
      var r = svg.getBoundingClientRect();
      zoomAt(r.width / 2, r.height / 2, 1 / 1.25);
    });
    $('#btnFit').addEventListener('click', fitView);

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = svg.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });

    var drag = null;
    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      if (e.target.closest && e.target.closest('.node')) return;
      drag = { x: e.clientX, y: e.clientY, tx: view.tx, ty: view.ty };
      svg.classList.add('dragging');
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    svg.addEventListener('pointermove', function (e) {
      if (!drag) return;
      view.tx = drag.tx + (e.clientX - drag.x);
      view.ty = drag.ty + (e.clientY - drag.y);
      applyView();
    });
    function endDrag() {
      if (!drag) return;
      drag = null;
      svg.classList.remove('dragging');
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    if (window.ResizeObserver) {
      new ResizeObserver(function () { fitView(); }).observe($('#mapPane'));
    }
    window.addEventListener('resize', fitView);

    /* 键盘快捷键 */
    document.addEventListener('keydown', function (e) {
      if (state.view !== 'map') return;
      if ($('#quizPane').classList.contains('closed')) return;
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') e.target.blur();
        return;
      }
      if (e.target && e.target.closest && e.target.closest('button') && (e.key === 'Enter' || e.key === ' ')) return;
      if (e.key === 'Escape') { closeQuiz(); return; }
      if (state.finished) return;
      var q = currentQ();
      if (!q) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); nextQuestion(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); prevQuestion(); return; }

      if (q.type === 'choice' || q.type === 'tf') {
        var a = state.answers[q.id];
        if (!a) {
          if (e.key === 'Enter' && q.multi) { e.preventDefault(); submitMulti(q); return; }
          var k = e.key.length === 1 ? e.key.toLowerCase() : '';
          var letters = ['a', 'b', 'c', 'd', 'e', 'f'];
          var i = -1;
          if (letters.indexOf(k) >= 0) i = letters.indexOf(k);
          else if (/^[1-6]$/.test(k)) i = Number(k) - 1;
          if (i >= 0 && i < q.options.length) { e.preventDefault(); selectOption(q, i); }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          nextQuestion();
        }
        return;
      }
      /* 填空 / 简答 / 计算：Enter = 查看答案，自评后 Enter = 下一题 */
      var oa = state.answers[q.id];
      if (e.key === 'Enter') {
        if (!oa || !oa.revealed) { e.preventDefault(); revealAnswer(q); }
        else if (oa.graded !== undefined) { e.preventDefault(); nextQuestion(); }
      }
    });
  }

  /* =====================================================
     初始化
     ===================================================== */
  function init() {
    var sub = $('#brandSub');
    if (sub) sub.textContent = CHAPTERS.length + ' 大章节 · ' + KP_LIST.length + ' 个知识点 · ' + QS.length + ' 道题';

    buildMindMap();
    wireEvents();
    updateAllProgressUI();

    requestAnimationFrame(function () {
      fitView();
      setTimeout(fitView, 80);
    });
  }

  init();
})();
