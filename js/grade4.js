/* ============================================================
   연산PT · 초4 1학기 — 3. 곱셈과 나눗셈
   유형: div (세 자리 수 ÷ 두 자리 수, 나머지 있음)
         mul (세 자리 수 × 두 자리 수)
   index.html의 공통 코어(PT)에 PT.registerGrade(...)로 등록한다.
   ============================================================ */
(function () {
  'use strict';

  var U = PT.util;
  var el = U.el, randInt = U.randInt, fmtNum = U.fmtNum, digitCells = U.digitCells;
  var TYPES = PT.types; /* 등록 후 공통 엔진이 채운 유형 정의 (count 등) */


  /* ---------------- 문제 생성 (초4 기존) ---------------- */
  // 7) 세 자리 수 ÷ 두 자리 수 (나머지 있음) A
  function generateDivPage() {
    var out = [];
    var usedPair = {};
    var usedDividend = {};
    var guard = 0;
    while (out.length < TYPES.div.count && guard < 500000) {
      guard++;
      var divisor = randInt(10, 99);
      var quotient = randInt(1, 9);
      var remainder = randInt(1, divisor - 1);
      var dividend = divisor * quotient + remainder;
      if (dividend < 100 || dividend > 999) continue;
      if (quotient < 1 || quotient > 9) continue;
      if (remainder < 1 || remainder >= divisor) continue;
      var key = dividend + 'd' + divisor;
      if (usedPair[key] || usedDividend[dividend]) continue;
      usedPair[key] = true;
      usedDividend[dividend] = true;
      out.push({ a: dividend, b: divisor, q: quotient, p: divisor * quotient, r: remainder });
    }
    return out;
  }

  // 1) 세 자리 수 × 두 자리 수 A
  function generateMulPage() {
    var out = [];
    var usedPair = {};
    var usedFirst = {};
    var guard = 0;
    while (out.length < TYPES.mul.count && guard < 200000) {
      guard++;
      var a = randInt(100, 999);
      var b = randInt(10, 99);
      var key = a + 'x' + b;
      if (usedPair[key] || usedFirst[a]) continue;
      usedPair[key] = true;
      usedFirst[a] = true;
      out.push({ a: a, b: b, p1: a * (b % 10), p2: a * Math.floor(b / 10), total: a * b });
    }
    return out;
  }

  /* ---------------- 세로셈 DOM 조립 (초4 기존) ---------------- */
  function makeBracketSvg() {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'bracket');
    svg.setAttribute('viewBox', '0 0 10 30');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(ns, 'path');
    p.setAttribute('d', 'M 1 1 Q 10 15 1 29');
    svg.appendChild(p);
    return svg;
  }

  function buildDivVcalc(prob) {
    var v = el('div', 'vdiv');
    v.appendChild(el('div', 'spacer'));
    var qrow = el('div', 'cells qrow');
    for (var i = 0; i < 3; i++) {
      var qc = el('span', 'cell');
      if (i === 2) qc.appendChild(el('span', 'ans ans-red', prob.q));
      qrow.appendChild(qc);
    }
    v.appendChild(qrow);

    var lead = el('div', 'leaddiv');
    lead.appendChild(el('span', 'dv', prob.b));
    lead.appendChild(makeBracketSvg());
    v.appendChild(lead);

    var ds = String(prob.a);
    var drow = el('div', 'drow');
    for (var d = 0; d < 3; d++) drow.appendChild(el('span', 'dcell', ds[d]));
    v.appendChild(drow);

    v.appendChild(el('div', 'spacer'));
    var prow = el('div', 'cells prow');
    var pCells = digitCells(prob.p, 3);
    for (var p = 0; p < 3; p++) {
      var pc = el('span', 'cell');
      if (pCells[p] !== '') pc.appendChild(el('span', 'ans ans-blue', pCells[p]));
      prow.appendChild(pc);
    }
    v.appendChild(prow);

    v.appendChild(el('div', 'spacer'));
    var rrow = el('div', 'cells rrow');
    var rCells = digitCells(prob.r, 3);
    for (var r = 0; r < 3; r++) {
      var rc = el('span', 'cell');
      if (rCells[r] !== '') rc.appendChild(el('span', 'ans ans-blue', rCells[r]));
      rrow.appendChild(rc);
    }
    v.appendChild(rrow);

    return v;
  }

  function buildDivProblem(prob, index) {
    var wrap = el('div', 'prob div-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    wrap.appendChild(buildDivVcalc(prob));
    return wrap;
  }

  function buildMulVcalc(prob) {
    var v = el('div', 'vmul');

    var aCells = digitCells(prob.a, 5);
    var r1 = el('div', 'mrow r1');
    for (var i = 0; i < 5; i++) {
      r1.appendChild(el('span', 'mcell ' + (i < 2 ? 'blank' : 'given'), aCells[i]));
    }
    v.appendChild(r1);

    var r2 = el('div', 'mrow r2 line');
    r2.appendChild(el('span', 'mcell op', '×'));
    r2.appendChild(el('span', 'mcell blank', ''));
    var bCells = digitCells(prob.b, 5);
    for (var j = 2; j < 5; j++) {
      r2.appendChild(el('span', 'mcell ' + (j < 3 ? 'blank' : 'given'), bCells[j]));
    }
    v.appendChild(r2);

    var r3 = el('div', 'mrow r3');
    var p1Cells = (prob.p1 === 0) ? ['', '', '', '', '0'] : digitCells(prob.p1, 5);
    for (var k = 0; k < 5; k++) {
      var c3 = el('span', 'mcell cell-dash');
      if (p1Cells[k] !== '') c3.appendChild(el('span', 'ans ans-blue', p1Cells[k]));
      r3.appendChild(c3);
    }
    v.appendChild(r3);

    var r4 = el('div', 'mrow r4 line');
    var p2Cells = digitCells(prob.p2, 4);
    for (var m = 0; m < 5; m++) {
      var c4 = el('span', 'mcell cell-dash');
      if (m < 4 && p2Cells[m] !== '') c4.appendChild(el('span', 'ans ans-blue', p2Cells[m]));
      r4.appendChild(c4);
    }
    v.appendChild(r4);

    var r5 = el('div', 'mrow r5');
    var tCells = digitCells(prob.total, 5);
    for (var n = 0; n < 5; n++) {
      var c5 = el('span', 'mcell cell-dash');
      if (tCells[n] !== '') c5.appendChild(el('span', 'ans ans-red', tCells[n]));
      r5.appendChild(c5);
    }
    v.appendChild(r5);

    return v;
  }

  function buildMulProblem(prob, index) {
    var wrap = el('div', 'prob mul-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    wrap.appendChild(buildMulVcalc(prob));
    return wrap;
  }

  /* ---------------- 정답 URL 직렬화/파싱 ----------------
     div: "598d71" (피제수 d 제수), mul: "170x43" (피승수 x 승수) */
  function serializeDiv(p) { return p.a + 'd' + p.b; }
  function serializeMul(p) { return p.a + 'x' + p.b; }

  function parseDivCompact(s) {
    var m = /^(\d{3})d(\d{2})$/.exec(s);
    if (!m) return null;
    var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
    if (!(b > 0)) return null;
    var q = Math.floor(a / b);
    return { a: a, b: b, q: q, p: b * q, r: a % b };
  }
  function parseMulCompact(s) {
    var m = /^(\d{3})x(\d{2})$/.exec(s);
    if (!m) return null;
    var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
    return { a: a, b: b, p1: a * (b % 10), p2: a * Math.floor(b / 10), total: a * b };
  }

  /* ---------------- 정답 카드 내용 ---------------- */
  function buildDivAnswer(prob, card) {
    card.appendChild(buildDivVcalc(prob));
    card.appendChild(el('div', 'answer-eq', prob.a + ' ÷ ' + prob.b + ' = ' + prob.q + ' … ' + prob.r));
  }
  function buildMulAnswer(prob, card) {
    card.appendChild(buildMulVcalc(prob));
    card.appendChild(el('div', 'answer-eq', prob.a + ' × ' + prob.b + ' = ' + fmtNum(prob.total)));
  }

  PT.registerGrade({
    grade: '초4',
    units: [
      { key: 'u43', label: '3. 곱셈과 나눗셈', types: ['div', 'mul'] }
    ],
    types: {
      div: {
        label: '7) 세 자리 수 ÷ 두 자리 수 (나머지 있음) A',
        count: 20, cls: 'cols-div', kind: 'div', code: 'd',
        generate: generateDivPage, build: buildDivProblem, buildAnswer: buildDivAnswer,
        serialize: serializeDiv, parse: parseDivCompact
      },
      mul: {
        label: '1) 세 자리 수 × 두 자리 수 A',
        count: 15, cls: 'cols-mul', kind: 'mul', code: 'm',
        generate: generateMulPage, build: buildMulProblem, buildAnswer: buildMulAnswer,
        serialize: serializeMul, parse: parseMulCompact
      }
    },
    testApi: {
      generateDivPage: generateDivPage,
      generateMulPage: generateMulPage,
      buildDivVcalc: buildDivVcalc,
      buildMulVcalc: buildMulVcalc
    }
  });
})();

