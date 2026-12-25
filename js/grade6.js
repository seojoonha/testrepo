/* ============================================================
   연산PT · 초6 — 1학기 3. 소수의 나눗셈 / 2학기 2. 소수의 나눗셈
   유형: sd1, sd2 (1학기 3. 소수의 나눗셈)
         sd3, sd4 (2학기 2. 소수의 나눗셈)
   - 모두 나머지 없이 딱 떨어지는 나눗셈, 몫은 소수점 아래 최대 3자리
   - 몫에 0이 들어가는 문제(4.05, 1.08, 20 등)도 출제:
     몫의 0 자리에서는 곱셈(0)·뺄셈(0) 줄을 쓰지 않고 건너뛰고,
     앞 나머지 줄에 다음 자릿수(내려온 0 포함)를 이어 내려 다음 0이 아닌
     몫 자리의 부분곱·뺄셈을 진행하는 표준 세로셈 규칙으로 그린다.
   - 세로셈 점선 격자(몫 줄 + 제수/피제수 줄 + 실제 계산 단계 수만큼의 풀이 줄)
   - 소수점은 칸을 차지하지 않고 숫자 칸 경계 아래(수앤탐 스타일)에 점으로 표시
   ============================================================ */
(function () {
  'use strict';

  var U = PT.util;
  var el = U.el, randInt = U.randInt, gcd = U.gcd;
  var TYPES = PT.types; /* 등록 후 공통 엔진이 채운 유형 정의 (count 등) */

  /* ============================================================
     소수 문자열 유틸
     ============================================================ */
  function pow10(n) { return Math.pow(10, n); }
  function decimalsOf(s) { var i = s.indexOf('.'); return i < 0 ? 0 : s.length - i - 1; }
  function stripDot(s) { return s.replace('.', ''); }
  function trailingZeros(n) { var c = 0; while (n > 0 && n % 10 === 0) { n = Math.floor(n / 10); c++; } return c; }
  // intVal / 10^d 를 최소 소수 자릿수의 문자열로 (끝자리 0 제거)
  function formatDecimal(intVal, d) {
    if (d === 0) return String(intVal);
    var s = String(intVal);
    while (s.length <= d) s = '0' + s;
    var ip = s.slice(0, s.length - d);
    var fp = s.slice(s.length - d).replace(/0+$/, '');
    return fp ? ip + '.' + fp : ip;
  }
  // L자리 정수 문자열 (첫 자리는 1~9, allowZero면 나머지 자리에 0 허용)
  function randDigits(L, allowZero) {
    var s = String(randInt(1, 9));
    for (var i = 1; i < L; i++) s += String(allowZero ? randInt(0, 9) : randInt(1, 9));
    return s;
  }
  // need의 배수 중 [lo, hi] 범위이고 조건(0 포함 여부)에 맞는 수 하나
  //   opts.wantZero         : 0이 들어간 수만
  //   opts.noTrailingZero   : 끝자리 0 금지 (소수 자릿수가 줄어드는 몫 배제)
  //   opts.allowTrailingZero: 끝자리 0 허용 (정수 몫의 끝 0 자리)
  function randMultiple(need, lo, hi, opts) {
    opts = opts || {};
    var wantZero = !!opts.wantZero;
    var kmin = Math.ceil(lo / need), kmax = Math.floor(hi / need);
    if (kmin > kmax) return null;
    if (need % 10 === 0) {
      /* 모든 배수의 끝자리가 0 → 0 없이 만들 수 없고, 끝자리 0 금지면 불가 */
      if (!wantZero || !opts.allowTrailingZero || opts.noTrailingZero) return null;
    }
    var tries = wantZero ? 800 : 120;
    for (var i = 0; i < tries; i++) {
      var k = randInt(kmin, kmax);
      var q = need * k;
      var s = String(q);
      var hasZero = s.indexOf('0') >= 0;
      if (wantZero ? !hasZero : hasZero) continue;
      if (opts.noTrailingZero && q % 10 === 0) continue;
      return q;
    }
    return null;
  }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = randInt(0, i), t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function copySpec(sp) { return { d: sp.d, pA: sp.pA, pB: sp.pB }; } /* zero 표시를 슬롯마다 따로 두려면 복사본이어야 한다 */
  function makeSlots(base, count) {
    var arr = [];
    for (var i = 0; i < count; i++) arr.push(copySpec(base[i % base.length]));
    return shuffle(arr);
  }
  function copySlots(list) {
    return shuffle(list.map(copySpec));
  }

  /* ============================================================
     소수 나눗셈 세로셈 모델
     analyze("12.48", "1.6") → 모델 (규칙에 맞지 않으면 null)

     모델 규칙
     - 피제수 소수 최대 3자리, 제수 소수 최대 2자리
     - 몫은 소수점 아래 최대 3자리에서 나머지 없이 딱 떨어짐
     - 몫에 0이 들어갈 수 있음 (4.05, 1.08, 102, 20 등)
       · 몫의 0 자리는 풀이 줄(부분곱·뺄셈)을 쓰지 않고 zeroCols 에 기록만 한다
       · 맨 앞 정수 자리 0(0.25 등)은 원래 몫의 0만 찍고 소수 첫째 자리부터 계산
       · 소수점 아래 끝자리 0은 몫에 쓰지 않음 (최소 소수 자릿수 d로만 표현)
     - 몫의 유효 자릿수(0이 아닌 첫 자리부터 센 자릿수) 최대 4 → 풀이 단계 최대 4
     - 내려 계산하는 0의 개수 k = pB - pA + d ≥ 0, 격자 전체 열 수 ≤ 8
     ============================================================ */
  function analyze(aStr, bStr) {
    if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(aStr) || !/^(0|[1-9]\d*)(\.\d+)?$/.test(bStr)) return null;
    if (/\.\d*0$/.test(aStr) || /\.\d*0$/.test(bStr)) return null; /* 끝자리 0 표기 금지 */
    var pA = decimalsOf(aStr), pB = decimalsOf(bStr);
    if (pA > 3 || pB > 2) return null;
    var aD = stripDot(aStr), bD = stripDot(bStr);
    if (aD.length > 5 || bD.length > 3) return null;
    var Aint = parseInt(aD, 10), Bint = parseInt(bD, 10);
    if (!(Aint > 0) || !(Bint > 0)) return null;

    /* Q = A / B = (Aint * 10^pB) / (Bint * 10^pA) — 기약분수로 만든 뒤 소수점 아래 최대 3자리 확인 */
    var num = Aint * pow10(pB), den = Bint * pow10(pA);
    var g0 = gcd(num, den); num /= g0; den /= g0;
    var d = -1, Qint = 0;
    for (var t = 0; t <= 3; t++) {
      if ((num * pow10(t)) % den === 0) { d = t; Qint = num * pow10(t) / den; break; }
    }
    if (d < 0 || Qint <= 0) return null;
    var qDs = String(Qint);
    var L = qDs.length; /* 0이 아닌 첫 자리부터 센 몫의 자릿수 (중간·끝의 0 포함) */
    if (L > 4) return null;
    if (Qint < pow10(d) && L !== d) return null; /* 0.0x 처럼 소수 첫째 자리가 0인 몫은 제외 (0.xx는 허용) */

    var k = pB - pA + d; /* 소수 끝자리 아래로 내려 계산하는 0의 개수 */
    if (k < 0 || k > 4) return null;
    var X = aD + new Array(k + 1).join('0'); /* 피제수 칸에 놓이는 숫자열 (내려온 0 포함) */
    var n = X.length, divCols = bD.length, T = divCols + n;
    if (T > 8) return null;
    var s = n - L; /* 몫의 첫(0이 아닌) 자릿수가 놓이는 피제수 열 위치 */
    if (s < 0) return null;

    /* 몫 문자열: d=0이면 정수, 아니면 소수점 삽입. 0.xx 는 정수 자리 0을 앞에 붙인다 */
    var qStr, qCells;
    if (d === 0) { qStr = qDs; qCells = qDs; }
    else if (Qint < pow10(d)) { qStr = '0.' + qDs; qCells = '0' + qDs; }
    else { qStr = qDs.slice(0, L - d) + '.' + qDs.slice(L - d); qCells = qDs; }
    var qStart = n - qCells.length; /* 몫 줄 첫 칸의 피제수 열 위치 */
    if (qStart < 0) return null;

    /* 세로셈 한 단계 = 0이 아닌 몫 자릿수 하나: [부분곱 줄, 뺄셈(+내려온 수) 줄].
       몫 자리에 0이 오면 그 자리는 줄을 쓰지 않고 건너뛰고(zeroCols),
       앞 나머지 줄에 다음 자릿수(내려온 0 포함)를 이어 내려 다음 계산을 한다. */
    var steps = [], zeroCols = [], qFromStart = [], rem = 0, acc = 0, started = false;
    for (var j = 0; j < n; j++) {
      var digit = parseInt(X.charAt(j), 10);
      var cur;
      if (!started) {
        acc = acc * 10 + digit;
        if (acc < Bint) continue;
        started = true;
        cur = acc;
      } else {
        cur = rem * 10 + digit;
      }
      var qd = Math.floor(cur / Bint);
      if (qd === 0) { /* 몫 자리에 0 — 부분곱 0·뺄셈 0 줄을 쓰지 않고 건너뛴다 */
        zeroCols.push(j);
        qFromStart.push(0);
        rem = cur;
        continue;
      }
      var prod = qd * Bint;
      rem = cur - prod;
      steps.push({ j: j, qd: qd, cur: cur, prod: prod, rem: rem });
      qFromStart.push(qd);
    }
    if (!started || steps.length === 0 || steps[0].j !== s || rem !== 0) return null;
    if (qFromStart.length !== L || qFromStart.join('') !== qDs) return null;
    if (qCells.slice(0, s - qStart).replace(/0/g, '') !== '') return null; /* 몫 앞쪽 0 자리(0.xx의 정수 0)만 허용 */

    return {
      aStr: aStr, bStr: bStr, aD: aD, bD: bD, pA: pA, pB: pB,
      d: d, k: k, qint: Qint, qStr: qStr, qCells: qCells, qStart: qStart,
      L: L, n: n, divCols: divCols, T: T,
      X: X, steps: steps, zeroCols: zeroCols, zeroCount: zeroCols.length, hasZero: zeroCols.length > 0,
      s: s,
      /* 소수점 위치: 왼쪽부터 센 '숫자 칸 수' (이 값 - 1 번째 칸의 오른쪽 경계) */
      aDotOrig: pA > 0 ? aD.length - pA : -1, /* 원래 피제수 소수점 (검정) */
      bDotOrig: pB > 0 ? bD.length - pB : -1, /* 원래 제수 소수점 (검정) */
      aDotMove: pB > 0 ? n - d : -1,          /* 옮긴 피제수 소수점 (파랑): 몫 소수점과 같은 자리 */
      bDotMove: pB > 0 ? bD.length : -1,      /* 옮긴 제수 소수점 (파랑): 제수 끝자리 뒤 */
      compact: aStr + 'd' + bStr
    };
  }

  /* ============================================================
     문제 생성
     spec.zero 가 true면 몫에 0이 들어가는 문제만 만든다.
     ============================================================ */
  // 1) 소수 ÷ 자연수 — 소수 끝자리 아래 0 없이 딱 떨어짐, 몫 소수 1~2자리
  function genSd1(spec) {
    var d = spec.d; /* 1 or 2 */
    var wantZero = !!spec.zero;
    var maxTry = wantZero ? 2400 : 600;
    for (var t = 0; t < maxTry; t++) {
      var B = randInt(2, 30);
      if (B % 10 === 0) continue; /* Aint 끝자리가 0이 되기 쉬워 pA=d 조건과 충돌 */
      var L;
      if (!wantZero && Math.random() < 0.1) L = d; /* 몫 < 1 (0.xx) */
      else {
        var intDigits = (wantZero || Math.random() < 0.3) && d + 2 <= 4 ? 2 : 1;
        L = intDigits + d;
      }
      var qs = randDigits(L, wantZero);
      if (wantZero && qs.indexOf('0') < 0) continue;
      var q = parseInt(qs, 10);
      var Aint = B * q;
      if (Aint % 10 === 0) continue; /* 소수 자릿수가 줄어드는 수는 제외 (k = 0 보장) */
      if (Math.floor(Aint / pow10(d)) < 1 || Math.floor(Aint / pow10(d)) > 999) continue;
      var aStr = formatDecimal(Aint, d);
      if (stripDot(aStr).length > 5) continue;
      var prob = analyze(aStr, String(B));
      if (prob && prob.pA === d && prob.d === d && prob.k === 0 && prob.pB === 0) return prob;
    }
    return null;
  }

  // 2) 소수 ÷ 자연수 (소수 끝자리 아래 0을 내려 계산) — 몫 소수 둘째~셋째 자리
  function genSd2(spec) {
    var d = spec.d; /* 2 or 3 */
    var wantZero = !!spec.zero;
    var maxTry = wantZero ? 3000 : 800;
    for (var t = 0; t < maxTry; t++) {
      var pA = (d === 3 && Math.random() < 0.45) ? 2 : 1;
      var B = randInt(2, 30);
      var E1 = d - pA; /* 피제수 끝자리 아래로 내려 계산해야 하는 0의 개수 (1 또는 2) */
      var need = pow10(E1) / gcd(B, pow10(E1));
      if (need % 10 === 0) continue;
      var L;
      if (!wantZero && Math.random() < 0.06) L = d; /* 몫 < 1 (0.xx) */
      else {
        var intDigits = (d === 2 && Math.random() < (wantZero ? 0.4 : 0.3)) ? 2 : 1;
        L = intDigits + d;
      }
      if (L > 4) continue;
      var q = randMultiple(need, pow10(L - 1), pow10(L) - 1, { wantZero: wantZero, noTrailingZero: true });
      if (!q) continue;
      var Aint = B * q;
      if (trailingZeros(Aint) !== E1) continue; /* 피제수의 소수 자릿수가 정확히 pA */
      if (Math.floor(Aint / pow10(d)) < 1 || Math.floor(Aint / pow10(d)) > 999) continue;
      var aStr = formatDecimal(Aint, d);
      if (stripDot(aStr).length > 5) continue;
      var prob = analyze(aStr, String(B));
      if (prob && prob.pA === pA && prob.d === d && prob.k >= 1 && prob.pB === 0) return prob;
    }
    return null;
  }

  // 3) 자릿수가 다른 두 소수의 나눗셈 (소수 ÷ 소수, 피제수·제수 소수 자릿수가 서로 다름)
  function genSd3(spec) {
    var pB = spec.pB, pA = spec.pA;
    var wantZero = !!spec.zero;
    var allowed = { '2,1': [1, 2, 3], '3,2': [1], '1,2': [0, 1, 2], '3,1': [2, 3] }[pA + ',' + pB] || [1];
    var maxTry = wantZero ? 4000 : 800;
    for (var t = 0; t < maxTry; t++) {
      var d = spec.d;
      if (t > 120 || allowed.indexOf(d) < 0) d = allowed[randInt(0, allowed.length - 1)];
      var bLen = pB + 1; /* 정수 한 자리 + 소수 pB자리 (예: 1.6, 0.77) */
      var bDigits = String(randInt(0, 9));
      for (var i = 0; i < pB; i++) bDigits += String(randInt(0, 9));
      if (bDigits.charAt(bLen - 1) === '0') continue; /* 제수 끝자리 0 금지 */
      var Bint = parseInt(bDigits, 10);
      if (Bint < 2) continue;
      var bStr = bDigits.slice(0, bLen - pB) + '.' + bDigits.slice(bLen - pB);
      var tzTarget = pB + d - pA; /* Aint = Bint * qint 가 가져야 할 끝자리 0의 개수 */
      if (tzTarget < 0 || tzTarget > 4) continue;
      var need = pow10(tzTarget) / gcd(Bint, pow10(tzTarget));
      if (need % 10 === 0) continue;
      var L;
      if (!wantZero && d >= 1 && Math.random() < 0.08) L = d; /* 몫 < 1 */
      else {
        var maxInt = 4 - d;
        if (maxInt < 1) continue;
        var intDigits = (maxInt >= 2 && (wantZero || Math.random() < 0.3)) ? 2 : 1;
        L = intDigits + d;
      }
      if (L > 4) continue;
      var q = randMultiple(need, pow10(L - 1), pow10(L) - 1, { wantZero: wantZero, noTrailingZero: d > 0, allowTrailingZero: d === 0 });
      if (!q) continue;
      var Aint = Bint * q;
      if (trailingZeros(Aint) !== tzTarget) continue;
      var E = pB + d;
      var A = Aint / pow10(E);
      if (A < 1) continue;
      var aStr = formatDecimal(Aint, E);
      if (stripDot(aStr).length > 5) continue;
      var prob = analyze(aStr, bStr);
      if (prob && prob.pA === pA && prob.pB === pB && prob.d === d) return prob;
    }
    return null;
  }

  // 4) 자연수 ÷ 소수
  function genSd4(spec) {
    var pB = spec.pB;
    var wantZero = !!spec.zero;
    var maxTry = wantZero ? 3000 : 800;
    for (var t = 0; t < maxTry; t++) {
      var d = spec.d;
      if (t > 220 || d == null) d = randInt(0, pB === 2 ? 2 : 3);
      var bLen = pB + 1; /* 정수 한 자리 + 소수 pB자리 (예: 1.6, 0.08) */
      var bDigits = String(randInt(0, 9));
      for (var i = 0; i < pB; i++) bDigits += String(randInt(0, 9));
      if (bDigits.charAt(bLen - 1) === '0') continue;
      var Bint = parseInt(bDigits, 10);
      if (Bint < 2) continue;
      var bStr = bDigits.slice(0, bLen - pB) + '.' + bDigits.slice(bLen - pB);
      var E = pB + d; /* Aint = Bint * qint 는 10^E 의 배수여야 자연수가 됨 */
      var need = pow10(E) / gcd(Bint, pow10(E));
      if (need % 10 === 0) continue;
      var intDigits = (Math.random() < 0.3 && 2 + d <= 4) ? 2 : 1;
      if (wantZero && 2 + d <= 4) intDigits = 2;
      var L = intDigits + d;
      if (L > 4) continue;
      var q = randMultiple(need, pow10(L - 1), pow10(L) - 1, { wantZero: wantZero, noTrailingZero: d > 0, allowTrailingZero: d === 0 });
      if (!q) continue;
      var Aint = Bint * q;
      if (Aint % pow10(E) !== 0) continue;
      var A = Aint / pow10(E);
      if (A < 1 || A > 999) continue;
      var aStr = String(A);
      if (bLen + aStr.length + E > 8) continue;
      var prob = analyze(aStr, bStr);
      if (prob && prob.pA === 0 && prob.pB === pB && prob.d === d && prob.qint >= pow10(d)) return prob;
    }
    return null;
  }

  var SD3_SLOTS = [
    { pA: 2, pB: 1, d: 1 }, { pA: 2, pB: 1, d: 2 }, { pA: 2, pB: 1, d: 3 },
    { pA: 3, pB: 2, d: 1 }, { pA: 1, pB: 2, d: 0 }, { pA: 1, pB: 2, d: 1 },
    { pA: 1, pB: 2, d: 2 }, { pA: 3, pB: 1, d: 2 }, { pA: 3, pB: 1, d: 3 },
    { pA: 2, pB: 1, d: 1 }, { pA: 3, pB: 2, d: 1 }, { pA: 2, pB: 1, d: 2 }
  ];
  var SD4_SLOTS = [
    { pB: 1, d: 0 }, { pB: 2, d: 0 }, { pB: 1, d: 1 }, { pB: 2, d: 1 },
    { pB: 1, d: 2 }, { pB: 2, d: 2 }, { pB: 1, d: 0 }, { pB: 2, d: 0 },
    { pB: 1, d: 1 }, { pB: 2, d: 1 }, { pB: 1, d: 2 }, { pB: 1, d: 3 }
  ];

  /* 몫에 0이 들어가는 문제가 1장(12문제)에 2~4문제 섞이도록 zero 슬롯을 고른다 */
  function assignZeroSlots(slots, count, feasible) {
    var idx = [];
    for (var i = 0; i < slots.length; i++) if (feasible(slots[i])) idx.push(i);
    idx = shuffle(idx);
    var n = Math.min(count, idx.length);
    for (var j = 0; j < n; j++) slots[idx[j]].zero = true;
    return n;
  }
  function zeroCountFor(typeKey) {
    if (typeKey === 'sd4') return randInt(2, 3); /* 자연수÷소수는 정수 몫의 끝 0 자리(d=0) 슬롯에만 */
    return randInt(2, 4);
  }
  function zeroFeasible(typeKey, sp) {
    if (typeKey === 'sd4') return sp.d === 0;
    if (typeKey === 'sd3') return !(sp.pA === 1 && sp.pB === 2 && sp.d === 2); /* 이 조합은 0 포함 몫이 나오지 않음 */
    return true;
  }

  function generateDdivPage(typeKey) {
    var need = TYPES[typeKey].count;
    var slots, gen;
    if (typeKey === 'sd1') { slots = makeSlots([{ d: 1 }, { d: 2 }], need); gen = genSd1; }
    else if (typeKey === 'sd2') { slots = makeSlots([{ d: 3 }, { d: 2 }], need); gen = genSd2; } /* 6문제는 소수 셋째 자리 */
    else if (typeKey === 'sd3') { slots = copySlots(SD3_SLOTS); gen = genSd3; }
    else { slots = copySlots(SD4_SLOTS); gen = genSd4; }
    assignZeroSlots(slots, zeroCountFor(typeKey), function (sp) { return zeroFeasible(typeKey, sp); });

    var out = [], used = {}, guard = 0, miss = 0, slotMiss = 0;
    while (out.length < need && guard < 60000) {
      guard++;
      var slot = slots[out.length % slots.length];
      var p = gen({ d: slot.d, pA: slot.pA, pB: slot.pB, zero: !!slot.zero });
      if (!p) {
        miss++; slotMiss++;
        if (slot.zero && slotMiss >= 5) { slot.zero = false; slotMiss = 0; } /* 0 문제가 계속 안 나오면 일반 문제로 대체 */
        if (miss > 15000) break;
        continue;
      }
      if (slot.zero && !p.hasZero) continue;
      if (used[p.compact]) continue;
      used[p.compact] = true;
      out.push(p);
      slotMiss = 0;
    }
    return out;
  }

  /* ============================================================
     세로셈 점선 격자 DOM
     격자 열: [제수 자릿수 | 피제수 자릿수(내려온 0 포함)] = prob.T
     행: 몫 줄 → 제수·피제수 줄 → 0이 아닌 몫 자리(step)마다 부분곱 줄 + 뺄셈 줄
       · 몫의 0 자리(zeroCols)는 줄을 쓰지 않는다
       · 뺄셈 줄에는 직전 나머지 뒤에 다음 0이 아닌 몫 자리까지 내려온 자릿수를
         열 위치 그대로 이어 붙인다 (예: 16.2÷4의 「20」, 306÷3의 「06」)
       · 마지막 뺄셈 줄: 끝에 남은 내려온 0들, 없으면 나머지 0
     ============================================================ */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function makeBracketSvg() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'vd-brk');
    svg.setAttribute('viewBox', '0 0 10 30');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M 1 1 Q 10 15 1 29');
    svg.appendChild(p);
    return svg;
  }
  function dotEl(kind) { /* given: 검정(문제), q: 빨강(몫 소수점), mv: 파랑(옮긴 소수점) */
    var cls = 'vd-dot' + (kind === 'q' ? ' qd ans ans-red' : kind === 'mv' ? ' mv ans ans-blue' : '');
    return el('span', cls);
  }
  function vcell(extra) { return el('span', 'vd-c' + (extra ? ' ' + extra : '')); }

  function buildDGrid(prob) {
    var v = el('div', 'vdec');
    v.style.setProperty('--cols', prob.T);
    var T = prob.T, divCols = prob.divCols, n = prob.n;

    /* 0) 몫 줄 */
    var qrow = el('div', 'vd-row vd-qrow');
    for (var c = 0; c < T; c++) {
      var qc = vcell();
      if (c >= divCols) {
        var k = c - divCols;
        var qi = k - prob.qStart;
        if (qi >= 0 && qi < prob.qCells.length) {
          qc.appendChild(el('span', 'ans ans-red', prob.qCells.charAt(qi)));
        }
        if (prob.d > 0 && k === prob.n - prob.d - 1) qc.appendChild(dotEl('q'));
      }
      qrow.appendChild(qc);
    }
    v.appendChild(qrow);

    /* 1) 제수 + 피제수 줄 */
    var mrow = el('div', 'vd-row vd-mrow');
    for (var i = 0; i < divCols; i++) {
      var dc = vcell('vd-given');
      dc.appendChild(document.createTextNode(prob.bD.charAt(i)));
      if (prob.bDotOrig > 0 && i === prob.bDotOrig - 1) dc.appendChild(dotEl('given'));
      if (i === divCols - 1) {
        if (prob.bDotMove > 0) dc.appendChild(dotEl('mv'));
        dc.appendChild(makeBracketSvg());
      }
      mrow.appendChild(dc);
    }
    for (var k2 = 0; k2 < n; k2++) {
      var mc = vcell('vd-given vd-dd');
      if (k2 < prob.aD.length) mc.appendChild(document.createTextNode(prob.aD.charAt(k2)));
      else mc.appendChild(el('span', 'ans ans-blue', '0')); /* 소수 끝자리 아래로 내려온 0 */
      if (prob.aDotOrig > 0 && k2 === prob.aDotOrig - 1) mc.appendChild(dotEl('given'));
      if (prob.aDotMove > 0 && k2 === prob.aDotMove - 1) mc.appendChild(dotEl('mv'));
      mc.appendChild(el('span', 'vd-bar'));
      mrow.appendChild(mc);
    }
    v.appendChild(mrow);

    /* 2) 풀이 줄 — 0이 아닌 몫 자리(step)마다 [부분곱 줄, 뺄셈 줄] */
    var st = prob.steps;
    var rows = [];
    for (var t = 0; t < st.length; t++) {
      var step = st[t];
      /* 부분곱 줄 */
      var prow = [];
      for (var c2 = 0; c2 < T; c2++) prow.push(vcell());
      var prodStr = String(step.prod);
      var pStart = step.j - prodStr.length + 1;
      for (var pi = 0; pi < prodStr.length; pi++) {
        var pc = prow[divCols + pStart + pi];
        pc.appendChild(el('span', 'ans ans-blue', prodStr.charAt(pi)));
        pc.appendChild(el('span', 'vd-sub ans ans-blue'));
      }
      rows.push(prow);

      /* 뺄셈(+내려온 자릿수) 줄 */
      var isLast = (t === st.length - 1);
      var drow = [];
      for (var c3 = 0; c3 < T; c3++) drow.push(vcell());
      var diffStr, dEnd;
      if (!isLast) {
        var next = st[t + 1];
        dEnd = next.j;
        /* 직전 나머지(0이면 생략) 뒤에 다음 0이 아닌 몫 자리까지 내려온 자릿수를 열 그대로 붙인다 */
        diffStr = (step.rem > 0 ? String(step.rem) : '') + prob.X.substring(step.j + 1, next.j + 1);
      } else {
        dEnd = n - 1;
        /* 마지막 줄: 몫 끝의 0 자리로 내려온 0들(없으면 최종 나머지 0) */
        var tail = prob.X.substring(step.j + 1);
        diffStr = tail.length ? tail : '0';
      }
      var dStart = dEnd - diffStr.length + 1;
      for (var di = 0; di < diffStr.length; di++) {
        drow[divCols + dStart + di].appendChild(el('span', 'ans ans-blue', diffStr.charAt(di)));
      }
      rows.push(drow);
    }
    for (var r = 0; r < rows.length; r++) {
      var wr = el('div', 'vd-row vd-wrow' + (r === 0 ? ' vd-first' : ''));
      for (var ci = 0; ci < rows[r].length; ci++) wr.appendChild(rows[r][ci]);
      v.appendChild(wr);
    }
    return v;
  }

  function buildDdivProblem(prob, index) {
    var wrap = el('div', 'prob ddiv-prob');
    wrap.appendChild(el('span', 'pnum', index + 1));
    wrap.appendChild(buildDGrid(prob));
    return wrap;
  }
  function buildDdivAnswer(prob, card) {
    card.classList.add('ddiv-card');
    card.appendChild(buildDGrid(prob));
    card.appendChild(el('div', 'answer-eq', prob.aStr + ' ÷ ' + prob.bStr + ' = ' + prob.qStr));
  }

  /* ---------------- 정답 URL 직렬화/파싱 ---------------- */
  function serializeDdiv(prob) { return prob.compact; } /* 예: "12.48d1.6" */
  function parseDdivItem(s) {
    var m = /^(\d+(?:\.\d+)?)d(\d+(?:\.\d+)?)$/.exec(s);
    if (!m) return null;
    return analyze(m[1], m[2]);
  }

  /* ---------------- 범례 ---------------- */
  function legendCommon(legend) {
    legend.appendChild(document.createTextNode('격자 안 '));
    legend.appendChild(el('b', 'blue', '파란색 = 중간 풀이(부분곱·뺄셈·내려온 0)'));
    legend.appendChild(document.createTextNode(' · '));
    legend.appendChild(el('b', 'red', '빨간색 = 최종 몫과 소수점 위치'));
  }
  function legendSd3(legend) {
    legendCommon(legend);
    legend.appendChild(document.createTextNode(' · 파란 점 = 옮긴 소수점(제수 소수 자릿수만큼 오른쪽으로)'));
  }
  function legendSd2(legend) {
    legendCommon(legend);
    legend.appendChild(document.createTextNode(' · 소수 끝자리 아래로 내려온 0은 파란색 · 몫의 0 자리는 줄을 건너뛰고 다음 자리를 이어 내림'));
  }

  PT.registerGrade({
    grade: '초6',
    units: [
      { key: 'u63', label: '3. 소수의 나눗셈', semester: '1학기', types: ['sd1', 'sd2'] },
      { key: 'u62', label: '2. 소수의 나눗셈', semester: '2학기', types: ['sd3', 'sd4'] }
    ],
    types: {
      sd1: {
        label: '1) 소수 ÷ 자연수',
        count: 12, cls: 'cols-ddiv', kind: 'ddiv', code: 'k',
        generate: generateDdivPage, build: buildDdivProblem, buildAnswer: buildDdivAnswer,
        serialize: serializeDdiv, parse: parseDdivItem, legend: legendCommon
      },
      sd2: {
        label: '2) 소수 ÷ 자연수 (소수 끝자리 아래 0을 내려 계산)',
        count: 12, cls: 'cols-ddiv', kind: 'ddiv', code: 'l',
        generate: generateDdivPage, build: buildDdivProblem, buildAnswer: buildDdivAnswer,
        serialize: serializeDdiv, parse: parseDdivItem, legend: legendSd2
      },
      sd3: {
        label: '1) 자릿수가 다른 두 소수의 나눗셈',
        count: 12, cls: 'cols-ddiv', kind: 'ddiv', code: 'n',
        generate: generateDdivPage, build: buildDdivProblem, buildAnswer: buildDdivAnswer,
        serialize: serializeDdiv, parse: parseDdivItem, legend: legendSd3
      },
      sd4: {
        label: '2) 자연수 ÷ 소수',
        count: 12, cls: 'cols-ddiv', kind: 'ddiv', code: 'o',
        generate: generateDdivPage, build: buildDdivProblem, buildAnswer: buildDdivAnswer,
        serialize: serializeDdiv, parse: parseDdivItem, legend: legendSd3
      }
    },
    testApi: {
      analyzeDecimalDivision: analyze,
      generateDdivPage: generateDdivPage,
      genSd1: genSd1, genSd2: genSd2, genSd3: genSd3, genSd4: genSd4,
      buildDGrid: buildDGrid,
      parseDdivItem: parseDdivItem
    }
  });
})();
