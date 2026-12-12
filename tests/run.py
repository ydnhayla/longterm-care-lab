#!/usr/bin/env python3
"""의존성 없는 테스트 러너: quickjs로 calc.js와 테스트를 실행합니다."""
import pathlib
import sys
import quickjs

root = pathlib.Path(__file__).resolve().parent.parent
calc = (root / "assets/js/calc.js").read_text(encoding="utf-8")
test = (root / "tests/calc.test.js").read_text(encoding="utf-8")

test = test.replace("var assert = require('assert');", "")
test = test.replace("var C = require('../assets/js/calc.js');", "")

ctx = quickjs.Context()
ctx.add_callable("__log", lambda s: print(s))

prelude = """
var console = { log: function (s) { __log(String(s)); } };
var module = { exports: {} };
var require = function (n) { throw new Error('no module: ' + n); };
var assert = {
  strictEqual: function (a, b, m) { if (a !== b) throw new Error((m || '') + ' expected ' + b + ' got ' + a); },
  ok: function (v, m) { if (!v) throw new Error(m || 'assert.ok failed'); }
};
var fail = 0;
var count = 0;
function t(name, fn) {
  count++;
  try { fn(); __log('  ok   ' + name); }
  catch (e) { fail++; __log('  FAIL ' + name + ' :: ' + e.message); throw e; }
}
"""
ctx.eval(prelude)
ctx.eval(calc)
ctx.eval("var C = module.exports;")
try:
    ctx.eval(test)
except Exception as exc:  # noqa: BLE001
    print("\nFAILED:", exc)
    sys.exit(1)
print("\nALL PASS")
