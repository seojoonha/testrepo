/* ============================================================
   PT 공통 코어 — 유틸 · 학년 모듈 레지스트리 (외부 의존성 없음)
   학년별 문제 생성기·렌더러·정답 직렬화는 js/gradeN.js 에서
   PT.registerGrade({ ... }) 로 등록한다.
   일반 script 태그(src="js/gradeN.js")로 로드하므로 http(s):// 뿐 아니라
   로컬 file:// 로 열어도 CORS 오류 없이 동작한다.
   ============================================================ */
var PT = (function () {
  'use strict';

  var grades = {};      // '초4' -> [{ key, label, semester, types: [typeKey,...] }]
  var gradeOrder = [];  // 등록 순서대로의 학년
  var types = {};       // typeKey -> typeDef (공통 엔진이 쓰는 완성된 정의)
  var modules = {};     // grade -> 학년 모듈 객체
  var shortCodes = {};  // QR URL의 짧은 별칭 코드(?t=d 등) -> typeKey

  /* ---------------- 공통 유틸 ---------------- */
  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function randInt(min, max) { // inclusive
    return min + Math.floor(Math.random() * (max - min + 1));
  }
  function fmtNum(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function digitCells(str, n) {
    var s = String(str);
    var arr = new Array(n).fill('');
    for (var i = 0; i < s.length; i++) arr[n - s.length + i] = s[i];
    return arr;
  }
  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { var t = a % b; a = b; b = t; }
    return a;
  }
  function lcm(a, b) { return a / gcd(a, b) * b; }

  /* ---------------- 학년 모듈 등록 ----------------
     mod = {
       grade: '초4',
       units: [ { key, label, semester?: '1학기', types: ['div', 'mul'] } ],
       types: {
         div: {
           label: '7) 세 자리 수 ÷ 두 자리 수 (나머지 있음) A',
           count: 20, cls: 'cols-div', kind: 'div',
           code: 'd',                    // QR URL용 짧은 별칭 (?t=d). 생략하면 typeKey 사용
           generate: function (typeKey) { return [problem, ...]; },
           build: function (problem, index) { return 문제 DOM; },
           buildAnswer: function (problem, cardEl, index) { 정답 카드에 내용 채우기; },  // index(0부터) 포함: 1번 문제 전용 문구용
           serialize: function (problem) { return 'q 파라미터 한 문제분 문자열'; },
           parse: function (str) { return problem 또는 null; },
           legend: optional function (legendEl) { ... }  // 정답 화면 범례(선택)
         }
       },
       testApi: { ... }  // 선택: 검증 스크립트용 함수 노출
     }
  ------------------------------------------------------ */
  function registerGrade(mod) {
    if (!mod || !mod.grade || !mod.units || !mod.types) throw new Error('PT.registerGrade: 잘못된 학년 모듈');
    var grade = mod.grade;
    if (modules[grade]) throw new Error('PT.registerGrade: 중복 학년 ' + grade);
    modules[grade] = mod;
    gradeOrder.push(grade);
    grades[grade] = mod.units.map(function (u) {
      return { key: u.key, label: u.label, semester: u.semester || '1학기', types: u.types.slice() };
    });
    mod.units.forEach(function (u) {
      u.types.forEach(function (tk) {
        var t = mod.types[tk];
        if (!t) throw new Error('PT.registerGrade: 유형 정의 없음 ' + tk);
        if (types[tk]) throw new Error('PT.registerGrade: 중복 유형 ' + tk);
        if (t.code && shortCodes[t.code]) throw new Error('PT.registerGrade: 중복 별칭 ' + t.code);
        types[tk] = {
          key: tk, grade: grade, unitKey: u.key, unitLabel: u.label,
          label: t.label, count: t.count, cls: t.cls, kind: t.kind,
          code: t.code || tk,
          titleFull: grade + ' ' + (u.semester || '1학기') + ' ' + u.label,
          semester: u.semester || '1학기',
          legend: t.legend || null,
          generate: t.generate, build: t.build, buildAnswer: t.buildAnswer,
          serialize: t.serialize, parse: t.parse
        };
        if (t.code) shortCodes[t.code] = tk;
      });
    });
  }

  /* QR URL의 ?t= 값(짧은 별칭 또는 전체 유형 키)을 typeKey로 바꾼다. */
  function resolveTypeKey(raw) {
    if (!raw) return null;
    if (types[raw]) return raw;
    if (shortCodes[raw]) return shortCodes[raw];
    return null;
  }

  return {
    registerGrade: registerGrade,
    resolveTypeKey: resolveTypeKey,
    grades: grades,
    gradeOrder: gradeOrder,
    types: types,
    modules: modules,
    shortCodes: shortCodes,
    util: { el: el, randInt: randInt, fmtNum: fmtNum, digitCells: digitCells, gcd: gcd, lcm: lcm }
  };
})();

/* ============================================================
   PT 공통 엔진 — 학습지 조립 · 정답 모드 · 컨트롤 · 초기화
   (학년별 생성기·렌더러는 js/gradeN.js 가 PT.registerGrade 로 등록)
   ============================================================ */
(function () {
  'use strict';

  var TYPES = PT.types;
  var UNITS = PT.grades;
  var el = PT.util.el;
  var fmtNum = PT.util.fmtNum;

  var PAGE_CHOICES = [1, 2, 10, 30];
  function buildDefaultNotice() {
    var parts = PT.gradeOrder.map(function (g) {
      var bySem = {};
      (UNITS[g] || []).forEach(function (u) {
        var sem = u.semester || '1학기';
        (bySem[sem] = bySem[sem] || []).push(u.label);
      });
      var segs = Object.keys(bySem).map(function (sem) { return sem + ' ' + bySem[sem].join(' · '); });
      return g + ' ' + segs.join(' / ');
    });
    return '시제품 · ' + parts.join(' / ') + '을 지원합니다. · 학습지 우상단 QR을 폰으로 찍거나 클릭하면 정답 화면이 열립니다.';
  }
  /* 학년 모듈(js/grade4~6.js)이 모두 등록된 뒤 init()에서 채운다. */
  var DEFAULT_NOTICE = '';
  var UNSUPPORTED_NOTICE = '';
  var UNSUPPORTED_SEMESTER_NOTICE = '이 학년에는 해당 학기의 단원이 없습니다.';

  function unitsFor(grade, semester) {
    return (UNITS[grade] || []).filter(function (u) { return (u.semester || '1학기') === semester; });
  }
  function semestersOf(grade) {
    var out = [];
    (UNITS[grade] || []).forEach(function (u) {
      var s = u.semester || '1학기';
      if (out.indexOf(s) < 0) out.push(s);
    });
    return out;
  }
  function semName(code) { return code === '2' ? '2학기' : '1학기'; }

  /* 학년 모듈 등록 전에는 만들 수 없으므로 init()에서 만든다. */
  var state = null;

  /* ---------------- 정답 URL & QR ---------------- */
  function baseUrl() {
    return window.location.href.split('?')[0].split('#')[0];
  }
  /* QR에는 짧은 별칭 파라미터를 쓴다: ?t=d&q=...  (p/n은 1이 아니면 붙인다)
     기존 긴 형식(?mode=answer&type=div&q=...&p=1&n=1)도 파서에서 그대로 지원한다. */
  function buildAnswerUrl(probs, typeKey, page, total) {
    var type = TYPES[typeKey];
    var q = probs.map(function (p) { return type.serialize(p); }).join(',');
    var url = baseUrl() + '?t=' + encodeURIComponent(type.code || typeKey) + '&q=' + q;
    if (page > 1) url += '&p=' + page;
    if (total > 1) url += '&n=' + total;
    return url;
  }

  /* ---------------- 학습지 1장 ---------------- */
  function buildSheet(probs, pageIndex, total) {
    var type = TYPES[state.type];
    var sheet = el('section', 'sheet');
    sheet.setAttribute('data-page', pageIndex + 1);

    var header = el('header', 'sheet-header');
    var tb = el('div', 'title-block');
    var top = el('div', 'title-top');
    top.appendChild(el('span', 'badge-pt', '연산 PT'));
    top.appendChild(el('h1', 'title-main', type.titleFull));
    tb.appendChild(top);
    tb.appendChild(el('div', 'title-sub', type.label));
    var nameRow = el('div', 'name-row');
    nameRow.appendChild(el('span', 'name-label', 'Name :'));
    nameRow.appendChild(el('span', 'name-blank'));
    tb.appendChild(nameRow);
    header.appendChild(tb);

    var hr = el('div', 'hdr-right');
    var metaBox = el('div', 'meta-box');
    ['날짜 :', '걸린 시간 :'].forEach(function (label) {
      var line = el('div', 'meta-line');
      line.appendChild(el('span', 'meta-label', label));
      line.appendChild(el('span', 'meta-blank'));
      metaBox.appendChild(line);
    });
    hr.appendChild(metaBox);

    var url = buildAnswerUrl(probs, state.type, pageIndex + 1, total);
    var qrWrap = el('div', 'qr-wrap');
    var a = document.createElement('a');
    a.className = 'qr-link';
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.title = '정답 보기 (클릭하거나 폰으로 QR을 찍으세요)';
    try {
      var qr = QR.encode(url, 'M');
      a.innerHTML = QR.toSvg(qr, { label: '정답 QR 코드' });
    } catch (err) {
      a.textContent = 'QR 오류';
    }
    qrWrap.appendChild(a);
    qrWrap.appendChild(el('div', 'qr-label', 'QR 정답'));
    hr.appendChild(qrWrap);
    header.appendChild(hr);
    sheet.appendChild(header);

    var grid = el('div', 'problems ' + type.cls);
    for (var i = 0; i < probs.length; i++) {
      grid.appendChild(type.build(probs[i], i));
    }
    sheet.appendChild(grid);

    return sheet;
  }

  function generatePage(typeKey) {
    return TYPES[typeKey].generate(typeKey);
  }

  function regenerate() {
    state.sheets = [];
    for (var i = 0; i < state.pageCount; i++) state.sheets.push(generatePage(state.type));
    renderWorksheets();
  }

  function renderWorksheets() {
    var wrap = document.getElementById('worksheets');
    wrap.innerHTML = '';
    var total = state.sheets.length;
    for (var i = 0; i < total; i++) wrap.appendChild(buildSheet(state.sheets[i], i, total));
    wrap.classList.toggle('show-answers', state.showAnswers);
    fitWorksheets();
  }

  /* 화면 폭이 A4 시트(210mm)보다 좁으면 시트를 화면 폭에 맞게 축소한다(인쇄에는 영향 없음). */
  function fitWorksheets() {
    var wrap = document.getElementById('worksheets');
    if (!wrap) return;
    var sheetPx = 210 * 96 / 25.4; /* A4 가로 210mm = 793.7px */
    var avail = document.documentElement.clientWidth - 28; /* 좌우 패딩 12px + 여유 2px씩 */
    var s = Math.min(1, Math.max(0.2, avail / sheetPx));
    wrap.style.setProperty('--sheet-scale', s.toFixed(4));
  }

  /* ---------------- 정답 모드 ---------------- */
  function parseAnswerItems(typeKey, raw) {
    var out = [];
    if (!raw) return out;
    var type = TYPES[typeKey];
    raw.split(',').forEach(function (s) {
      s = s.trim();
      if (!s) return;
      var item = type.parse(s);
      if (item) out.push(item);
    });
    return out;
  }

  /* 정답 화면 범례: 유형이 legend(legendEl)를 제공하면 그것을, 아니면 kind 기본값 */
  function fillLegend(legend, type) {
    if (typeof type.legend === 'function') { type.legend(legend); return; }
    if (type.kind === 'div' || type.kind === 'mul') {
      legend.appendChild(document.createTextNode('격자 안 '));
      legend.appendChild(el('b', 'blue', '파란색 = 중간 풀이'));
      legend.appendChild(document.createTextNode(' · '));
      legend.appendChild(el('b', 'red', '빨간색 = 최종 정답'));
    } else if (type.kind === 'ddiv') {
      legend.appendChild(document.createTextNode('격자 안 '));
      legend.appendChild(el('b', 'blue', '파란색 = 중간 풀이(부분곱·뺄셈)'));
      legend.appendChild(document.createTextNode(' · '));
      legend.appendChild(el('b', 'red', '빨간색 = 최종 몫과 소수점 위치'));
    } else if (type.kind === 'mixed') {
      legend.appendChild(el('b', 'blue', '파란색 = 계산 순서별 단계 풀이'));
      legend.appendChild(document.createTextNode(' · '));
      legend.appendChild(el('b', 'red', '빨간색 = 최종 정답'));
    } else {
      legend.appendChild(el('b', 'blue', '파란색 = 통분·약분 풀이'));
      legend.appendChild(document.createTextNode(' · '));
      legend.appendChild(el('b', 'red', '빨간색 = 최종 기약분수 정답'));
    }
  }

  function renderAnswerMode(params) {
    document.body.classList.add('answer-mode', 'show-answers');
    document.getElementById('controls').style.display = 'none';
    document.getElementById('worksheets').style.display = 'none';

    var rawType = params.get('type') || params.get('t');
    var typeKey = PT.resolveTypeKey(rawType) || 'div';
    var type = TYPES[typeKey];
    var items = parseAnswerItems(typeKey, params.get('q') || '');
    var page = parseInt(params.get('p') || '1', 10);
    var total = parseInt(params.get('n') || '1', 10);
    if (!(page >= 1)) page = 1;
    if (!(total >= 1)) total = 1;

    var root = document.getElementById('answerRoot');
    root.innerHTML = '';
    var view = el('div', 'answer-view');

    var head = el('header', 'answer-head');
    var titleRow = el('div', 'ans-title');
    titleRow.appendChild(el('span', 'ans-badge', '정답'));
    titleRow.appendChild(el('h1', '', type.titleFull));
    head.appendChild(titleRow);
    head.appendChild(el('div', 'ans-sub', type.label));
    var metaRow = el('div', 'ans-meta');
    metaRow.appendChild(el('span', 'ans-page', page + ' / ' + total + ' 쪽'));
    metaRow.appendChild(el('span', 'ans-count', items.length + '문제'));
    var back = document.createElement('a');
    back.href = baseUrl();
    back.textContent = '← 새 문제 만들기';
    metaRow.appendChild(back);
    head.appendChild(metaRow);
    var legend = el('div', 'answer-legend');
    fillLegend(legend, type);
    head.appendChild(legend);

    if (!items.length) {
      var errBox = el('div', 'answer-error');
      errBox.appendChild(el('p', '', '정답 정보를 읽을 수 없습니다. 학습지의 QR 코드를 다시 찍어 주세요.'));
      var backLink = document.createElement('a');
      backLink.href = baseUrl();
      backLink.textContent = '문제 만들기 화면으로 돌아가기';
      errBox.appendChild(backLink);
      view.appendChild(head);
      view.appendChild(errBox);
      root.appendChild(view);
      return;
    }

    view.appendChild(head);

    var grid = el('div', 'answer-grid ' + type.cls);
    for (var i = 0; i < items.length; i++) {
      var p = items[i];
      var card = el('div', 'answer-card');
      card.appendChild(el('span', 'pnum', i + 1));
      type.buildAnswer(p, card, i);
      grid.appendChild(card);
    }
    view.appendChild(grid);
    root.appendChild(view);
  }

  /* ---------------- 컨트롤 패널 ---------------- */
  var noticeTimer = null;
  function showNotice(text, flash) {
    var n = document.getElementById('notice');
    n.textContent = text;
    n.classList.toggle('flash', !!flash);
    if (noticeTimer) clearTimeout(noticeTimer);
    if (flash) {
      noticeTimer = setTimeout(function () {
        n.textContent = DEFAULT_NOTICE;
        n.classList.remove('flash');
      }, 3200);
    }
  }

  function updateToggleButton() {
    var b = document.getElementById('toggleAns');
    b.textContent = state.showAnswers ? '정답숨기기' : '정답보기';
    b.classList.toggle('is-on', state.showAnswers);
    b.setAttribute('aria-pressed', state.showAnswers ? 'true' : 'false');
  }

  function currentUnit() {
    var list = unitsFor(state.grade, state.semester);
    for (var i = 0; i < list.length; i++) if (list[i].key === state.unitKey) return list[i];
    return list[0];
  }
  function updateGradePills() {
    document.querySelectorAll('#gradeGroup .pill').forEach(function (btn) {
      var g = btn.dataset.grade;
      if (UNITS[g]) {
        var on = state.grade === g;
        btn.classList.toggle('active', on);
        btn.classList.remove('off');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      } else {
        btn.classList.remove('active');
        btn.classList.add('off');
        btn.setAttribute('aria-pressed', 'false');
      }
    });
  }
  function updateSemesterPills() {
    var avail = semestersOf(state.grade);
    document.querySelectorAll('#semesterGroup .pill').forEach(function (btn) {
      var sem = semName(btn.dataset.sem);
      var has = avail.indexOf(sem) !== -1;
      var on = has && state.semester === sem;
      btn.classList.toggle('off', !has);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function updateUnitControls() {
    var list = unitsFor(state.grade, state.semester);
    var isMulti = list.length > 1;
    document.getElementById('unitChipGroup').style.display = isMulti ? 'none' : '';
    document.getElementById('unitSelGroup').style.display = isMulti ? '' : 'none';
    document.getElementById('unitChip').textContent = currentUnit().label;
    var unitSel = document.getElementById('unitSel');
    unitSel.innerHTML = '';
    list.forEach(function (u) {
      var o = document.createElement('option');
      o.value = u.key;
      o.textContent = u.label;
      unitSel.appendChild(o);
    });
    unitSel.value = state.unitKey;
  }
  function updateTypeOptions() {
    var unit = currentUnit();
    var typeSel = document.getElementById('typeSel');
    typeSel.innerHTML = '';
    unit.types.forEach(function (tk) {
      var o = document.createElement('option');
      o.value = tk;
      o.textContent = TYPES[tk].label;
      typeSel.appendChild(o);
    });
    if (unit.types.indexOf(state.type) === -1) state.type = unit.types[0];
    typeSel.value = state.type;
  }

  function readInitialParams(params) {
    var t = params.get('type');
    if (t && TYPES[t]) {
      state.type = t;
      state.grade = TYPES[t].grade;
      state.semester = TYPES[t].semester || '1학기';
      state.unitKey = TYPES[t].unitKey;
    }
    var p = parseInt(params.get('pages') || '1', 10);
    if (PAGE_CHOICES.indexOf(p) !== -1) state.pageCount = p;
  }

  function bindControls() {
    document.querySelectorAll('#gradeGroup .pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var g = btn.dataset.grade;
        if (!UNITS[g]) { showNotice(UNSUPPORTED_NOTICE, true); return; }
        if (state.grade === g) { showNotice(DEFAULT_NOTICE, false); return; }
        state.grade = g;
        var sems = semestersOf(g);
        state.semester = sems.indexOf('1학기') !== -1 ? '1학기' : sems[0];
        var list = unitsFor(g, state.semester);
        state.unitKey = list[0].key;
        state.type = list[0].types[0];
        updateGradePills();
        updateSemesterPills();
        updateUnitControls();
        updateTypeOptions();
        regenerate();
        showNotice(DEFAULT_NOTICE, false);
      });
    });
    document.querySelectorAll('#semesterGroup .pill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sem = semName(btn.dataset.sem);
        var list = unitsFor(state.grade, sem);
        if (!list.length) { showNotice(UNSUPPORTED_SEMESTER_NOTICE, true); return; }
        if (state.semester === sem) { showNotice(DEFAULT_NOTICE, false); return; }
        state.semester = sem;
        state.unitKey = list[0].key;
        state.type = list[0].types[0];
        updateSemesterPills();
        updateUnitControls();
        updateTypeOptions();
        regenerate();
        showNotice(DEFAULT_NOTICE, false);
      });
    });

    var unitSel = document.getElementById('unitSel');
    unitSel.addEventListener('change', function () {
      state.unitKey = unitSel.value;
      state.type = currentUnit().types[0];
      updateUnitControls();
      updateTypeOptions();
      regenerate();
      showNotice(DEFAULT_NOTICE, false);
    });

    var typeSel = document.getElementById('typeSel');
    typeSel.addEventListener('change', function () {
      if (TYPES[typeSel.value]) state.type = typeSel.value;
      regenerate();
      showNotice(DEFAULT_NOTICE, false);
    });

    var pagesSel = document.getElementById('pagesSel');
    pagesSel.value = String(state.pageCount);
    pagesSel.addEventListener('change', function () {
      state.pageCount = parseInt(pagesSel.value, 10) || 1;
      regenerate();
    });

    document.getElementById('newBtn').addEventListener('click', function () {
      regenerate();
    });

    document.getElementById('toggleAns').addEventListener('click', function () {
      state.showAnswers = !state.showAnswers;
      document.getElementById('worksheets').classList.toggle('show-answers', state.showAnswers);
      updateToggleButton();
    });

    document.getElementById('printBtn').addEventListener('click', function () {
      window.print();
    });
    updateToggleButton();
  }

  function init() {
    DEFAULT_NOTICE = buildDefaultNotice();
    UNSUPPORTED_NOTICE = '시제품에서는 ' + PT.gradeOrder.join('·') + '만 지원합니다.';
    var firstGrade = PT.gradeOrder[0];
    state = {
      grade: firstGrade, semester: '1학기', unitKey: UNITS[firstGrade][0].key, type: UNITS[firstGrade][0].types[0],
      pageCount: 1, showAnswers: false, sheets: []
    };
    exposeTestApi();

    var params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'answer' || params.has('q') || params.has('t') || params.get('a') === '1') {
      renderAnswerMode(params);
      window.__APP_READY__ = true;
      return;
    }
    readInitialParams(params);
    updateGradePills();
    updateSemesterPills();
    updateUnitControls();
    updateTypeOptions();
    bindControls();
    regenerate();
    fitWorksheets();
    showNotice(DEFAULT_NOTICE, false);
    window.addEventListener('resize', fitWorksheets);
    window.addEventListener('orientationchange', fitWorksheets);
    window.__APP_READY__ = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 테스트용 훅 (검증 스크립트에서 사용) — init()에서 학년 모듈 등록이 끝난 뒤 노출 */
  function exposeTestApi() {
    var testApi = {};
    PT.gradeOrder.forEach(function (g) {
      var api = PT.modules[g].testApi || {};
      Object.keys(api).forEach(function (k) { testApi[k] = api[k]; });
    });
    window.__LPT__ = {
      TYPES: TYPES,
      UNITS: UNITS,
      state: state,
      generatePage: generatePage,
      digitCells: PT.util.digitCells,
      buildAnswerUrl: buildAnswerUrl,
      parseAnswerItems: parseAnswerItems,
      regenerate: regenerate,
      buildSheet: buildSheet,
      PT: PT
    };
    Object.keys(testApi).forEach(function (k) {
      if (!(k in window.__LPT__)) window.__LPT__[k] = testApi[k];
    });
  }
})();
