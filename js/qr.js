/* ============================================================
   Pure-JS QR Code generator (Model 2, Byte mode, ECC L / M)
   - supports versions 1..20
   - no external dependencies
   API:
     QR.encode(text, eclPreference) -> {version, size, ecl, mask, modules}
     QR.toSvg(qr, opts)             -> SVG string (with quiet zone)
   ============================================================ */
var QR = (function () {
  'use strict';

  // Error correction codewords per block, indexed by [ecl][version]
  var ECC_PER_BLOCK = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26]
  };
  // Number of error correction blocks, indexed by [ecl][version]
  var NUM_BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16]
  };
  var ECC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
  var MAX_VERSION = 20;

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(i + 1);
        if (c2 >= 0xDC00 && c2 <= 0xDFFF) {
          var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
          out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
          i++;
        } else {
          out.push(0xEF, 0xBF, 0xBD);
        }
      } else if (c >= 0xD800 && c <= 0xDFFF) {
        out.push(0xEF, 0xBF, 0xBD);
      } else {
        out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      }
    }
    return out;
  }

  function numRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function totalCodewords(ver) {
    return Math.floor(numRawDataModules(ver) / 8);
  }

  function eccPerBlock(ver, ecl) { return ECC_PER_BLOCK[ecl][ver]; }
  function numBlocks(ver, ecl) { return NUM_BLOCKS[ecl][ver]; }

  function dataCodewords(ver, ecl) {
    return totalCodewords(ver) - eccPerBlock(ver, ecl) * numBlocks(ver, ecl);
  }

  function charCountBits(ver) { return ver <= 9 ? 8 : 16; }

  // Maximum number of text bytes (UTF-8) that fit in byte mode
  function capacityBytes(ver, ecl) {
    var bits = dataCodewords(ver, ecl) * 8 - 4 - charCountBits(ver);
    return Math.floor(bits / 8);
  }

  function getBit(x, i) { return ((x >>> i) & 1) !== 0; }

  // ---------- Reed-Solomon over GF(256), primitive polynomial 0x11D ----------
  function rsMultiply(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xFF;
  }

  function rsDivisor(degree) {
    var result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    var root = 1;
    for (var i = 0; i < degree; i++) {
      for (var j = 0; j < degree; j++) {
        result[j] = rsMultiply(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = rsMultiply(root, 0x02);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    var result = new Array(divisor.length).fill(0);
    for (var k = 0; k < data.length; k++) {
      var factor = data[k] ^ result.shift();
      result.push(0);
      for (var i = 0; i < divisor.length; i++) {
        result[i] ^= rsMultiply(divisor[i], factor);
      }
    }
    return result;
  }

  // ---------- Bit stream & codewords ----------
  function buildDataCodewords(bytes, ver, ecl) {
    var bits = [];
    function append(val, len) {
      for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    }
    append(0x4, 4); // byte mode indicator
    append(bytes.length, charCountBits(ver));
    for (var i = 0; i < bytes.length; i++) append(bytes[i], 8);

    var capBits = dataCodewords(ver, ecl) * 8;
    // terminator (up to 4 zero bits)
    for (var t = 0; t < 4 && bits.length < capBits; t++) bits.push(0);
    // pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    var words = [];
    for (var p = 0; p < bits.length; p += 8) {
      var v = 0;
      for (var q = 0; q < 8; q++) v = (v << 1) | bits[p + q];
      words.push(v);
    }
    for (var pad = 0xEC; words.length < capBits / 8; pad ^= 0xEC ^ 0x11) {
      words.push(pad);
    }
    return words;
  }

  function addEccAndInterleave(data, ver, ecl) {
    var nb = numBlocks(ver, ecl);
    var eccLen = eccPerBlock(ver, ecl);
    var raw = totalCodewords(ver);
    var numShortBlocks = nb - (raw % nb);
    var shortBlockLen = Math.floor(raw / nb);

    var divisor = rsDivisor(eccLen);
    var blocks = [];
    var k = 0;
    for (var i = 0; i < nb; i++) {
      var dataLen = shortBlockLen - eccLen + (i < numShortBlocks ? 0 : 1);
      var dat = data.slice(k, k + dataLen);
      k += dataLen;
      var ecc = rsRemainder(dat, divisor);
      var block = dat.slice();
      if (i < numShortBlocks) block.push(0); // placeholder so all blocks align when interleaving
      for (var e = 0; e < ecc.length; e++) block.push(ecc[e]);
      blocks.push(block);
    }

    var result = [];
    for (var idx = 0; idx < blocks[0].length; idx++) {
      for (var b = 0; b < blocks.length; b++) {
        if (idx !== shortBlockLen - eccLen || b >= numShortBlocks) {
          result.push(blocks[b][idx]);
        }
      }
    }
    return result;
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var numAlign = Math.floor(ver / 7) + 2;
    var step = (ver === 32) ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
    var result = [6];
    for (var pos = ver * 4 + 10; result.length < numAlign; pos -= step) {
      result.splice(1, 0, pos);
    }
    return result;
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
    return false;
  }

  // ---------- Matrix ----------
  function buildMatrix(codewords, ver, ecl) {
    var size = ver * 4 + 17;
    var modules = [];
    var isFn = [];
    for (var y0 = 0; y0 < size; y0++) {
      modules.push(new Array(size).fill(false));
      isFn.push(new Array(size).fill(false));
    }
    function setFn(x, y, dark) {
      if (x < 0 || x >= size || y < 0 || y >= size) return;
      modules[y][x] = !!dark;
      isFn[y][x] = true;
    }

    // Timing patterns
    for (var i = 0; i < size; i++) {
      setFn(6, i, i % 2 === 0);
      setFn(i, 6, i % 2 === 0);
    }

    // Finder patterns (with separators) — drawn after timing so they overwrite it
    function drawFinder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4);
        }
      }
    }
    drawFinder(3, 3);
    drawFinder(size - 4, 3);
    drawFinder(3, size - 4);

    // Alignment patterns
    var align = alignmentPositions(ver);
    for (var ai = 0; ai < align.length; ai++) {
      for (var aj = 0; aj < align.length; aj++) {
        if ((ai === 0 && aj === 0) || (ai === 0 && aj === align.length - 1) || (ai === align.length - 1 && aj === 0)) continue;
        var ax = align[ai], ay = align[aj];
        for (var ady = -2; ady <= 2; ady++) {
          for (var adx = -2; adx <= 2; adx++) {
            setFn(ax + adx, ay + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
          }
        }
      }
    }

    // Format information (placeholder; redrawn with the final mask)
    function drawFormat(mask) {
      var data = (ECC_FORMAT_BITS[ecl] << 3) | mask;
      var rem = data;
      for (var r = 0; r < 10; r++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      for (var f = 0; f <= 5; f++) setFn(8, f, getBit(bits, f));
      setFn(8, 7, getBit(bits, 6));
      setFn(8, 8, getBit(bits, 7));
      setFn(7, 8, getBit(bits, 8));
      for (var g = 9; g < 15; g++) setFn(14 - g, 8, getBit(bits, g));
      for (var h = 0; h < 8; h++) setFn(size - 1 - h, 8, getBit(bits, h));
      for (var j = 8; j < 15; j++) setFn(8, size - 15 + j, getBit(bits, j));
      setFn(8, size - 8, true); // dark module
    }
    drawFormat(0);

    // Version information (version >= 7)
    if (ver >= 7) {
      var vrem = ver;
      for (var vr = 0; vr < 12; vr++) vrem = (vrem << 1) ^ ((vrem >>> 11) * 0x1F25);
      var vbits = (ver << 12) | vrem;
      for (var vi = 0; vi < 18; vi++) {
        var bit = getBit(vbits, vi);
        var va = size - 11 + (vi % 3);
        var vb = Math.floor(vi / 3);
        setFn(va, vb, bit);
        setFn(vb, va, bit);
      }
    }

    // Place data bits (zig-zag, right to left, skipping column 6)
    var totalBits = codewords.length * 8;
    var bitIdx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var jj = 0; jj < 2; jj++) {
          var x = right - jj;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!isFn[y][x] && bitIdx < totalBits) {
            modules[y][x] = getBit(codewords[bitIdx >>> 3], 7 - (bitIdx & 7));
            bitIdx++;
          }
        }
      }
    }

    function applyMask(mask) {
      for (var my = 0; my < size; my++) {
        for (var mx = 0; mx < size; mx++) {
          if (!isFn[my][mx] && maskBit(mask, mx, my)) modules[my][mx] = !modules[my][mx];
        }
      }
    }

    function penalty() {
      var score = 0;
      // Rule 1: runs of 5+ same modules in rows/columns
      function runScore(line) {
        var s = 0, run = 1;
        for (var i = 1; i < line.length; i++) {
          if (line[i] === line[i - 1]) {
            run++;
          } else {
            if (run >= 5) s += 3 + (run - 5);
            run = 1;
          }
        }
        if (run >= 5) s += 3 + (run - 5);
        return s;
      }
      // Rule 3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
      function finderScore(line) {
        var s = 0;
        var t = line.map(function (b) { return b ? '1' : '0'; }).join('');
        var pat1 = '10111010000';
        var pat2 = '00001011101';
        for (var i = 0; i + 11 <= t.length; i++) {
          var sub = t.substr(i, 11);
          if (sub === pat1 || sub === pat2) s += 40;
        }
        return s;
      }
      var x, y, line;
      for (y = 0; y < size; y++) {
        line = [];
        for (x = 0; x < size; x++) line.push(modules[y][x]);
        score += runScore(line) + finderScore(line);
      }
      for (x = 0; x < size; x++) {
        line = [];
        for (y = 0; y < size; y++) line.push(modules[y][x]);
        score += runScore(line) + finderScore(line);
      }
      // Rule 2: 2x2 blocks of same color
      for (y = 0; y < size - 1; y++) {
        for (x = 0; x < size - 1; x++) {
          var c = modules[y][x];
          if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
        }
      }
      // Rule 4: balance of dark and light modules
      var dark = 0;
      for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (modules[y][x]) dark++;
      var total = size * size;
      var k = Math.floor(Math.abs(dark * 100 / total - 50) / 5);
      score += k * 10;
      return score;
    }

    var bestMask = 0, bestScore = Infinity;
    for (var m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      var sc = penalty();
      if (sc < bestScore) { bestScore = sc; bestMask = m; }
      applyMask(m); // undo
    }
    applyMask(bestMask);
    drawFormat(bestMask);

    return { size: size, modules: modules, mask: bestMask };
  }

  function encode(text, eclPref) {
    var bytes = utf8Bytes(text);
    var levels = eclPref ? [eclPref] : ['M', 'L'];
    var ecl = null, ver = null;
    for (var li = 0; li < levels.length && ver === null; li++) {
      for (var v = 1; v <= MAX_VERSION; v++) {
        if (bytes.length <= capacityBytes(v, levels[li])) {
          ecl = levels[li]; ver = v; break;
        }
      }
    }
    if (ver === null) throw new Error('QR data too long (' + bytes.length + ' bytes)');
    var data = buildDataCodewords(bytes, ver, ecl);
    var codewords = addEccAndInterleave(data, ver, ecl);
    var mat = buildMatrix(codewords, ver, ecl);
    return { version: ver, size: mat.size, ecl: ecl, mask: mat.mask, modules: mat.modules, bytes: bytes.length };
  }

  // Render as SVG string with a 4-module quiet zone
  function toSvg(qr, opts) {
    opts = opts || {};
    var quiet = opts.quiet === undefined ? 4 : opts.quiet;
    var n = qr.size;
    var dim = n + quiet * 2;
    var path = [];
    for (var y = 0; y < n; y++) {
      var x = 0;
      while (x < n) {
        if (!qr.modules[y][x]) { x++; continue; }
        var start = x;
        while (x < n && qr.modules[y][x]) x++;
        path.push('M' + (start + quiet) + ' ' + (y + quiet) + 'h' + (x - start) + 'v1h-' + (x - start) + 'z');
      }
    }
    var label = opts.label || 'QR code';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" width="' + dim + '" height="' + dim +
      '" shape-rendering="crispEdges" role="img" aria-label="' + label + '">' +
      '<rect width="100%" height="100%" fill="#ffffff"/>' +
      '<path d="' + path.join('') + '" fill="#000000"/>' +
      '</svg>';
  }

  return {
    encode: encode,
    toSvg: toSvg,
    capacityBytes: capacityBytes,
    _internals: {
      utf8Bytes: utf8Bytes,
      totalCodewords: totalCodewords,
      dataCodewords: dataCodewords,
      addEccAndInterleave: addEccAndInterleave,
      buildDataCodewords: buildDataCodewords,
      alignmentPositions: alignmentPositions
    }
  };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = QR;
