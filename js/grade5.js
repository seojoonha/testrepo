/* ============================================================
   연산PT · 초5 1학기 — 1. 자연수의 혼합계산 / 5. 분수의 덧셈과 뺄셈
   유형: mx1~mx5 (혼합 계산 5유형), fr1~fr4 (분수 덧셈·뺄셈 4유형)
   index.html의 공통 코어(PT)에 PT.registerGrade(...)로 등록한다.
   ============================================================ */
(function () {
  'use strict';

  var U = PT.util;
  var el = U.el, randInt = U.randInt, gcd = U.gcd, lcm = U.lcm;
  var TYPES = PT.types; /* 등록 후 공통 엔진이 채운 유형 정의 (count 등) */

  /* ============================================================
     혼합계산 수식 엔진 (파싱/출력/계산 순서별 단계 풀이)
     ============================================================ */
  var CMP_TO_OP = { p: '+', m: '-', x: '×', d: '÷' };
  var OP_TO_CMP = { '+': 'p', '-': 'm', '×': 'x', '÷': 'd' };

  function cloneNode(n) {
    if (n.t === 'num') return { t: 'num', v: n.v };
    if (n.t === 'grp') return { t: 'grp', p: n.p, e: cloneNode(n.e) };
    return { t: 'expr', items: n.items.map(cloneNode), ops: n.ops.slice() };
  }
  function printNode(n) {
    if (n.t === 'num') return String(n.v);
    if (n.t === 'grp') return n.p + ' ' + printNode(n.e) + ' ' + (n.p === '(' ? ')' : '}');
    var out = printNode(n.items[0]);
    for (var i = 0; i < n.ops.length; i++) out += ' ' + n.ops[i] + ' ' + printNode(n.items[i + 1]);
    return out;
  }
  function computeOp(op, a, b) {
    if (op === '+') return { ok: true, v: a + b };
    if (op === '-') return { ok: true, v: a - b };
    if (op === '×') return { ok: true, v: a * b };
    if (op === '÷') {
      if (b < 2) return { ok: false };           // ÷ 0, ÷ 1 금지
      if (a % b !== 0) return { ok: false };     // 나누어떨어져야 함
      var qv = a / b;
      if (qv < 2) return { ok: false };          // 몫이 1이 되는 지나치게 단순한 나눗셈도 피함
      return { ok: true, v: qv };
    }
    return { ok: false };
  }
  // 계산 순서대로 한 번만 줄인다: 괄호 안쪽 먼저, 같은 층에서는 ×÷(왼쪽부터) → +-
  function reduceTree(root) {
    if (root.t === 'grp') {
      var r = reduceTree(root.e);
      if (!r.changed) return { node: root, changed: false };
      if (r.bad) return { node: root, changed: true, bad: true };
      if (r.node.t === 'num') return { node: r.node, changed: true }; // 괄호 안이 한 수가 되면 괄호 제거
      return { node: { t: 'grp', p: root.p, e: r.node }, changed: true };
    }
    if (root.t === 'expr') {
      for (var i = 0; i < root.items.length; i++) {
        if (root.items[i].t === 'grp') {
          var rr = reduceTree(root.items[i]);
          if (rr.changed) {
            if (rr.bad) return { node: root, changed: true, bad: true };
            var its = root.items.slice();
            its[i] = rr.node;
            return { node: { t: 'expr', items: its, ops: root.ops.slice() }, changed: true };
          }
        }
      }
      if (root.ops.length === 0) return { node: root, changed: false };
      var idx = -1;
      for (var k = 0; k < root.ops.length; k++) {
        if (root.ops[k] === '×' || root.ops[k] === '÷') { idx = k; break; }
      }
      if (idx < 0) idx = 0;
      var l = root.items[idx], rgt = root.items[idx + 1];
      if (l.t !== 'num' || rgt.t !== 'num') return { node: root, changed: false };
      var res = computeOp(root.ops[idx], l.v, rgt.v);
      if (!res.ok || res.v <= 0 || res.v > 999) return { node: root, changed: true, bad: true };
      var items = root.items.slice(0, idx).concat([{ t: 'num', v: res.v }], root.items.slice(idx + 2));
      var ops = root.ops.slice(0, idx).concat(root.ops.slice(idx + 1));
      if (items.length === 1) return { node: items[0], changed: true };
      return { node: { t: 'expr', items: items, ops: ops }, changed: true };
    }
    return { node: root, changed: false };
  }
  // 유효성(모든 중간값 > 0, 나눗셈 정수·제수>=2)까지 확인하며 단계 풀이 생성
  function evalTree(root) {
    var steps = [], cur = cloneNode(root), finalVal = null;
    for (var guard = 0; guard < 60; guard++) {
      var r = reduceTree(cur);
      if (!r.changed) break;
      if (r.bad) return { ok: false, steps: steps };
      cur = r.node;
      if (cur.t === 'num') { finalVal = cur.v; break; }
      steps.push(printNode(cur));
    }
    if (finalVal === null) return { ok: false, steps: steps };
    return { ok: true, steps: steps, answer: finalVal };
  }
  function nodeToCompact(n) {
    if (n.t === 'num') return String(n.v);
    if (n.t === 'grp') return (n.p === '(' ? 'a' : 'c') + nodeToCompact(n.e) + (n.p === '(' ? 'b' : 'e');
    var s = nodeToCompact(n.items[0]);
    for (var i = 0; i < n.ops.length; i++) s += OP_TO_CMP[n.ops[i]] + nodeToCompact(n.items[i + 1]);
    return s;
  }
  function tokenizeMixedCompact(s) {
    var toks = [], i = 0;
    while (i < s.length) {
      var ch = s.charAt(i);
      if (ch >= '0' && ch <= '9') {
        var j = i + 1;
        while (j < s.length && s.charAt(j) >= '0' && s.charAt(j) <= '9') j++;
        toks.push({ k: 'num', v: parseInt(s.slice(i, j), 10) });
        i = j;
      } else if (CMP_TO_OP[ch]) { toks.push({ k: 'op', v: CMP_TO_OP[ch] }); i++; }
      else if (ch === 'a') { toks.push({ k: '(' }); i++; }
      else if (ch === 'b') { toks.push({ k: ')' }); i++; }
      else if (ch === 'c') { toks.push({ k: '{' }); i++; }
      else if (ch === 'e') { toks.push({ k: '}' }); i++; }
      else return null;
    }
    return toks;
  }
  function parseTokensToNode(toks) {
    var pos = 0;
    function parseExpr() {
      var items = [parseTerm()], ops = [];
      while (pos < toks.length && toks[pos].k === 'op') {
        ops.push(toks[pos].v); pos++;
        items.push(parseTerm());
      }
      return { t: 'expr', items: items, ops: ops };
    }
    function parseTerm() {
      var tk = toks[pos];
      if (!tk) throw new Error('eof');
      if (tk.k === '(' || tk.k === '{') {
        var p = tk.k; pos++;
        var e = parseExpr();
        var close = toks[pos] && toks[pos].k === (p === '(' ? ')' : '}');
        if (!close) throw new Error('paren');
        pos++;
        return { t: 'grp', p: p, e: e };
      }
      if (tk.k === 'num') { pos++; return { t: 'num', v: tk.v }; }
      throw new Error('token');
    }
    var root = parseExpr();
    if (pos !== toks.length) throw new Error('trailing');
    return root;
  }
  function parseMixedCompact(s) {
    try {
      var toks = tokenizeMixedCompact(s);
      if (!toks || !toks.length) return null;
      return parseTokensToNode(toks);
    } catch (e) { return null; }
  }

  /* ---------------- 템플릿 (초5 혼합계산 4·5유형) ---------------- */
  // 템플릿 문자: A~E(수 자리), + - × ÷, ( ) { }
  function compileTemplate(tpl, ranges) {
    tpl = tpl.replace(/\s+/g, '');
    var letters = [], i = 0;
    function parseExpr() {
      var items = [parseTerm()], ops = [];
      while (i < tpl.length && '+-×÷'.indexOf(tpl.charAt(i)) >= 0) {
        ops.push(tpl.charAt(i)); i++;
        items.push(parseTerm());
      }
      return { t: 'expr', items: items, ops: ops };
    }
    function parseTerm() {
      var c = tpl.charAt(i);
      if (c === '(' || c === '{') {
        var p = c; i++;
        var e = parseExpr();
        var close = p === '(' ? ')' : '}';
        if (tpl.charAt(i) !== close) throw new Error('template paren: ' + tpl);
        i++;
        return { t: 'grp', p: p, e: e };
      }
      if (c >= 'A' && c <= 'Z') {
        var idx = letters.indexOf(c);
        if (idx < 0) { idx = letters.length; letters.push(c); }
        i++;
        return { t: 'var', i: idx };
      }
      throw new Error('template token: ' + c + ' / ' + tpl);
    }
    var root = parseExpr();
    if (i !== tpl.length) throw new Error('template trailing: ' + tpl);
    return { root: root, letters: letters, ranges: ranges };
  }
  function fillVars(node, vals) {
    if (node.t === 'var') return { t: 'num', v: vals[node.i] };
    if (node.t === 'grp') return { t: 'grp', p: node.p, e: fillVars(node.e, vals) };
    return { t: 'expr', items: node.items.map(function (x) { return fillVars(x, vals); }), ops: node.ops.slice() };
  }
  var T4_SPECS = [
    ['(A+B)×C', { A: [2, 40], B: [2, 40], C: [2, 9] }],
    ['(A-B)×C', { A: [10, 60], B: [2, 20], C: [2, 9] }],
    ['(A+B)÷C', { A: [6, 60], B: [2, 40], C: [2, 12] }],
    ['(A-B)÷C', { A: [10, 80], B: [2, 30], C: [2, 12] }],
    ['A×(B+C)', { A: [2, 9], B: [2, 40], C: [2, 40] }],
    ['A×(B-C)', { A: [2, 9], B: [10, 60], C: [2, 30] }],
    ['A÷(B-C)', { A: [12, 99], B: [6, 40], C: [2, 30] }],
    ['A-(B+C)', { A: [30, 99], B: [2, 40], C: [2, 40] }],
    ['A-(B×C)', { A: [20, 99], B: [2, 9], C: [2, 9] }],
    ['A÷(B×C)', { A: [12, 99], B: [2, 6], C: [2, 6] }],
    ['(A+B)×C-D', { A: [2, 30], B: [2, 30], C: [2, 9], D: [2, 99] }],
    ['(A-B)×C+D', { A: [10, 50], B: [2, 20], C: [2, 9], D: [2, 99] }],
    ['D+(A+B)÷C', { A: [6, 60], B: [2, 40], C: [2, 12], D: [2, 99] }],
    ['(A-B)×(C+D)', { A: [10, 50], B: [2, 20], C: [2, 15], D: [2, 15] }],
    ['(A+B)×(C-D)', { A: [2, 20], B: [2, 20], C: [10, 50], D: [2, 20] }],
    ['A×B-(C+D)', { A: [2, 9], B: [2, 9], C: [2, 50], D: [2, 50] }],
    ['A-(B+C)×D', { A: [30, 99], B: [2, 20], C: [2, 20], D: [2, 9] }],
    ['(A+B+C)÷D', { A: [2, 30], B: [2, 30], C: [2, 30], D: [2, 12] }],
    ['(A-B)×C÷D', { A: [10, 60], B: [2, 20], C: [2, 12], D: [2, 12] }],
    ['A÷B+(C-D)', { A: [12, 99], B: [2, 12], C: [10, 60], D: [2, 20] }],
    ['A×(B+C)÷D', { A: [2, 9], B: [2, 20], C: [2, 20], D: [2, 12] }],
    ['(A+B)×C÷D', { A: [2, 30], B: [2, 30], C: [2, 12], D: [2, 12] }],
    ['A+(B-C)×D', { A: [10, 80], B: [10, 60], C: [2, 30], D: [2, 9] }]
  ];
  var T5_SPECS = [
    ['A-{B+(C÷D)×E}', { A: [40, 100], B: [2, 30], C: [10, 60], D: [2, 12], E: [2, 9] }],
    ['A×{B+(C-D)}', { A: [2, 9], B: [2, 30], C: [10, 50], D: [2, 20] }],
    ['A-{B×(C+D)}', { A: [30, 99], B: [2, 9], C: [2, 30], D: [2, 30] }],
    ['A+{B×(C-D)}', { A: [10, 60], B: [2, 9], C: [10, 50], D: [2, 30] }],
    ['{(A+B)×C}-D', { A: [2, 30], B: [2, 30], C: [2, 9], D: [2, 99] }],
    ['{(A-B)×C}+D', { A: [10, 50], B: [2, 20], C: [2, 9], D: [2, 99] }],
    ['A×{(B+C)÷D}', { A: [2, 9], B: [6, 40], C: [2, 30], D: [2, 12] }],
    ['{A+(B×C)}÷D', { A: [10, 60], B: [2, 9], C: [2, 9], D: [2, 12] }],
    ['(A+B)×{C-D}', { A: [2, 20], B: [2, 20], C: [10, 50], D: [2, 30] }],
    ['(A-B)+{C×D}', { A: [10, 60], B: [2, 30], C: [2, 9], D: [2, 9] }],
    ['A÷{B-(C+D)}', { A: [12, 99], B: [20, 60], C: [2, 20], D: [2, 20] }],
    ['{A+(B-C)}×D', { A: [10, 50], B: [10, 50], C: [2, 20], D: [2, 9] }],
    ['A-{(B+C)÷D}', { A: [30, 99], B: [6, 40], C: [2, 30], D: [2, 12] }],
    ['A×{B-(C÷D)}', { A: [2, 9], B: [10, 60], C: [10, 60], D: [2, 12] }],
    ['{(A+B)÷C}×D', { A: [6, 60], B: [2, 40], C: [2, 12], D: [2, 9] }],
    ['(A+B)÷{C-D}', { A: [10, 60], B: [2, 30], C: [10, 50], D: [2, 20] }]
  ];
  var MIX4_TEMPLATES = T4_SPECS.map(function (x) { return compileTemplate(x[0], x[1]); });
  var MIX5_TEMPLATES = T5_SPECS.map(function (x) { return compileTemplate(x[0], x[1]); });

  function finalizeMixed(node, ev) {
    var display = printNode(node);
    return {
      compact: nodeToCompact(node),
      display: display,
      steps: [display].concat(ev.steps),
      answer: ev.answer
    };
  }

  // 1) 덧셈과 뺄셈의 혼합 계산 (3~4항, 왼쪽부터 계산)
  function genMixed1Problem() {
    for (var t = 0; t < 4000; t++) {
      var n = Math.random() < 0.5 ? 3 : 4;
      var ops = [];
      for (var i = 0; i < n - 1; i++) ops.push(Math.random() < 0.5 ? '+' : '-');
      if (ops.indexOf('+') < 0 || ops.indexOf('-') < 0) continue;
      var items = [{ t: 'num', v: randInt(2, 99) }];
      for (i = 1; i < n; i++) items.push({ t: 'num', v: randInt(2, 99) });
      var node = { t: 'expr', items: items, ops: ops };
      var ev = evalTree(node);
      if (!ev.ok) continue;
      if (ev.answer < 1 || ev.answer > 99) continue;
      return finalizeMixed(node, ev);
    }
    return null;
  }

  // 2) 곱셈과 나눗셈의 혼합 계산 (3~4항, 왼쪽부터 계산, 나누어떨어지게 구성)
  function genMixed2Problem() {
    for (var t = 0; t < 4000; t++) {
      var n = Math.random() < 0.5 ? 3 : 4;
      var ops = [];
      for (var i = 0; i < n - 1; i++) ops.push(Math.random() < 0.5 ? '×' : '÷');
      if (ops.indexOf('×') < 0 || ops.indexOf('÷') < 0) continue;
      var cur = randInt(2, 60);
      var items = [{ t: 'num', v: cur }];
      var ok = true;
      for (i = 0; i < ops.length; i++) {
        if (ops[i] === '×') {
          var k = randInt(2, 9);
          cur = cur * k; items.push({ t: 'num', v: k });
        } else {
          var divs = [];
          for (var d = 2; d <= 12; d++) if (cur % d === 0 && cur / d >= 2) divs.push(d);
          if (!divs.length) { ok = false; break; }
          var dv = divs[randInt(0, divs.length - 1)];
          cur = cur / dv; items.push({ t: 'num', v: dv });
        }
        if (cur < 1 || cur > 999) { ok = false; break; }
      }
      if (!ok) continue;
      if (cur < 1 || cur > 99) continue;
      var node = { t: 'expr', items: items, ops: ops };
      var ev = evalTree(node);
      if (!ev.ok || ev.answer < 1 || ev.answer > 99) continue;
      return finalizeMixed(node, ev);
    }
    return null;
  }

  // 3) 덧셈, 뺄셈, 곱셈, 나눗셈의 혼합 계산 (3~4항, 사칙연산 우선순위)
  function genChainVals(m) {
    if (m === 1) { var one = randInt(2, 99); return { vals: [one], ops: [], val: one }; }
    for (var t = 0; t < 80; t++) {
      var ops = [];
      for (var i = 0; i < m - 1; i++) ops.push(Math.random() < 0.5 ? '×' : '÷');
      var cur = randInt(2, m === 2 ? 30 : 12);
      var vals = [cur];
      var ok = true;
      for (i = 0; i < ops.length; i++) {
        if (ops[i] === '×') {
          var k = randInt(2, 9); cur *= k; vals.push(k);
        } else {
          var divs = [];
          for (var d = 2; d <= 12; d++) if (cur % d === 0 && cur / d >= 2) divs.push(d);
          if (!divs.length) { ok = false; break; }
          var dv = divs[randInt(0, divs.length - 1)];
          cur /= dv; vals.push(dv);
        }
        if (cur < 1 || cur > 99) { ok = false; break; }
      }
      if (ok) return { vals: vals, ops: ops, val: cur };
    }
    return null;
  }
  function genMixed3Problem() {
    for (var t = 0; t < 6000; t++) {
      var n = Math.random() < 0.5 ? 3 : 4;
      var sizes;
      if (n === 3) sizes = Math.random() < 0.5 ? [1, 2] : [2, 1];
      else {
        var comps = [[2, 2], [1, 3], [3, 1], [1, 2, 1], [2, 1, 1], [1, 1, 2]];
        sizes = comps[randInt(0, comps.length - 1)];
      }
      var signs = ['+'];
      for (var s = 1; s < sizes.length; s++) signs.push(Math.random() < 0.5 ? '+' : '-');
      var items = [], ops = [], S = 0, ok = true;
      for (var i = 0; i < sizes.length; i++) {
        var chain = null;
        for (var a = 0; a < 16; a++) {
          var c = genChainVals(sizes[i]);
          if (!c) continue;
          if (i === 0) { chain = c; S = c.val; break; }
          if (signs[i] === '+') { if (S + c.val <= 99) { chain = c; S += c.val; break; } }
          else { if (S - c.val > 0) { chain = c; S -= c.val; break; } }
        }
        if (!chain) { ok = false; break; }
        for (var j = 0; j < chain.vals.length; j++) items.push({ t: 'num', v: chain.vals[j] });
        if (i > 0) ops.push(signs[i]);
        for (j = 0; j < chain.ops.length; j++) ops.push(chain.ops[j]);
      }
      if (!ok) continue;
      if (S < 1 || S > 99) continue;
      var node = { t: 'expr', items: items, ops: ops };
      var ev = evalTree(node);
      if (!ev.ok || ev.answer !== S || ev.answer < 1 || ev.answer > 99) continue;
      return finalizeMixed(node, ev);
    }
    return null;
  }

  // 4) ( )가 있는 혼합 계산 / 5) { }가 있는 혼합 계산 — 템플릿 채우기
  function genFromTemplates(specs) {
    for (var tries = 0; tries < 6000; tries++) {
      var spec = specs[randInt(0, specs.length - 1)];
      var vals = spec.letters.map(function (L) {
        var r = spec.ranges[L];
        return randInt(r[0], r[1]);
      });
      var node = fillVars(spec.root, vals);
      var ev = evalTree(node);
      if (!ev.ok) continue;
      if (ev.answer < 1 || ev.answer > 99) continue;
      return finalizeMixed(node, ev);
    }
    return null;
  }
  function genMixed4Problem() { return genFromTemplates(MIX4_TEMPLATES); }
  function genMixed5Problem() { return genFromTemplates(MIX5_TEMPLATES); }

  function generateMixedPage(typeKey) {
    var gens = { mx1: genMixed1Problem, mx2: genMixed2Problem, mx3: genMixed3Problem, mx4: genMixed4Problem, mx5: genMixed5Problem };
    var gen = gens[typeKey];
    var out = [], used = {}, guard = 0;
    while (out.length < TYPES[typeKey].count && guard < 400) {
      guard++;
      var p = gen();
      if (!p) continue;
      if (used[p.compact]) continue;
      used[p.compact] = true;
      out.push(p);
    }
    return out;
  }

  /* ============================================================
     분수 (초5 5. 분수의 덧셈과 뺄셈)
     term: { w: 대분수 자연수(진분수면 0), n: 분자, d: 분모 }
     ============================================================ */
  function fracTermCompact(t) {
    var b = function (x) { return x.toString(36); };
    if (t.w > 0) return String(t.w) + b(t.n) + b(t.d);
    return b(t.n) + b(t.d);
  }
  function parseFracTerm(chunk) {
    if (chunk.length === 2) {
      return { w: 0, n: parseInt(chunk.charAt(0), 36), d: parseInt(chunk.charAt(1), 36) };
    }
    if (chunk.length === 3) {
      return { w: parseInt(chunk.charAt(0), 10), n: parseInt(chunk.charAt(1), 36), d: parseInt(chunk.charAt(2), 36) };
    }
    return null;
  }
  function makeFracProblem(op, a, b) {
    var L = lcm(a.d, b.d);
    var A = a.n * (L / a.d), B = b.n * (L / b.d);
    var convA = { w: a.w, n: A, d: L };
    var convB = { w: b.w, n: B, d: L };
    var whole, num;
    if (op === '+') { whole = a.w + b.w; num = A + B; }
    else {
      whole = a.w - b.w; num = A - B;
      if (num < 0) { whole -= 1; num += L; }
    }
    /* 계산 직후 중간 결과: 통분한 분모 L 그대로 더하거나 뺀 값 (fr4는 받아내림 후) */
    var rawResult = { w: whole, n: num, d: L };
    /* 가분수 → 대분수 정리 */
    var carryWhole = whole, carryNum = num;
    while (carryNum >= L) { carryWhole += 1; carryNum -= L; }
    var carryResult = (carryWhole !== whole || carryNum !== num)
      ? { w: carryWhole, n: carryNum, d: L } : null;
    /* 약분 */
    var g = gcd(carryNum, L);
    var nf = carryNum / g, df = L / g;
    if (nf === 0) df = 1;
    var ans = { w: carryWhole, n: nf, d: df };
    var borrowA = null, borrowB = null;
    if (op === '-' && A < B) {
      borrowA = { w: a.w - 1, n: A + L, d: L };
      borrowB = convB;
    }
    return {
      op: op, a: a, b: b, L: L,
      convA: convA, convB: convB,
      borrowA: borrowA, borrowB: borrowB,
      rawResult: rawResult, carryResult: carryResult,
      ans: ans,
      compact: fracTermCompact(a) + (op === '+' ? 'p' : 'm') + fracTermCompact(b)
    };
  }
  function parseFracProblemCompact(s) {
    var idx = -1;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === 'p' || ch === 'm') { idx = i; break; }
    }
    if (idx <= 0 || idx >= s.length - 1) return null;
    var a = parseFracTerm(s.slice(0, idx));
    var b = parseFracTerm(s.slice(idx + 1));
    if (!a || !b) return null;
    if (!(a.d >= 2 && a.d <= 12 && b.d >= 2 && b.d <= 12)) return null;
    if (!(a.n >= 1 && a.n < a.d && b.n >= 1 && b.n < b.d)) return null;
    return makeFracProblem(s.charAt(idx) === 'p' ? '+' : '-', a, b);
  }

  /* 문제·결과 크기 한도 — 약분·통분이 과도하게 커지지 않게 (초5 수준) */
  var FR_LCM_MAX = 48;       /* 통분 최소공배수 */
  var FR_ANS_DEN_MAX = 40;   /* 기약분수 정답의 분모 */
  var FR_ANS_WHOLE_MAX = 9;  /* 대분수 정답의 자연수 부분 */

  function genFracPage(typeKey) {
    var out = [], used = {}, guard = 0;
    var need = TYPES[typeKey].count;
    while (out.length < need && guard < 200000) {
      guard++;
      var d1 = randInt(2, 12), d2 = randInt(2, 12);
      if (d1 === d2) continue;
      if (lcm(d1, d2) > FR_LCM_MAX) continue; // 통분 최소공배수 제한
      var n1 = randInt(1, d1 - 1), n2 = randInt(1, d2 - 1);
      if (gcd(n1, d1) !== 1 || gcd(n2, d2) !== 1) continue; // 두 분수 모두 항상 기약분수로 시작
      var w1 = 0, w2 = 0, op = '+';
      if (typeKey === 'fr1') {
        /* 진분수의 덧셈 */
      } else if (typeKey === 'fr2') {
        if (n1 * d2 + n2 * d1 < d1 * d2) continue; // 받아올림 필수
        w1 = randInt(1, 5); w2 = randInt(1, 5);
      } else if (typeKey === 'fr3') {
        if (n1 * d2 <= n2 * d1) continue; // 앞 분수 > 뒤 분수
        op = '-';
      } else { // fr4
        w1 = randInt(1, 5); w2 = randInt(1, 5);
        if (w1 <= w2) continue; // 앞 대분수 > 뒤 대분수
        if (n1 * d2 >= n2 * d1) continue; // 앞 진분수 < 뒤 진분수 (받아내림)
        op = '-';
      }
      var prob = makeFracProblem(op, { w: w1, n: n1, d: d1 }, { w: w2, n: n2, d: d2 });
      if (prob.L > FR_LCM_MAX) continue;
      if (prob.ans.d > FR_ANS_DEN_MAX) continue;   // 기약분수 정답의 분모 제한
      if (prob.ans.w > FR_ANS_WHOLE_MAX) continue; // 대분수 정답의 자연수 부분 제한
      if (prob.ans.n >= prob.ans.d) continue;      // 항상 진분수 부분 (안전 확인)
      if (used[prob.compact]) continue;
      used[prob.compact] = true;
      out.push(prob);
    }
    return out;
  }


  /* ---------------- 혼합계산 DOM ---------------- */
  function buildMixedProblemLine(p) {
    var line = el('div', 'mx-line');
    line.appendChild(el('span', 'mx-expr', p.display));
    line.appendChild(el('span', 'mx-eq', '='));
    line.appendChild(el('span', 'ans ans-red mx-ans', p.answer));
    return line;
  }
  function buildMixedStepsLine(p) {
    var steps = el('div', 'mx-steps ans ans-blue');
    /* p.steps = [원식, 중간단계…] — 원식(0)은 문제 줄에 이미 있고 최종답은 윗줄 빨간
       숫자로 표시되므로, 중간 단계만 한 줄에 하나씩 "= …" 세로 풀이로 내려 적는다.
       (혹시 마지막 항목이 최종답 문자열과 같으면 그것도 제외한다.) */
    var end = p.steps.length;
    if (end > 1 && p.steps[end - 1] === String(p.answer)) end--;
    for (var i = 1; i < end; i++) {
      var row = el('div', 'mx-step');
      row.appendChild(el('span', 'mx-step-eq', '='));
      row.appendChild(el('span', 'mx-step-text', p.steps[i]));
      steps.appendChild(row);
    }
    return steps;
  }
  function buildMixedProblem(prob, index) {
    var wrap = el('div', 'prob mx-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    wrap.appendChild(buildMixedProblemLine(prob));
    wrap.appendChild(buildMixedStepsLine(prob));
    return wrap;
  }

  /* ---------------- 분수 DOM ---------------- */
  function buildFractionInner(term) {
    var wrap = el('span', 'fterm');
    if (term.w) wrap.appendChild(el('span', 'fwhole', term.w));
    var fr = el('span', 'ffrac');
    fr.appendChild(el('span', 'fnum', term.n));
    fr.appendChild(el('span', 'fbar'));
    fr.appendChild(el('span', 'fden', term.d));
    wrap.appendChild(fr);
    return wrap;
  }
  function buildFracAnswerNode(term) {
    var node;
    if (term.n === 0) {
      node = el('span', 'fterm ans ans-red');
      node.appendChild(el('span', 'fwhole', term.w));
    } else {
      node = buildFractionInner(term);
      node.classList.add('ans', 'ans-red');
    }
    return node;
  }
  function buildFracProblemLine(prob) {
    var line = el('div', 'fr-line');
    line.appendChild(buildFractionInner(prob.a));
    line.appendChild(el('span', 'fr-op', prob.op));
    line.appendChild(buildFractionInner(prob.b));
    line.appendChild(el('span', 'fr-eq', '='));
    line.appendChild(buildFracAnswerNode(prob.ans));
    return line;
  }
  function fracValueSame(x, y) {
    if (!x || !y) return false;
    if (x.n === 0 && y.n === 0) return x.w === y.w;
    return x.w === y.w && x.n === y.n && x.d === y.d;
  }
  function buildFracStepValue(term) {
    if (term.n === 0) {
      var node = el('span', 'fterm');
      node.appendChild(el('span', 'fwhole', term.w));
      return node;
    }
    return buildFractionInner(term);
  }
  function fracStepChain(prob) {
    var chain = [prob.rawResult || prob.ans];
    if (prob.carryResult) chain.push(prob.carryResult);
    if (!fracValueSame(chain[chain.length - 1], prob.ans)) chain.push(prob.ans);
    return chain;
  }
  function buildFracStepLine(prob) {
    var line = el('div', 'fr-steps ans ans-blue');
    /* 같은 등식 안의 항은 줄바꿈으로 끊기지 않게 한 덩어리(fr-seg)로 묶는다.
       예: "a op b = convA op convB" / "= borrowA op borrowB" / "= raw" / "= carry" / "= ans" */
    var seg = el('span', 'fr-seg');
    seg.appendChild(buildFractionInner(prob.a));
    seg.appendChild(el('span', 'fr-op', prob.op));
    seg.appendChild(buildFractionInner(prob.b));
    seg.appendChild(el('span', 'fr-eq', '='));
    seg.appendChild(buildFractionInner(prob.convA));
    seg.appendChild(el('span', 'fr-op', prob.op));
    seg.appendChild(buildFractionInner(prob.convB));
    line.appendChild(seg);
    if (prob.borrowA) {
      seg = el('span', 'fr-seg');
      seg.appendChild(el('span', 'fr-eq', '='));
      seg.appendChild(buildFractionInner(prob.borrowA));
      seg.appendChild(el('span', 'fr-op', prob.op));
      seg.appendChild(buildFractionInner(prob.borrowB));
      line.appendChild(seg);
    }
    var chain = fracStepChain(prob);
    for (var i = 0; i < chain.length; i++) {
      seg = el('span', 'fr-seg');
      seg.appendChild(el('span', 'fr-eq', '='));
      seg.appendChild(buildFracStepValue(chain[i]));
      line.appendChild(seg);
    }
    return line;
  }
  function buildFracProblem(prob, index) {
    var wrap = el('div', 'prob fr-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    wrap.appendChild(buildFracProblemLine(prob));
    wrap.appendChild(buildFracStepLine(prob));
    return wrap;
  }

  /* ---------------- 정답 카드 내용 ---------------- */
  function buildMixedAnswer(prob, card) {
    card.classList.add('mx-card');
    card.appendChild(buildMixedProblemLine(prob));
    card.appendChild(buildMixedStepsLine(prob));
  }
  function buildFracAnswer(prob, card) {
    card.classList.add('fr-card');
    card.appendChild(buildFracProblemLine(prob));
    card.appendChild(buildFracStepLine(prob));
  }

  /* ---------------- 정답 URL 직렬화/파싱 ---------------- */
  function serializeCompact(prob) { return prob.compact; }

  function parseMixedItem(s) {
    var node = parseMixedCompact(s);
    if (!node) return null;
    var ev = evalTree(node);
    if (!ev.ok) return null;
    var disp = printNode(node);
    return { compact: s, display: disp, steps: [disp].concat(ev.steps), answer: ev.answer };
  }
  function parseFracItem(s) { return parseFracProblemCompact(s); }

  /* ============================================================
     초5 2. 약수와 배수 (ym1~ym4)
     ============================================================ */
  var YM_MULTIPLE_COUNT = 5;

  function divisorsOf(n) {
    var out = [];
    for (var d = 1; d <= n; d++) if (n % d === 0) out.push(d);
    return out;
  }
  function divisorCount(n) { return divisorsOf(n).length; }
  function shuffleInPlace(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function pickDistinctRandom(pool, count, used) {
    var copy = shuffleInPlace(pool.slice());
    var out = [];
    for (var i = 0; i < copy.length && out.length < count; i++) {
      var item = copy[i];
      var key = item.compact || String(item);
      if (used[key]) continue;
      used[key] = true;
      out.push(item);
    }
    return out;
  }
  /* 숫자를 한국어로 읽었을 때 끝소리에 받침이 있으면 '과', 없으면 '와'
     (10=십→과, 12=십이→와, 14=십사→와, 16=십육→과 …) */
  function koreanParticle(n) {
    switch (n % 10) {
      case 0: case 1: case 3: case 6: case 7: case 8: return '과';
      default: return '와';
    }
  }
  function multiplesFrom(n, count) {
    var out = [];
    for (var i = 1; i <= count; i++) out.push(n * i);
    return out;
  }

  /* ----- ym1: 약수 구하기 (10~99, 소수 최대 2개, 나머지는 약수 4~12개인 합성수) ----- */
  var YM1_PRIMES = [], YM1_COMPOSITES = [];
  (function () {
    for (var n = 10; n <= 99; n++) {
      var c = divisorCount(n);
      if (c === 2) YM1_PRIMES.push(n);
      else if (c >= 4 && c <= 12) YM1_COMPOSITES.push(n);
    }
  })();

  function makeYm1Problem(n) {
    var ds = divisorsOf(n);
    return {
      n: n, divisors: ds,
      qText: n + '의 약수',
      ansText: ds.join(', '),
      compact: String(n)
    };
  }
  function genYm1Page() {
    var used = {};
    var primes = pickDistinctRandom(YM1_PRIMES, 2, used);
    var composites = pickDistinctRandom(YM1_COMPOSITES, 12, used);
    if (primes.length + composites.length !== 14) return [];
    var nums = shuffleInPlace(primes.concat(composites));
    return nums.map(makeYm1Problem);
  }

  /* ----- ym2: 공약수 구하기 (12~60, 서로소 정확히 2쌍, 나머지 gcd>=2) -----
     한 장 구성: 서로소 2 + 한 수가 다른 수의 약수인 쌍 2 +
     공약수 3개 이상인 (약수 관계가 아닌) 쌍 8 + 나머지 gcd>=2 쌍 2 = 14
     → gcd>=2 12쌍, 공약수 3개 이상 8쌍 이상, 약수 관계 2쌍으로 고르게 섞는다. */
  var YM2_COPRIME = [], YM2_DIVISIBLE = [], YM2_RICH_NONDIV = [], YM2_OTHER_NONDIV = [];
  (function () {
    for (var a = 12; a <= 60; a++) {
      for (var b = a + 1; b <= 60; b++) {
        var g = gcd(a, b);
        var pair = { a: a, b: b, g: g, compact: a + '-' + b };
        if (g === 1) YM2_COPRIME.push(pair);
        else if (b % a === 0) YM2_DIVISIBLE.push(pair);
        else if (divisorCount(g) >= 3) YM2_RICH_NONDIV.push(pair);
        else YM2_OTHER_NONDIV.push(pair);
      }
    }
  })();
  var YM2_NONDIV_POOL = YM2_RICH_NONDIV.concat(YM2_OTHER_NONDIV);

  function makeYm2Problem(a, b) {
    if (a > b) { var t = a; a = b; b = t; }
    var g = gcd(a, b);
    var common = divisorsOf(g);
    return {
      a: a, b: b, g: g, common: common,
      qText: a + koreanParticle(a) + ' ' + b + '의 공약수',
      hintText: '최대공약수: ' + g,
      ansText: common.join(', '),
      compact: a + '-' + b
    };
  }
  function genYm2Page() {
    var used = {};
    var cop = pickDistinctRandom(YM2_COPRIME, 2, used);
    var div = pickDistinctRandom(YM2_DIVISIBLE, 2, used);
    var rich = pickDistinctRandom(YM2_RICH_NONDIV, 8, used);
    var extra = pickDistinctRandom(YM2_NONDIV_POOL, 2, used);
    if (cop.length + div.length + rich.length + extra.length !== 14) return [];
    var all = shuffleInPlace(cop.concat(div, rich, extra));
    return all.map(function (p) { return makeYm2Problem(p.a, p.b); });
  }

  /* ----- ym3: 배수 구하기 (한 자리 2~9와 쉬운 두 자리 11~19를 7개씩) ----- */
  var YM3_ONE_DIGIT = [2, 3, 4, 5, 6, 7, 8, 9];
  var YM3_TWO_DIGIT = [11, 12, 13, 14, 15, 16, 17, 18, 19];

  function makeYm3Problem(n) {
    var ms = multiplesFrom(n, YM_MULTIPLE_COUNT);
    return {
      n: n, multiples: ms,
      qText: n + '의 배수',
      firstSuffix: ' (작은 수부터 5개)',
      ansText: ms.join(', '),
      compact: String(n)
    };
  }
  function genYm3Page() {
    var used = {};
    var one = pickDistinctRandom(YM3_ONE_DIGIT, 7, used);
    var two = pickDistinctRandom(YM3_TWO_DIGIT, 7, used);
    if (one.length + two.length !== 14) return [];
    var nums = shuffleInPlace(one.concat(two));
    return nums.map(makeYm3Problem);
  }

  /* ----- ym4: 공배수 구하기 (2~18, lcm<=99, 서로소 정확히 2쌍, 나머지 gcd>=2) ----- */
  var YM4_LCM_MAX = 99;
  var YM4_COPRIME = [], YM4_DIVISIBLE = [], YM4_NONDIV = [];
  (function () {
    for (var a = 2; a <= 18; a++) {
      for (var b = a + 1; b <= 18; b++) {
        var l = lcm(a, b);
        if (l > YM4_LCM_MAX) continue;
        var g = gcd(a, b);
        var pair = { a: a, b: b, g: g, l: l, compact: a + '-' + b };
        if (g === 1) YM4_COPRIME.push(pair);
        else if (b % a === 0) YM4_DIVISIBLE.push(pair);
        else YM4_NONDIV.push(pair);
      }
    }
  })();

  function makeYm4Problem(a, b) {
    if (a > b) { var t = a; a = b; b = t; }
    var l = lcm(a, b);
    var ms = multiplesFrom(l, YM_MULTIPLE_COUNT);
    return {
      a: a, b: b, lcm: l, multiples: ms,
      qText: a + koreanParticle(a) + ' ' + b + '의 공배수',
      firstSuffix: ' (작은 수부터 5개)',
      hintText: '최소공배수: ' + l,
      ansText: ms.join(', '),
      compact: a + '-' + b
    };
  }
  function genYm4Page() {
    var used = {};
    var cop = pickDistinctRandom(YM4_COPRIME, 2, used);
    var div = pickDistinctRandom(YM4_DIVISIBLE, 2, used);
    var nondiv = pickDistinctRandom(YM4_NONDIV, 10, used);
    if (cop.length + div.length + nondiv.length !== 14) return [];
    var all = shuffleInPlace(cop.concat(div, nondiv));
    return all.map(function (p) { return makeYm4Problem(p.a, p.b); });
  }

  function generateYmPage(typeKey) {
    var gens = { ym1: genYm1Page, ym2: genYm2Page, ym3: genYm3Page, ym4: genYm4Page };
    return gens[typeKey]();
  }

  /* ---------------- 약수·배수 DOM ---------------- */
  /* firstSuffix는 그 장의 1번 문제(index === 0)에만 붙인다(배수·공배수의 ' (작은 수부터 5개)'). */
  function appendYmProblemBody(prob, container, index) {
    var line = el('div', 'ym-line');
    var qText = prob.qText + (index === 0 && prob.firstSuffix ? prob.firstSuffix : '');
    line.appendChild(el('span', 'ym-q', qText));
    line.appendChild(el('span', 'ym-arrow', '→'));
    container.appendChild(line);
    if (prob.hintText) container.appendChild(el('div', 'ym-hint ans ans-blue', prob.hintText));
    container.appendChild(el('div', 'ym-ans ans ans-red', prob.ansText));
  }
  function buildYmProblem(prob, index) {
    var wrap = el('div', 'prob ym-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    appendYmProblemBody(prob, wrap, index);
    return wrap;
  }
  function buildYmAnswer(prob, card, index) {
    card.classList.add('ym-card');
    appendYmProblemBody(prob, card, index);
  }

  /* ---------------- 약수·배수 직렬화/파싱 ---------------- */
  function parseYm1Item(s) {
    if (!/^\d+$/.test(s)) return null;
    var n = parseInt(s, 10);
    if (n < 10 || n > 99) return null;
    return makeYm1Problem(n);
  }
  function parseYm2Item(s) {
    var m = /^(\d+)-(\d+)$/.exec(s);
    if (!m) return null;
    var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
    if (a === b || a < 12 || a > 60 || b < 12 || b > 60) return null;
    return makeYm2Problem(a, b);
  }
  function parseYm3Item(s) {
    if (!/^\d+$/.test(s)) return null;
    var n = parseInt(s, 10);
    if (!((n >= 2 && n <= 9) || (n >= 11 && n <= 19))) return null;
    return makeYm3Problem(n);
  }
  function parseYm4Item(s) {
    var m = /^(\d+)-(\d+)$/.exec(s);
    if (!m) return null;
    var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
    if (a === b || a < 2 || a > 18 || b < 2 || b > 18) return null;
    if (lcm(a, b) > YM4_LCM_MAX) return null;
    return makeYm4Problem(a, b);
  }

  function makeYmLegend(withHint) {
    return function (legendEl) {
      if (withHint) {
        legendEl.appendChild(el('b', 'blue', '파란색 = 최대공약수·최소공배수 힌트'));
        legendEl.appendChild(document.createTextNode(' · '));
      }
      legendEl.appendChild(el('b', 'red', '빨간색 = 최종 정답'));
    };
  }

  PT.registerGrade({
    grade: '초5',
    units: [
      { key: 'u51', label: '1. 자연수의 혼합계산', types: ['mx1', 'mx2', 'mx3', 'mx4', 'mx5'] },
      { key: 'u52', label: '2. 약수와 배수', types: ['ym1', 'ym2', 'ym3', 'ym4'] },
      { key: 'u55', label: '5. 분수의 덧셈과 뺄셈', types: ['fr1', 'fr2', 'fr3', 'fr4'] }
    ],
    types: {
      mx1: {
        label: '1) 덧셈과 뺄셈의 혼합 계산',
        count: 14, cls: 'cols-mx', kind: 'mixed', code: 'a',
        generate: generateMixedPage, build: buildMixedProblem, buildAnswer: buildMixedAnswer,
        serialize: serializeCompact, parse: parseMixedItem
      },
      mx2: {
        label: '2) 곱셈과 나눗셈의 혼합 계산',
        count: 14, cls: 'cols-mx', kind: 'mixed', code: 'b',
        generate: generateMixedPage, build: buildMixedProblem, buildAnswer: buildMixedAnswer,
        serialize: serializeCompact, parse: parseMixedItem
      },
      mx3: {
        label: '3) 덧셈, 뺄셈, 곱셈, 나눗셈의 혼합 계산',
        count: 14, cls: 'cols-mx', kind: 'mixed', code: 'c',
        generate: generateMixedPage, build: buildMixedProblem, buildAnswer: buildMixedAnswer,
        serialize: serializeCompact, parse: parseMixedItem
      },
      mx4: {
        label: '4) ( )가 있는 혼합 계산',
        count: 14, cls: 'cols-mx', kind: 'mixed', code: 'e',
        generate: generateMixedPage, build: buildMixedProblem, buildAnswer: buildMixedAnswer,
        serialize: serializeCompact, parse: parseMixedItem
      },
      mx5: {
        label: '5) { }가 있는 혼합 계산',
        count: 14, cls: 'cols-mx', kind: 'mixed', code: 'f',
        generate: generateMixedPage, build: buildMixedProblem, buildAnswer: buildMixedAnswer,
        serialize: serializeCompact, parse: parseMixedItem
      },
      fr1: {
        label: '1) 진분수의 덧셈 (다른 분모)',
        count: 16, cls: 'cols-fr', kind: 'frac', code: 'g',
        generate: genFracPage, build: buildFracProblem, buildAnswer: buildFracAnswer,
        serialize: serializeCompact, parse: parseFracItem
      },
      fr2: {
        label: '2) 대분수의 덧셈 (받아올림 있음)',
        count: 16, cls: 'cols-fr', kind: 'frac', code: 'h',
        generate: genFracPage, build: buildFracProblem, buildAnswer: buildFracAnswer,
        serialize: serializeCompact, parse: parseFracItem
      },
      fr3: {
        label: '3) 진분수의 뺄셈 (다른 분모)',
        count: 16, cls: 'cols-fr', kind: 'frac', code: 'i',
        generate: genFracPage, build: buildFracProblem, buildAnswer: buildFracAnswer,
        serialize: serializeCompact, parse: parseFracItem
      },
      fr4: {
        label: '4) 대분수의 뺄셈 (받아내림 있음)',
        count: 16, cls: 'cols-fr', kind: 'frac', code: 'j',
        generate: genFracPage, build: buildFracProblem, buildAnswer: buildFracAnswer,
        serialize: serializeCompact, parse: parseFracItem
      },
      ym1: {
        label: '1) 약수 구하기',
        count: 14, cls: 'cols-ym', kind: 'ym', code: 'u',
        generate: generateYmPage, build: buildYmProblem, buildAnswer: buildYmAnswer,
        serialize: serializeCompact, parse: parseYm1Item, legend: makeYmLegend(false)
      },
      ym2: {
        label: '2) 공약수 구하기',
        count: 14, cls: 'cols-ym', kind: 'ym', code: 'v',
        generate: generateYmPage, build: buildYmProblem, buildAnswer: buildYmAnswer,
        serialize: serializeCompact, parse: parseYm2Item, legend: makeYmLegend(true)
      },
      ym3: {
        label: '3) 배수 구하기',
        count: 14, cls: 'cols-ym', kind: 'ym', code: 'w',
        generate: generateYmPage, build: buildYmProblem, buildAnswer: buildYmAnswer,
        serialize: serializeCompact, parse: parseYm3Item, legend: makeYmLegend(false)
      },
      ym4: {
        label: '4) 공배수 구하기',
        count: 14, cls: 'cols-ym', kind: 'ym', code: 'x',
        generate: generateYmPage, build: buildYmProblem, buildAnswer: buildYmAnswer,
        serialize: serializeCompact, parse: parseYm4Item, legend: makeYmLegend(true)
      }
    },
    testApi: {
      genYm1Page: genYm1Page,
      genYm2Page: genYm2Page,
      genYm3Page: genYm3Page,
      genYm4Page: genYm4Page,
      makeYm1Problem: makeYm1Problem,
      makeYm2Problem: makeYm2Problem,
      makeYm3Problem: makeYm3Problem,
      makeYm4Problem: makeYm4Problem,
      divisorsOf: divisorsOf,
      koreanParticle: koreanParticle,
      generateMixedPage: generateMixedPage,
      genMixed1Problem: genMixed1Problem,
      genMixed2Problem: genMixed2Problem,
      genMixed3Problem: genMixed3Problem,
      genMixed4Problem: genMixed4Problem,
      genMixed5Problem: genMixed5Problem,
      genChainVals: genChainVals,
      genFracPage: genFracPage,
      parseMixedCompact: parseMixedCompact,
      parseFracProblemCompact: parseFracProblemCompact,
      makeFracProblem: makeFracProblem,
      evalTree: evalTree,
      printNode: printNode,
      nodeToCompact: nodeToCompact
    }
  });
})();

