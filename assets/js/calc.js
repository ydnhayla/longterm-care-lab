/*!
 * 부모님 장기요양·간병비 계산소 — 계산 엔진
 * 기준: 2026년 1월 1일 시행 수가·한도액 (2026년 12월 확인)
 * 순수 함수만 두고 화면과 분리했습니다.
 *
 * 근거:
 *  - 노인장기요양보험법 제23조·제28조·제40조, 같은 법 시행령 제15조의8
 *  - 「장기요양급여 제공기준 및 급여비용 산정방법 등에 관한 고시」
 *    (보건복지부고시 제2025-247호, 2025.12.30. 발령, 2026.1.1. 시행)
 *  - 국민건강보험공단 노인장기요양보험 「월 한도액 및 급여비용」(2026.1.1. 기준)
 *  - 「복지용구 급여범위 및 급여기준 등에 관한 고시」(제2026-13호) 제3조: 연 160만원
 *  - 「장기요양 본인부담금 감경에 관한 고시」 제2조: 40%·60% 감경
 *  - 보건복지부 보도자료 「2026년도 장기요양보험료율 0.9448%」(2025.11.4.)
 *  - 「요양급여비용 심사·지급업무 처리기준」 제14조: 10원 미만 끝수 절사
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.LongtermCare = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ASOF = '2026년 1월 1일 기준';

  /* ============================================================
     2026년 기준값
     ============================================================ */
  var RATES = {
    ltcRate: 0.009448,          // 소득 대비 장기요양보험료율
    ltcFactor: 0.1314,          // 건강보험료 대비 장기요양보험료율
    homeCopay: 0.15,            // 재가급여 일반 본인부담
    facilityCopay: 0.20,        // 시설급여 일반 본인부담
    equipmentCopay: 0.15,       // 복지용구(기타재가급여) 일반 본인부담
    equipmentLimit: 1600000,    // 복지용구 연 한도액(공단부담+본인부담)
    familyAllowance: 240450,    // 특별현금급여 가족요양비(월)
    minApplyMonth: 6            // 6개월 이상 혼자 일상생활 곤란
  };

  // 등급별 재가급여(복지용구 제외) 월 한도액
  var LIMITS = {
    1: 2512900,
    2: 2331200,
    3: 1528200,
    4: 1409700,
    5: 1208900,
    cog: 676320
  };

  // 감경률: 일반 0, 40% 감경 0.4, 60% 감경 0.6, 의료급여 1호 면제 1
  var REDUCTIONS = { none: 0, r40: 0.4, r60: 0.6, exempt: 1 };

  // 등급 판정 기준(장기요양인정점수)
  var GRADES = {
    1: { name: '1등급', min: 95, max: null, note: '일상생활에서 전적으로 도움이 필요' },
    2: { name: '2등급', min: 75, max: 95, note: '상당 부분 도움이 필요' },
    3: { name: '3등급', min: 60, max: 75, note: '부분적으로 도움이 필요' },
    4: { name: '4등급', min: 51, max: 60, note: '일정 부분 도움이 필요' },
    5: { name: '5등급', min: 45, max: 51, note: '치매 환자' },
    cog: { name: '인지지원등급', min: null, max: 45, note: '치매 환자(점수 45점 미만)' }
  };

  // 방문요양 급여비용(방문당)
  var VISIT_CARE = [
    { min: 30, fee: 17450, code: '가-1' },
    { min: 60, fee: 25320, code: '가-2' },
    { min: 90, fee: 34120, code: '가-3' },
    { min: 120, fee: 43430, code: '가-4' },
    { min: 150, fee: 50640, code: '가-5' },
    { min: 180, fee: 57020, code: '가-6' },
    { min: 210, fee: 63530, code: '가-7' },
    { min: 240, fee: 70080, code: '가-8' }
  ];

  // 방문목욕 급여비용(방문당)
  var BATH = {
    vehicleIn: { fee: 88990, name: '목욕차량 이용(차량 내 목욕)' },
    vehicleHome: { fee: 80230, name: '목욕차량 이용(가정 내 목욕)' },
    noVehicle: { fee: 50100, name: '목욕차량 미이용' }
  };

  // 방문간호 급여비용(방문당)
  var NURSING = [
    { min: 15, max: 30, fee: 42880, name: '15분 이상~30분 미만' },
    { min: 30, max: 60, fee: 53770, name: '30분 이상~60분 미만' },
    { min: 60, max: null, fee: 64690, name: '60분 이상' }
  ];

  // 주·야간보호 급여비용(1일당) — 이용시간 구간 × 등급
  var DAY_CARE = [
    { key: 'h3', name: '3시간 이상~6시간 미만', fees: { 1: 41820, 2: 38720, 3: 35740, 4: 34120, 5: 32490, cog: 32490 } },
    { key: 'h6', name: '6시간 이상~8시간 미만', fees: { 1: 56060, 2: 51930, 3: 47940, 4: 46300, 5: 44650, cog: 44650 } },
    { key: 'h8', name: '8시간 이상~10시간 미만', fees: { 1: 69730, 2: 64590, 3: 59640, 4: 58010, 5: 56360, cog: 56360 } },
    { key: 'h10', name: '10시간 이상~13시간 이하', fees: { 1: 76820, 2: 71160, 3: 65750, 4: 64090, 5: 62460, cog: 56360 } },
    { key: 'h13', name: '13시간 초과', fees: { 1: 82370, 2: 76310, 3: 70500, 4: 68860, 5: 67240, cog: 56360 } }
  ];

  // 단기보호 급여비용(1일당) — 인지지원등급은 이용할 수 없습니다.
  var SHORT_STAY = { 1: 74060, 2: 68580, 3: 63350, 4: 61680, 5: 60000 };

  // 시설급여 1일당 급여비용
  var FACILITY = {
    home21: {
      name: '노인요양시설 (요양보호사 2.1명당 1명 이상)',
      short: '요양시설 2.1명 이상',
      fees: { 1: 93070, 2: 86340, 3: 81540, 4: 81540, 5: 81540 }
    },
    home21u: {
      name: '노인요양시설 (요양보호사 2.1명당 1명 미만)',
      short: '요양시설 2.1명 미만',
      fees: { 1: 88520, 2: 82120, 3: 77540, 4: 77540, 5: 77540 }
    },
    group: {
      name: '노인요양공동생활가정',
      short: '공동생활가정',
      fees: { 1: 74590, 2: 69210, 3: 63800, 4: 63800, 5: 63800 }
    },
    demA: {
      name: '노인요양시설 내 치매전담실 (가형)',
      short: '치매전담실 가형',
      fees: { 2: 96950, 3: 89400, 4: 89400, 5: 89400 }
    },
    demB: {
      name: '노인요양시설 내 치매전담실 (나형)',
      short: '치매전담실 나형',
      fees: { 2: 90160, 3: 83140, 4: 83140, 5: 83140 }
    },
    demGroup: {
      name: '치매전담형 노인요양공동생활가정',
      short: '치매전담 공동생활가정',
      fees: { 2: 85790, 3: 79100, 4: 79100, 5: 79100 }
    }
  };

  /* ============================================================
     숫자·표기 도구
     ============================================================ */
  function num(v) {
    if (typeof v === 'number') { return isFinite(v) ? v : 0; }
    if (v === null || v === undefined) { return 0; }
    var s = String(v).replace(/[^0-9.\-]/g, '');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, num(v))); }
  function round(n) { return Math.round(num(n)); }
  function floor10(n) { return Math.floor(num(n) / 10) * 10; } // 10원 미만 절사
  function comma(n) {
    var v = Math.floor(num(n));
    return String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function won(n) { return comma(n) + '원'; }
  function manwon(n) {
    var v = round(num(n));
    if (Math.abs(v) >= 100000000) { return eok(v) + '원'; }
    return comma(Math.round(v / 10000)) + '만원';
  }
  function eok(n) {
    var v = round(num(n));
    var neg = v < 0;
    v = Math.abs(v);
    var e = Math.floor(v / 100000000);
    var man = Math.floor((v % 100000000) / 10000);
    var out = '';
    if (e) { out += e + '억'; }
    if (man) { out += (out ? ' ' : '') + comma(man) + '만'; }
    if (!out) { out = comma(v); }
    return (neg ? '-' : '') + out;
  }
  function pct(x, digits) {
    var d = digits === undefined ? 1 : digits;
    return String(Math.round(num(x) * Math.pow(10, d) * 100) / Math.pow(10, d)) + '%';
  }
  function gradeLimit(grade) {
    var g = normalizeGrade(grade);
    return LIMITS[g] || 0;
  }
  function normalizeGrade(grade) {
    var g = String(grade);
    if (g === 'cog' || g === '인지' || g === '인지지원' || g === '인지지원등급') { return 'cog'; }
    var n = parseInt(g, 10);
    return (n >= 1 && n <= 5) ? n : 'cog';
  }
  function gradeName(grade) { return GRADES[normalizeGrade(grade)].name; }
  function reductionName(key) {
    return {
      none: '일반 (15%·20%)',
      r40: '40% 감경 (9%·12%)',
      r60: '60% 감경 (6%·8%)',
      exempt: '의료급여 1호 (면제)'
    }[key] || '일반';
  }
  function reductionRate(key) {
    return REDUCTIONS[key] === undefined ? 0 : REDUCTIONS[key];
  }

  /* ============================================================
     본인부담률
     ============================================================ */
  // kind: 'home' | 'facility' | 'equipment'
  function copayRate(kind, reduction) {
    var base = kind === 'facility' ? RATES.facilityCopay
      : (kind === 'equipment' ? RATES.equipmentCopay : RATES.homeCopay);
    var r = base * (1 - reductionRate(reduction));
    // 부동소수 오차 제거 (0.15 × 0.6 = 0.09)
    return Math.round(r * 10000) / 10000;
  }

  /* ============================================================
     ① 재가급여 본인부담
     ============================================================ */
  function homeBenefit(input) {
    var i = input || {};
    var grade = normalizeGrade(i.grade);
    var limit = gradeLimit(grade);
    var used = Math.max(0, num(i.used));
    var covered = Math.min(used, limit);
    var over = Math.max(0, used - limit);
    var rate = copayRate('home', i.reduction);
    var copayCovered = floor10(covered * rate);
    var copay = copayCovered + over;
    var corp = covered - copayCovered;
    return {
      grade: grade,
      gradeName: gradeName(grade),
      limit: limit,
      used: used,
      covered: covered,
      over: over,
      rate: rate,
      copay: copay,
      copayCovered: copayCovered,
      corp: corp,
      total: copay + corp,
      remaining: Math.max(0, limit - covered),
      utilization: limit ? covered / limit : 0,
      fullCopay: floor10(limit * rate),
      visits60: Math.floor(covered / 25320),
      overFlag: over > 0
    };
  }

  /* ============================================================
     ② 시설급여 · 시설 vs 재가
     ============================================================ */
  function facilityDaily(type, grade) {
    var t = FACILITY[type];
    if (!t) { return null; }
    var g = normalizeGrade(grade);
    if (t.fees[g] === undefined) { return null; }
    return t.fees[g];
  }

  function facilityMonthly(input) {
    var i = input || {};
    var grade = normalizeGrade(i.grade);
    var type = FACILITY[i.type] ? i.type : 'home21';
    var days = Math.floor(clamp(i.days === undefined ? 30 : i.days, 1, 31));
    var daily = facilityDaily(type, grade);
    if (daily === null) {
      return {
        ok: false,
        grade: grade, gradeName: gradeName(grade), type: type, typeName: FACILITY[type].name,
        days: days, daily: null, benefit: 0, copay: 0, rate: copayRate('facility', i.reduction),
        noncovered: Math.max(0, num(i.noncovered)), total: 0, message: '이 등급은 선택한 시설 유형을 이용할 수 없습니다.'
      };
    }
    var benefit = daily * days;
    var rate = copayRate('facility', i.reduction);
    var copay = floor10(benefit * rate);
    var noncovered = Math.max(0, num(i.noncovered));
    return {
      ok: true,
      grade: grade,
      gradeName: gradeName(grade),
      type: type,
      typeName: FACILITY[type].name,
      typeShort: FACILITY[type].short,
      days: days,
      daily: daily,
      benefit: benefit,
      rate: rate,
      copay: copay,
      corp: benefit - copay,
      noncovered: noncovered,
      total: copay + noncovered,
      message: ''
    };
  }

  function compareFacility(input) {
    var i = input || {};
    var grade = normalizeGrade(i.grade);
    var facility = facilityMonthly(i);
    var homeUsed = i.homeUsed === undefined || i.homeUsed === '' ? gradeLimit(grade) : Math.max(0, num(i.homeUsed));
    var home = homeBenefit({ grade: grade, reduction: i.reduction, used: homeUsed });
    var monthlyDiff = facility.ok ? facility.total - home.copay : 0;
    var eligible = grade === 1 || grade === 2 || grade === 3 || grade === 4 || grade === 5;
    var needsApproval = grade === 3 || grade === 4 || grade === 5;
    return {
      facility: facility,
      home: home,
      homeUsed: homeUsed,
      monthlyDiff: monthlyDiff,
      yearlyDiff: monthlyDiff * 12,
      facilityAllowed: eligible,
      needsApproval: needsApproval,
      cheaper: monthlyDiff > 0 ? 'home' : (monthlyDiff < 0 ? 'facility' : 'same')
    };
  }

  /* ============================================================
     ③ 방문요양·주야간보호 조합
     ============================================================ */
  function visitFee(minutes) {
    var m = Math.max(1, num(minutes));
    for (var i = 0; i < VISIT_CARE.length; i++) {
      if (m >= VISIT_CARE[i].min) { continue; }
      return VISIT_CARE[Math.max(0, i - 1)];
    }
    return VISIT_CARE[VISIT_CARE.length - 1];
  }
  function dayCareFee(hoursKey, grade) {
    var g = normalizeGrade(grade);
    for (var i = 0; i < DAY_CARE.length; i++) {
      if (DAY_CARE[i].key === hoursKey) {
        return DAY_CARE[i].fees[g] === undefined ? null : DAY_CARE[i].fees[g];
      }
    }
    return DAY_CARE[0].fees[g] === undefined ? null : DAY_CARE[0].fees[g];
  }
  function shortStayFee(grade) {
    var g = normalizeGrade(grade);
    return SHORT_STAY[g] === undefined ? null : SHORT_STAY[g];
  }

  function comboCost(input) {
    var i = input || {};
    var grade = normalizeGrade(i.grade);
    var limit = gradeLimit(grade);
    var items = [];
    var total = 0;

    var visitMinutes = num(i.visitMinutes);
    var visitCount = Math.max(0, Math.floor(num(i.visitCount)));
    if (visitMinutes > 0 && visitCount > 0) {
      var vf = visitFee(visitMinutes);
      var vCost = vf.fee * visitCount;
      items.push({ key: 'visit', label: '방문요양 ' + vf.min + '분', code: vf.code, unit: vf.fee, count: visitCount, cost: vCost });
      total += vCost;
    }

    var bathType = BATH[i.bathType] ? i.bathType : 'vehicleHome';
    var bathCount = Math.max(0, Math.floor(num(i.bathCount)));
    if (bathCount > 0) {
      var bCost = BATH[bathType].fee * bathCount;
      items.push({ key: 'bath', label: '방문목욕 (' + BATH[bathType].name + ')', code: '나', unit: BATH[bathType].fee, count: bathCount, cost: bCost });
      total += bCost;
    }

    var nursingKey = i.nursingKey === 'n1' || i.nursingKey === 'n2' || i.nursingKey === 'n3' ? i.nursingKey : 'n2';
    var nursingCount = Math.max(0, Math.floor(num(i.nursingCount)));
    if (nursingCount > 0) {
      var ni = nursingKey === 'n1' ? NURSING[0] : (nursingKey === 'n3' ? NURSING[2] : NURSING[1]);
      var nCost = ni.fee * nursingCount;
      items.push({ key: 'nursing', label: '방문간호 (' + ni.name + ')', code: '다', unit: ni.fee, count: nursingCount, cost: nCost });
      total += nCost;
    }

    var dayHours = i.dayHours || 'h8';
    var dayCount = Math.max(0, Math.floor(num(i.dayCount)));
    var dFee = dayCareFee(dayHours, grade);
    if (dayCount > 0 && dFee !== null) {
      var dName = '';
      for (var k = 0; k < DAY_CARE.length; k++) { if (DAY_CARE[k].key === dayHours) { dName = DAY_CARE[k].name; } }
      var dCost = dFee * dayCount;
      items.push({ key: 'day', label: '주·야간보호 (' + dName + ')', code: '라', unit: dFee, count: dayCount, cost: dCost });
      total += dCost;
    }

    var shortCount = Math.max(0, Math.floor(num(i.shortCount)));
    var sFee = shortStayFee(grade);
    if (shortCount > 0 && sFee !== null) {
      var sCost = sFee * shortCount;
      items.push({ key: 'short', label: '단기보호', code: '마', unit: sFee, count: shortCount, cost: sCost });
      total += sCost;
    }

    var covered = Math.min(total, limit);
    var over = Math.max(0, total - limit);
    var rate = copayRate('home', i.reduction);
    var copayCovered = floor10(covered * rate);
    var copay = copayCovered + over;
    var corp = covered - copayCovered;

    return {
      grade: grade,
      gradeName: gradeName(grade),
      limit: limit,
      items: items,
      total: total,
      covered: covered,
      over: over,
      rate: rate,
      copay: copay,
      copayCovered: copayCovered,
      corp: corp,
      remaining: Math.max(0, limit - covered),
      utilization: limit ? covered / limit : 0,
      extraVisits: Math.floor(Math.max(0, limit - covered) / 25320),
      cognitiveBlocked: grade === 'cog' && visitMinutes > 0 && visitMinutes < 240 && visitCount > 0
    };
  }

  /* ============================================================
     ④ 복지용구 연간 한도
     ============================================================ */
  function equipmentBenefit(input) {
    var i = input || {};
    var limit = RATES.equipmentLimit;
    var used = Math.max(0, num(i.used));
    var planned = Math.max(0, num(i.planned));
    var remaining = Math.max(0, limit - used);
    var covered = Math.min(planned, remaining);
    var over = Math.max(0, planned - remaining);
    var rate = copayRate('equipment', i.reduction);
    var copayCovered = floor10(covered * rate);
    var copay = copayCovered + over;
    var corp = covered - copayCovered;
    return {
      limit: limit,
      used: Math.min(used, limit),
      usedRaw: used,
      remaining: remaining,
      planned: planned,
      covered: covered,
      over: over,
      rate: rate,
      copay: copay,
      copayCovered: copayCovered,
      corp: corp,
      utilization: limit ? Math.min(used + covered, limit) / limit : 0,
      fullCopay: floor10(limit * rate)
    };
  }

  /* ============================================================
     보조 정보
     ============================================================ */
  function facilityOptions(grade) {
    return Object.keys(FACILITY).map(function (key) {
      return {
        key: key,
        name: FACILITY[key].name,
        short: FACILITY[key].short,
        daily: facilityDaily(key, grade)
      };
    });
  }

  function gradeRows() {
    return Object.keys(GRADES).map(function (key) {
      return {
        key: key,
        name: GRADES[key].name,
        min: GRADES[key].min,
        max: GRADES[key].max,
        note: GRADES[key].note,
        limit: LIMITS[key]
      };
    });
  }

  return {
    ASOF: ASOF,
    RATES: RATES,
    LIMITS: LIMITS,
    REDUCTIONS: REDUCTIONS,
    GRADES: GRADES,
    VISIT_CARE: VISIT_CARE,
    BATH: BATH,
    NURSING: NURSING,
    DAY_CARE: DAY_CARE,
    SHORT_STAY: SHORT_STAY,
    FACILITY: FACILITY,
    num: num, round: round, floor10: floor10, comma: comma, won: won,
    manwon: manwon, eok: eok, pct: pct,
    gradeLimit: gradeLimit, normalizeGrade: normalizeGrade, gradeName: gradeName,
    reductionName: reductionName, reductionRate: reductionRate, copayRate: copayRate,
    homeBenefit: homeBenefit,
    facilityDaily: facilityDaily, facilityMonthly: facilityMonthly, compareFacility: compareFacility,
    visitFee: visitFee, dayCareFee: dayCareFee, shortStayFee: shortStayFee, comboCost: comboCost,
    equipmentBenefit: equipmentBenefit,
    facilityOptions: facilityOptions, gradeRows: gradeRows
  };
});
