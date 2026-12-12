var assert = require('assert');
var C = require('../assets/js/calc.js');

function t(name, fn) {
  try { fn(); } catch (e) { throw new Error(name + ' :: ' + e.message); }
}

t('등급별 2026 재가급여 월 한도액', function () {
  assert.strictEqual(C.gradeLimit(1), 2512900);
  assert.strictEqual(C.gradeLimit(2), 2331200);
  assert.strictEqual(C.gradeLimit(3), 1528200);
  assert.strictEqual(C.gradeLimit(4), 1409700);
  assert.strictEqual(C.gradeLimit(5), 1208900);
  assert.strictEqual(C.gradeLimit('cog'), 676320);
});

t('등급 정규화', function () {
  assert.strictEqual(C.normalizeGrade('인지지원등급'), 'cog');
  assert.strictEqual(C.normalizeGrade('3'), 3);
  assert.strictEqual(C.normalizeGrade(''), 'cog');
  assert.strictEqual(C.gradeName(5), '5등급');
});

t('본인부담률 — 재가 15·9·6·0', function () {
  assert.strictEqual(C.copayRate('home', 'none'), 0.15);
  assert.strictEqual(C.copayRate('home', 'r40'), 0.09);
  assert.strictEqual(C.copayRate('home', 'r60'), 0.06);
  assert.strictEqual(C.copayRate('home', 'exempt'), 0);
});

t('본인부담률 — 시설 20·12·8·0', function () {
  assert.strictEqual(C.copayRate('facility', 'none'), 0.2);
  assert.strictEqual(C.copayRate('facility', 'r40'), 0.12);
  assert.strictEqual(C.copayRate('facility', 'r60'), 0.08);
  assert.strictEqual(C.copayRate('facility', 'exempt'), 0);
});

t('본인부담률 — 복지용구 15·9·6·0', function () {
  assert.strictEqual(C.copayRate('equipment', 'none'), 0.15);
  assert.strictEqual(C.copayRate('equipment', 'r40'), 0.09);
  assert.strictEqual(C.copayRate('equipment', 'r60'), 0.06);
  assert.strictEqual(C.copayRate('equipment', 'exempt'), 0);
});

t('재가급여 3등급 130만원 — 195,000원', function () {
  var r = C.homeBenefit({ grade: 3, reduction: 'none', used: 1300000 });
  assert.strictEqual(r.limit, 1528200);
  assert.strictEqual(r.covered, 1300000);
  assert.strictEqual(r.over, 0);
  assert.strictEqual(r.copay, 195000);
  assert.strictEqual(r.corp, 1105000);
  assert.strictEqual(r.remaining, 228200);
  assert.strictEqual(r.visits60, 51);
});

t('재가급여 한도 초과 — 초과분 전액 본인', function () {
  var r = C.homeBenefit({ grade: 1, reduction: 'none', used: 3000000 });
  assert.strictEqual(r.covered, 2512900);
  assert.strictEqual(r.over, 487100);
  assert.strictEqual(r.copay, 864030); // 376,930 + 487,100
  assert.strictEqual(r.corp, 2135970);
  assert.strictEqual(r.overFlag, true);
});

t('재가급여 면제 — 초과분만 부담', function () {
  var r = C.homeBenefit({ grade: 5, reduction: 'exempt', used: 1400000 });
  assert.strictEqual(r.copay, 191100);
  assert.strictEqual(r.copayCovered, 0);
  assert.strictEqual(r.corp, 1208900);
});

t('재가급여 10원 미만 절사', function () {
  var r = C.homeBenefit({ grade: 1, reduction: 'none', used: 1528200 });
  assert.strictEqual(r.copayCovered, 229230); // 229,230.0
  var s = C.homeBenefit({ grade: 3, reduction: 'none', used: 1111111 });
  assert.strictEqual(s.copayCovered, Math.floor(1111111 * 0.15 / 10) * 10);
});

t('재가급여 0원 입력', function () {
  var r = C.homeBenefit({ grade: 2, reduction: 'none', used: 0 });
  assert.strictEqual(r.copay, 0);
  assert.strictEqual(r.remaining, 2331200);
  assert.strictEqual(r.utilization, 0);
});

t('시설급여 2등급 요양시설 30일', function () {
  var r = C.facilityMonthly({ grade: 2, type: 'home21', days: 30, reduction: 'none', noncovered: 150000 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.daily, 86340);
  assert.strictEqual(r.benefit, 2590200);
  assert.strictEqual(r.copay, 518040);
  assert.strictEqual(r.corp, 2072160);
  assert.strictEqual(r.total, 668040);
});

t('시설급여 3등급 공동생활가정 31일', function () {
  var r = C.facilityMonthly({ grade: 3, type: 'group', days: 31 });
  assert.strictEqual(r.daily, 63800);
  assert.strictEqual(r.benefit, 1977800);
  assert.strictEqual(r.copay, 395560);
});

t('시설급여 1등급 치매전담실 — 이용 불가', function () {
  var r = C.facilityMonthly({ grade: 1, type: 'demA', days: 30 });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.daily, null);
  assert.ok(r.message.length > 0);
});

t('시설급여 감경 60% — 8%', function () {
  var r = C.facilityMonthly({ grade: 2, type: 'home21', days: 30, reduction: 'r60' });
  assert.strictEqual(r.rate, 0.08);
  assert.strictEqual(r.copay, 207210); // 2,590,200 × 8% = 207,216 → 10원 미만 절사
});

t('시설 vs 재가 비교', function () {
  var r = C.compareFacility({ grade: 2, type: 'home21', days: 30, reduction: 'none',
    noncovered: 150000, homeUsed: 2331200 });
  assert.strictEqual(r.home.copay, 349680);
  assert.strictEqual(r.facility.total, 668040);
  assert.strictEqual(r.monthlyDiff, 318360);
  assert.strictEqual(r.yearlyDiff, 3820320);
  assert.strictEqual(r.cheaper, 'home');
  assert.strictEqual(r.needsApproval, false);
});

t('3~5등급 시설은 등급판정위 승인 필요', function () {
  var r = C.compareFacility({ grade: 4, type: 'home21', days: 30 });
  assert.strictEqual(r.needsApproval, true);
  assert.strictEqual(r.facilityAllowed, true);
});

t('방문요양 2026 수가 8구간', function () {
  assert.strictEqual(C.visitFee(30).fee, 17450);
  assert.strictEqual(C.visitFee(45).fee, 17450);
  assert.strictEqual(C.visitFee(60).fee, 25320);
  assert.strictEqual(C.visitFee(90).fee, 34120);
  assert.strictEqual(C.visitFee(120).fee, 43430);
  assert.strictEqual(C.visitFee(150).fee, 50640);
  assert.strictEqual(C.visitFee(180).fee, 57020);
  assert.strictEqual(C.visitFee(210).fee, 63530);
  assert.strictEqual(C.visitFee(240).fee, 70080);
  assert.strictEqual(C.visitFee(300).fee, 70080);
  assert.strictEqual(C.visitFee(10).fee, 17450);
});

t('주야간보호 — 등급·시간 구간', function () {
  assert.strictEqual(C.dayCareFee('h8', 3), 59640);
  assert.strictEqual(C.dayCareFee('h8', 'cog'), 56360);
  assert.strictEqual(C.dayCareFee('h13', 1), 82370);
  assert.strictEqual(C.dayCareFee('h3', 5), 32490);
});

t('단기보호 — 인지지원등급 불가', function () {
  assert.strictEqual(C.shortStayFee(1), 74060);
  assert.strictEqual(C.shortStayFee('cog'), null);
});

t('조합 계산 — 3등급 예시', function () {
  var r = C.comboCost({
    grade: 3, reduction: 'none',
    visitMinutes: 60, visitCount: 20,
    bathType: 'vehicleHome', bathCount: 4,
    nursingCount: 0,
    dayHours: 'h8', dayCount: 10,
    shortCount: 0
  });
  assert.strictEqual(r.items.length, 3);
  assert.strictEqual(r.total, 1423720);
  assert.strictEqual(r.copay, 213550);
  assert.strictEqual(r.corp, 1210170);
  assert.strictEqual(r.remaining, 104480);
  assert.strictEqual(r.extraVisits, 4);
});

t('조합 계산 — 한도 초과분 전액', function () {
  var r = C.comboCost({
    grade: 1, reduction: 'none',
    visitMinutes: 240, visitCount: 30,
    dayHours: 'h13', dayCount: 10
  });
  assert.strictEqual(r.total, 2926100);
  assert.strictEqual(r.over, 413200);
  assert.strictEqual(r.copay, 790130);
});

t('조합 계산 — 인지지원등급 일반 방문요양 주의', function () {
  var r = C.comboCost({ grade: 'cog', visitMinutes: 60, visitCount: 4 });
  assert.strictEqual(r.cognitiveBlocked, true);
  var r2 = C.comboCost({ grade: 'cog', visitMinutes: 240, visitCount: 4 });
  assert.strictEqual(r2.cognitiveBlocked, false);
});

t('조합 계산 — 항목 없음', function () {
  var r = C.comboCost({ grade: 2 });
  assert.strictEqual(r.total, 0);
  assert.strictEqual(r.items.length, 0);
});

t('복지용구 연 한도 — 예시', function () {
  var r = C.equipmentBenefit({ reduction: 'none', used: 700000, planned: 950000 });
  assert.strictEqual(r.limit, 1600000);
  assert.strictEqual(r.remaining, 900000);
  assert.strictEqual(r.covered, 900000);
  assert.strictEqual(r.over, 50000);
  assert.strictEqual(r.copay, 185000);
  assert.strictEqual(r.corp, 765000);
});

t('복지용구 — 한도 초과 사용', function () {
  var r = C.equipmentBenefit({ reduction: 'none', used: 1700000, planned: 100000 });
  assert.strictEqual(r.used, 1600000);
  assert.strictEqual(r.remaining, 0);
  assert.strictEqual(r.covered, 0);
  assert.strictEqual(r.over, 100000);
  assert.strictEqual(r.copay, 100000);
});

t('복지용구 — 면제 대상', function () {
  var r = C.equipmentBenefit({ reduction: 'exempt', used: 0, planned: 1600000 });
  assert.strictEqual(r.copay, 0);
  assert.strictEqual(r.corp, 1600000);
});

t('시설 옵션 — 등급별 이용 가능 여부', function () {
  var opts1 = C.facilityOptions(1);
  var demA = null;
  for (var i = 0; i < opts1.length; i++) { if (opts1[i].key === 'demA') { demA = opts1[i]; } }
  assert.strictEqual(demA.daily, null);
  var opts2 = C.facilityOptions(2);
  var demA2 = null;
  for (var j = 0; j < opts2.length; j++) { if (opts2[j].key === 'demA') { demA2 = opts2[j]; } }
  assert.strictEqual(demA2.daily, 96950);
});

t('표기 도구', function () {
  assert.strictEqual(C.won(2512900), '2,512,900원');
  assert.strictEqual(C.comma(0), '0');
  assert.strictEqual(C.pct(0.15), '15%');
  assert.strictEqual(C.manwon(3820320), '382만원');
});
