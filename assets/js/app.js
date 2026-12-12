/*!
 * 부모님 장기요양·간병비 본인부담 계산소 — 화면 조작
 * 입력 → 계산 → 결과·표·요약 카드. 모든 값은 브라우저 안에서만 다룹니다.
 */
(function () {
  'use strict';

  var L = window.LongtermCare;
  var $ = function (id) { return document.getElementById(id); };
  var STORE_KEY = 'longtermCareLab.v1';
  var current = { 1: null, 2: null, 3: null, 4: null };
  var TAB = '1';

  /* ------------------------------------------------------------
     작은 도구
     ------------------------------------------------------------ */
  function toast(msg) {
    var t = $('toast');
    if (!t) { return; }
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2400);
  }

  function digitsBefore(el) {
    var raw = el.value.slice(0, el.selectionStart || 0);
    return (raw.match(/\d/g) || []).length;
  }

  function placeCaret(el, count) {
    if (document.activeElement !== el) { return; }
    var seen = 0;
    var pos = el.value.length;
    for (var i = 0; i < el.value.length; i++) {
      if (/\d/.test(el.value[i])) {
        seen++;
        if (seen === count) { pos = i + 1; break; }
      }
    }
    try { el.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
  }

  function bindMoneyInputs(root) {
    Array.prototype.forEach.call(root.querySelectorAll('input.money'), function (el) {
      el.addEventListener('input', function () {
        var caret = digitsBefore(el);
        var digits = el.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);
        el.value = digits ? L.comma(digits) : '';
        placeCaret(el, caret);
        schedule();
      });
      el.addEventListener('blur', function () { schedule(); });
    });
  }

  function readNum(id) { var el = $(id); return el ? L.num(el.value) : 0; }
  function readRaw(id) { var el = $(id); return el ? el.value : ''; }
  function readChecked(id) { var el = $(id); return !!(el && el.checked); }
  function setText(id, html) { var el = $(id); if (el) { el.innerHTML = html; } }
  function show(el, on) {
    if (!el) { return; }
    if (on) { el.removeAttribute('hidden'); } else { el.setAttribute('hidden', ''); }
  }
  function empty(el) {
    if (!el) { return; }
    el.textContent = '';
    el.className = '';
  }

  function kvRows(rows) {
    return rows.map(function (r) {
      var cls = r.cls ? ' ' + r.cls : '';
      return '<div class="kv-row' + cls + '"><dt>' + r.k + '</dt><dd>' + r.v + '</dd></div>';
    }).join('');
  }

  function adviceList(items) {
    if (!items.length) { return ''; }
    return items.map(function (it) {
      return '<li class="adv' + (it.kind ? ' ' + it.kind : '') + '">' + it.text + '</li>';
    }).join('');
  }

  function metersHtml(items) {
    return items.map(function (m) {
      var width = Math.max(0, Math.min(100, Math.round(m.ratio * 1000) / 10));
      var full = m.ratio >= 0.999 ? ' is-full' : '';
      return '<div class="meter"><div class="meter__top"><span class="meter__label">' + m.label +
        '</span><span class="meter__val">' + m.value + '</span></div>' +
        '<div class="meter__track"><span class="meter__fill' + full + '" style="width:' + width + '%"></span></div>' +
        (m.hint ? '<p class="meter__hint">' + m.hint + '</p>' : '') + '</div>';
    }).join('');
  }

  function barRows(items) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return items.map(function (i) {
      var w = Math.max(2, Math.round(i.value / max * 1000) / 10);
      return '<div class="bc-row"><span class="bc-label">' + i.label + '</span>' +
        '<span class="bc-track"><span class="bc-seg ' + i.color + '" style="width:' + w + '%"></span></span>' +
        '<p class="bc-total"><b>' + L.won(i.value) + '</b></p></div>';
    }).join('');
  }

  /* ------------------------------------------------------------
     탭
     ------------------------------------------------------------ */
  function showTab(id, focus) {
    TAB = String(id);
    ['1', '2', '3', '4'].forEach(function (n) {
      var tab = $('tab-' + n), panel = $('panel-' + n);
      var on = n === TAB;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('tabindex', on ? '0' : '-1');
      tab.classList.toggle('is-on', on);
      panel.hidden = !on;
    });
    if (focus) { $('tab-' + TAB).focus(); }
    save();
    render(TAB);
  }

  function bindTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('[role=tab]'), function (tab) {
      tab.addEventListener('click', function () { showTab(tab.getAttribute('data-tab')); });
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') { return; }
        e.preventDefault();
        var n = Number(TAB);
        if (e.key === 'ArrowRight') { n = n % 4 + 1; }
        else if (e.key === 'ArrowLeft') { n = (n + 2) % 4 + 1; }
        else if (e.key === 'Home') { n = 1; }
        else { n = 4; }
        showTab(n, true);
      });
    });
  }

  /* ------------------------------------------------------------
     저장·복원
     ------------------------------------------------------------ */
  var FIELDS = {
    1: ['f1-grade', 'f1-reduction', 'f1-used'],
    2: ['f2-grade', 'f2-type', 'f2-days', 'f2-reduction', 'f2-noncovered', 'f2-homeused'],
    3: ['f3-grade', 'f3-reduction', 'f3-visit-min', 'f3-visit-count', 'f3-bath-type',
        'f3-bath-count', 'f3-nursing-key', 'f3-nursing-count', 'f3-day-hours', 'f3-day-count',
        'f3-short-count'],
    4: ['f4-reduction', 'f4-used', 'f4-planned']
  };

  function save() {
    try {
      var data = { tab: TAB };
      Object.keys(FIELDS).forEach(function (t) {
        data[t] = FIELDS[t].map(function (id) {
          var el = $(id);
          return [id, el ? el.value : ''];
        });
      });
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) { /* 저장이 막혀도 계산은 계속 */ }
  }

  function restore() {
    var data;
    try { data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null'); } catch (e) { data = null; }
    if (!data) { return false; }
    Object.keys(FIELDS).forEach(function (t) {
      (data[t] || []).forEach(function (pair) {
        var el = $(pair[0]);
        if (el && pair[1] !== undefined && pair[1] !== '') { el.value = pair[1]; }
      });
    });
    if (data.tab) { TAB = data.tab; }
    return true;
  }

  /* ------------------------------------------------------------
     ① 재가급여 본인부담
     ------------------------------------------------------------ */
  function render1() {
    var grade = readRaw('f1-grade') || '3';
    var reduction = readRaw('f1-reduction') || 'none';
    var usedEl = $('f1-used');
    var hasInput = usedEl && usedEl.value.replace(/[^0-9]/g, '') !== '';
    var big = $('r1-big'), sub = $('r1-sub'), tag = $('r1-tag');

    if (!hasInput) {
      big.textContent = '등급을 고르고 이용액을 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r1-kv', '');
      setText('r1-notes', '');
      setText('r1-meters', '');
      show($('r1-meters'), false);
      show($('r1-detail-wrap'), false);
      show($('r1-actions'), false);
      current[1] = null;
      return;
    }

    var r = L.homeBenefit({ grade: grade, reduction: reduction, used: readNum('f1-used') });
    current[1] = r;

    big.style.fontSize = '';
    big.style.color = '';
    big.innerHTML = L.won(r.copay) + '<span class="won-unit">/ 월</span>';
    if (r.overFlag) {
      tag.textContent = '한도 초과';
      tag.className = 'res-tag warn';
      sub.textContent = r.gradeName + ' 한도 ' + L.won(r.limit) + '를 ' + L.won(r.over) +
        ' 넘겼습니다. 넘긴 금액은 전액 본인부담입니다.';
    } else if (r.rate === 0) {
      tag.textContent = '본인부담 면제';
      tag.className = 'res-tag green';
      sub.textContent = r.gradeName + ' 한도 ' + L.won(r.limit) + ' 중 ' + L.won(r.used) + ' 이용 · 공단부담 ' + L.won(r.corp);
    } else {
      tag.textContent = '한도 안';
      tag.className = 'res-tag green';
      sub.textContent = r.gradeName + ' 한도 ' + L.won(r.limit) + ' 중 ' + L.won(r.used) +
        ' 이용 · 본인부담률 ' + L.pct(r.rate);
    }

    setText('r1-meters', metersHtml([{
      label: '월 한도 사용률',
      value: L.pct(r.utilization),
      ratio: r.utilization,
      hint: '남은 한도 ' + L.won(r.remaining) + ' · 60분 방문요양 ' + r.visits60 + '회 분량'
    }]));
    show($('r1-meters'), true);

    setText('r1-kv', kvRows([
      { k: '월 한도액 (' + r.gradeName + ')', v: L.won(r.limit) },
      { k: '이번 달 이용 급여비용', v: L.won(r.used) },
      { k: '한도 초과분 (전액 본인)', v: r.over ? L.won(r.over) : '—', cls: r.over ? 'total' : 'minor' },
      { k: '본인부담률', v: L.pct(r.rate) + ' (' + L.reductionName(reduction) + ')', cls: 'minor' },
      { k: '본인부담금', v: L.won(r.copay), cls: 'em' },
      { k: '공단부담금', v: L.won(r.corp) },
      { k: '남은 한도', v: L.won(r.remaining) },
      { k: '한도를 다 쓸 때 본인부담', v: L.won(r.fullCopay), cls: 'minor' }
    ]));

    var notes = [];
    if (r.over) {
      notes.push({ kind: 'risk', text: '한도를 넘긴 ' + L.won(r.over) + '은 본인부담률과 상관없이 전액 본인이 냅니다. 다음 달로 넘겨 이용하거나 기관과 횟수를 조정하는 편이 낫습니다.' });
    }
    if (reduction === 'none') {
      notes.push({ text: '건강보험료 순위 50% 이하이거나 의료급여 수급자라면 40%·60% 감경 대상일 수 있습니다. 공단이 보내는 감경대상자 증명서와 인정서를 확인하세요.' });
    } else {
      notes.push({ kind: 'good', text: L.reductionName(reduction) + '이 적용되어 ' + L.pct(r.rate) + '만 냅니다. 감경은 공단이 매월 자격을 확인해 적용하며, 기준을 벗어나면 다음 달부터 달라질 수 있습니다.' });
    }
    notes.push({ text: '복지용구(전동침대·휠체어 등)는 이 월 한도에 포함되지 않습니다. ④번 계산기에서 연 160만원 한도를 따로 확인하세요.' });
    notes.push({ text: '급여비용 총액의 10원 미만 끝수는 절사합니다. 실제 청구서와 10원 단위에서 차이가 날 수 있습니다.' });
    setText('r1-notes', adviceList(notes));

    var detailRows = [
      ['월 한도 내 이용 금액', L.won(r.covered)],
      ['× 본인부담률 ' + L.pct(r.rate), L.won(r.copayCovered)],
      ['한도 초과분 (전액)', L.won(r.over)],
      ['본인부담금 합계', L.won(r.copay)],
      ['공단부담금', L.won(r.corp)]
    ];
    setText('r1-detail', '<tbody>' + detailRows.map(function (row) {
      return '<tr><th>' + row[0] + '</th><td class="num">' + row[1] + '</td></tr>';
    }).join('') + '</tbody>');
    show($('r1-detail-wrap'), true);
    show($('r1-actions'), true);
  }

  /* ------------------------------------------------------------
     ② 시설 vs 재가
     ------------------------------------------------------------ */
  function syncFacilityOptions() {
    var grade = readRaw('f2-grade') || '2';
    var sel = $('f2-type');
    if (!sel) { return; }
    var dementiaKeys = ['demA', 'demB', 'demGroup'];
    Array.prototype.forEach.call(sel.options, function (opt) {
      var isDementia = dementiaKeys.indexOf(opt.value) > -1;
      opt.disabled = isDementia && grade === '1';
    });
    if (grade === '1' && dementiaKeys.indexOf(sel.value) > -1) {
      sel.value = 'home21';
    }
  }

  function render2() {
    var grade = readRaw('f2-grade') || '2';
    var c = L.compareFacility({
      grade: grade,
      type: readRaw('f2-type'),
      days: readRaw('f2-days'),
      reduction: readRaw('f2-reduction'),
      noncovered: readNum('f2-noncovered'),
      homeUsed: $('f2-homeused') && $('f2-homeused').value ? readNum('f2-homeused') : ''
    });
    current[2] = c;

    var big = $('r2-big'), sub = $('r2-sub'), tag = $('r2-tag');
    var f = c.facility;

    if (!f.ok) {
      big.textContent = f.message;
      big.style.color = 'var(--warn)';
      big.style.fontSize = '24px';
      sub.textContent = '1등급은 치매전담형 시설급여 대상이 아닙니다. 일반 노인요양시설이나 공동생활가정을 선택하세요.';
      tag.textContent = '이용 불가';
      tag.className = 'res-tag warn';
      setText('r2-kv', '');
      setText('r2-meters', '');
      show($('r2-meters'), false);
      setText('r2-table', '');
      show($('r2-table-wrap'), false);
      setText('r2-notes', adviceList([{ kind: 'risk', text: '치매전담형 시설급여는 2등급과 3~5등급에 적용됩니다. 등급과 시설 유형을 다시 확인하세요.' }]));
      show($('r2-actions'), false);
      return;
    }

    big.style.color = '';
    big.style.fontSize = '';
    if (c.cheaper === 'home') {
      big.innerHTML = '재가가 월 ' + L.won(c.monthlyDiff) + ' 적어요';
      tag.textContent = '재가 유리';
      tag.className = 'res-tag green';
    } else if (c.cheaper === 'facility') {
      big.innerHTML = '시설이 월 ' + L.won(-c.monthlyDiff) + ' 적어요';
      tag.textContent = '시설 유리';
      tag.className = 'res-tag';
    } else {
      big.textContent = '월 부담이 같습니다';
      tag.textContent = '동일';
      tag.className = 'res-tag';
    }
    sub.textContent = '시설 월 총부담 ' + L.won(f.total) + ' (본인부담 ' + L.won(f.copay) +
      ' + 비급여 ' + L.won(f.noncovered) + ') vs 재가 본인부담 ' + L.won(c.home.copay);

    setText('r2-meters', metersHtml([{
      label: '재가급여 월 한도 사용률',
      value: L.pct(c.home.utilization),
      ratio: c.home.utilization,
      hint: '재가로 돌볼 때 급여비용 ' + L.won(c.homeUsed) + ' · 본인부담 ' + L.won(c.home.copay)
    }]));
    show($('r2-meters'), true);

    setText('r2-kv', kvRows([
      { k: f.typeShort + ' 1일 급여비용', v: L.won(f.daily) },
      { k: '월 급여비용 (' + f.days + '일)', v: L.won(f.benefit) },
      { k: '시설 본인부담 (' + L.pct(f.rate) + ')', v: L.won(f.copay), cls: 'em' },
      { k: '월 비급여', v: L.won(f.noncovered) },
      { k: '시설 월 총부담', v: L.won(f.total), cls: 'total' },
      { k: '재가 본인부담', v: L.won(c.home.copay) },
      { k: '월 차이 (시설 − 재가)', v: (c.monthlyDiff >= 0 ? '+' : '-') + L.won(Math.abs(c.monthlyDiff)), cls: 'minor' },
      { k: '연 차이', v: (c.yearlyDiff >= 0 ? '+' : '-') + L.won(Math.abs(c.yearlyDiff)), cls: 'minor' }
    ]));

    var tableRows = [
      { k: '1일 급여비용', v: L.won(f.daily) },
      { k: '× ' + f.days + '일', v: L.won(f.benefit) },
      { k: '× 본인부담률 ' + L.pct(f.rate), v: L.won(f.copay) },
      { k: '+ 비급여', v: L.won(f.noncovered) },
      { k: '= 월 총부담', v: L.won(f.total), cls: 'hl' }
    ];
    setText('r2-table', '<thead><tr><th>계산</th><th>금액</th></tr></thead><tbody>' + tableRows.map(function (row) {
      return '<tr' + (row.cls ? ' class="' + row.cls + '"' : '') + '><th>' + row.k + '</th><td class="num">' + row.v + '</td></tr>';
    }).join('') + '</tbody>');
    show($('r2-table-wrap'), true);

    var notes = [];
    if (c.needsApproval) {
      notes.push({ kind: 'risk', text: grade + '등급은 원칙적으로 재가급여만 이용합니다. 가족 수발이 어렵거나 주거환경이 열악한 경우 등 등급판정위원회가 시설급여가 필요하다고 인정해야 입소할 수 있습니다.' });
    } else {
      notes.push({ text: '1·2등급은 재가급여와 시설급여를 모두 이용할 수 있습니다. 어느 쪽이 유리한지는 남은 가족의 돌봄 가능 시간과 비급여를 함께 놓고 판단하세요.' });
    }
    notes.push({ text: '비급여(식사재료비·상급침실·이·미용 등)는 시설마다 다르고 감경·면제 대상자도 전액 부담합니다. 계약 전에 월 비급여 총액을 서면으로 받아 두세요.' });
    notes.push({ text: '요양병원(의료기관)에 입원하면 장기요양급여는 중단됩니다. 요양원과 요양병원은 급여 구조가 다릅니다.' });
    setText('r2-notes', adviceList(notes));
    show($('r2-actions'), true);
  }

  /* ------------------------------------------------------------
     ③ 서비스 조합
     ------------------------------------------------------------ */
  function render3() {
    var grade = readRaw('f3-grade') || '3';
    var reduction = readRaw('f3-reduction') || 'none';
    var visitMin = Number(readRaw('f3-visit-min')) || 0;
    var r = L.comboCost({
      grade: grade,
      reduction: reduction,
      visitMinutes: visitMin,
      visitCount: readNum('f3-visit-count'),
      bathType: readRaw('f3-bath-type'),
      bathCount: readNum('f3-bath-count'),
      nursingKey: readRaw('f3-nursing-key'),
      nursingCount: readNum('f3-nursing-count'),
      dayHours: readRaw('f3-day-hours'),
      dayCount: readNum('f3-day-count'),
      shortCount: readNum('f3-short-count')
    });
    current[3] = r;

    var big = $('r3-big'), sub = $('r3-sub'), tag = $('r3-tag');
    if (!r.items.length) {
      big.textContent = '이용할 서비스를 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r3-kv', '');
      setText('r3-meters', '');
      show($('r3-meters'), false);
      setText('r3-table', '');
      show($('r3-table-wrap'), false);
      setText('r3-notes', '');
      show($('r3-actions'), false);
      return;
    }

    big.style.color = '';
    big.style.fontSize = '';
    big.innerHTML = L.won(r.copay) + '<span class="won-unit">/ 월</span>';
    if (r.over > 0) {
      tag.textContent = '한도 초과';
      tag.className = 'res-tag warn';
    } else if (r.rate === 0) {
      tag.textContent = '본인부담 면제';
      tag.className = 'res-tag green';
    } else {
      tag.textContent = '한도 안';
      tag.className = 'res-tag green';
    }
    sub.textContent = r.items.length + '개 서비스 · 급여비용 합계 ' + L.won(r.total) +
      ' · 한도 ' + L.won(r.limit) + ' (' + L.pct(r.utilization) + ' 사용)';

    setText('r3-meters', metersHtml([{
      label: '월 한도 사용률',
      value: L.pct(r.utilization),
      ratio: r.utilization,
      hint: '남은 한도 ' + L.won(r.remaining) + ' · 60분 방문요양 ' + r.extraVisits + '회 추가 가능'
    }]));
    show($('r3-meters'), true);

    setText('r3-kv', kvRows([
      { k: '이용 급여비용 합계', v: L.won(r.total) },
      { k: '한도 초과분 (전액 본인)', v: r.over ? L.won(r.over) : '—', cls: r.over ? 'total' : 'minor' },
      { k: '본인부담률', v: L.pct(r.rate), cls: 'minor' },
      { k: '본인부담금', v: L.won(r.copay), cls: 'em' },
      { k: '공단부담금', v: L.won(r.corp) },
      { k: '남은 한도', v: L.won(r.remaining) }
    ]));

    setText('r3-table', '<thead><tr><th>서비스</th><th>회당</th><th>횟수</th><th>급여비용</th></tr></thead><tbody>' +
      r.items.map(function (it) {
        return '<tr><th>' + it.label + '</th><td class="num">' + L.comma(it.unit) + '원</td><td class="num">' +
          it.count + '</td><td class="num">' + L.won(it.cost) + '</td></tr>';
      }).join('') +
      '<tr class="hl"><th>합계</th><td class="num">—</td><td class="num">—</td><td class="num">' + L.won(r.total) + '</td></tr></tbody>');
    show($('r3-table-wrap'), true);

    var notes = [];
    if (r.cognitiveBlocked) {
      notes.push({ kind: 'risk', text: '인지지원등급은 일반 방문요양을 이용할 수 없습니다. 주·야간보호(치매전담실 포함), 단기보호, 종일 방문요양(240분)과 복지용구만 이용할 수 있습니다.' });
    }
    if (r.over > 0) {
      notes.push({ kind: 'risk', text: '한도를 넘긴 ' + L.won(r.over) + '은 전액 본인부담입니다. 횟수나 시간 구간을 조정하면 부담이 크게 줄어듭니다.' });
    }
    if (grade === 'cog' && readNum('f3-short-count') > 0) {
      notes.push({ kind: 'risk', text: '단기보호는 인지지원등급이 이용할 수 없어 합계에서 빠졌습니다.' });
    }
    notes.push({ text: '방문요양은 1일 3회까지, 주·야간보호는 월 15일(1일 8시간 이상) 이상 이용 시 한도를 추가 산정할 수 있는 규정이 있습니다. 실제 적용은 기관과 공단 확인이 필요합니다.' });
    notes.push({ text: '야간(22~06시)·휴일·중증·원거리 가산과 가족인 요양보호사 급여는 반영하지 않았습니다. 같은 횟수라도 가산이 붙으면 본인부담이 늘어납니다.' });
    setText('r3-notes', adviceList(notes));
    show($('r3-actions'), true);
  }

  /* ------------------------------------------------------------
     ④ 복지용구
     ------------------------------------------------------------ */
  function render4() {
    var usedEl = $('f4-used'), plannedEl = $('f4-planned');
    var hasInput = (usedEl && usedEl.value.replace(/[^0-9]/g, '') !== '') ||
      (plannedEl && plannedEl.value.replace(/[^0-9]/g, '') !== '');
    var big = $('r4-big'), sub = $('r4-sub'), tag = $('r4-tag');

    if (!hasInput) {
      big.textContent = '쓴 금액과 쓸 금액을 넣어 주세요';
      big.style.color = 'var(--ink-2)';
      big.style.fontSize = '26px';
      sub.textContent = '';
      tag.textContent = '대기 중';
      tag.className = 'res-tag';
      setText('r4-kv', '');
      setText('r4-meters', '');
      show($('r4-meters'), false);
      setText('r4-notes', '');
      show($('r4-actions'), false);
      current[4] = null;
      return;
    }

    var reduction = readRaw('f4-reduction') || 'none';
    var r = L.equipmentBenefit({ reduction: reduction, used: readNum('f4-used'), planned: readNum('f4-planned') });
    current[4] = r;

    big.style.color = '';
    big.style.fontSize = '';
    big.innerHTML = L.won(r.copay) + '<span class="won-unit">/ 이번</span>';
    if (r.over > 0) {
      tag.textContent = '한도 초과';
      tag.className = 'res-tag warn';
    } else if (r.rate === 0) {
      tag.textContent = '본인부담 면제';
      tag.className = 'res-tag green';
    } else {
      tag.textContent = '한도 안';
      tag.className = 'res-tag green';
    }
    sub.textContent = '연 한도 ' + L.won(r.limit) + ' 중 ' + L.won(Math.min(r.usedRaw, r.limit)) +
      ' 사용 · 남은 한도 ' + L.won(r.remaining);

    setText('r4-meters', metersHtml([{
      label: '연 한도 사용률',
      value: L.pct(r.utilization),
      ratio: r.utilization,
      hint: '이번 구입·대여 ' + L.won(r.planned) + ' 중 ' + L.won(r.covered) + '이 한도 안에 들어갑니다'
    }]));
    show($('r4-meters'), true);

    setText('r4-kv', kvRows([
      { k: '연 한도액', v: L.won(r.limit) },
      { k: '이미 사용한 급여비용', v: L.won(Math.min(r.usedRaw, r.limit)) },
      { k: '남은 한도', v: L.won(r.remaining) },
      { k: '이번 구입·대여 급여비용', v: L.won(r.planned) },
      { k: '한도 안에 들어간 금액', v: L.won(r.covered) },
      { k: '한도 초과분 (전액 본인)', v: r.over ? L.won(r.over) : '—', cls: r.over ? 'total' : 'minor' },
      { k: '본인부담률', v: L.pct(r.rate), cls: 'minor' },
      { k: '본인부담금', v: L.won(r.copay), cls: 'em' },
      { k: '공단부담금', v: L.won(r.corp) }
    ]));

    var notes = [];
    if (r.over > 0) {
      notes.push({ kind: 'risk', text: '한도를 넘긴 ' + L.won(r.over) + '은 전액 본인이 냅니다. 다음 적용 구간으로 미루거나 다른 품목으로 나눠 보세요.' });
    }
    if (r.usedRaw > r.limit) {
      notes.push({ kind: 'risk', text: '이미 연 한도 160만원을 넘겨 사용했습니다. 넘긴 금액은 급여로 인정되지 않습니다.' });
    }
    notes.push({ text: '160만원을 급여로 다 쓰면 일반 대상자 본인부담은 24만원, 40% 감경은 14만 4,000원, 60% 감경은 9만 6,000원입니다.' });
    notes.push({ text: '적용 구간은 최초 장기요양인정 유효기간 개시일부터 매 1년이고, 남은 한도는 다음 구간으로 넘어가지 않습니다.' });
    notes.push({ text: '시설에 입소하면 복지용구는 이용할 수 없습니다. 배송·설치·수리·소독비는 고시 가격에 포함되어 별도 청구할 수 없습니다.' });
    setText('r4-notes', adviceList(notes));
    show($('r4-actions'), true);
  }

  function render(tab) {
    tab = String(tab);
    if (tab === '1') { render1(); }
    else if (tab === '2') { render2(); }
    else if (tab === '3') { render3(); }
    else if (tab === '4') { render4(); }
  }

  var timer = null;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () {
      save();
      render(TAB);
    }, 120);
  }

  /* ------------------------------------------------------------
     결과 복사·요약 카드
     ------------------------------------------------------------ */
  function copyResult(tab) {
    var r = current[tab];
    if (!r) { toast('먼저 값을 넣어 주세요'); return; }
    var lines = [];
    if (tab === '1') {
      lines = [
        '[부모님 장기요양·간병비 계산소] 재가급여 본인부담',
        '등급: ' + r.gradeName + ' · 본인부담률 ' + L.pct(r.rate),
        '월 한도: ' + L.won(r.limit),
        '이용 급여비용: ' + L.won(r.used),
        '본인부담금: ' + L.won(r.copay),
        '공단부담금: ' + L.won(r.corp),
        '남은 한도: ' + L.won(r.remaining),
        '2026.1.1. 기준 참고용 · ydnhayla.github.io/longterm-care-lab'
      ];
    } else if (tab === '2') {
      lines = [
        '[부모님 장기요양·간병비 계산소] 시설 vs 재가',
        '등급: ' + r.facility.gradeName + ' · ' + r.facility.typeName,
        '시설 월 급여비용: ' + L.won(r.facility.benefit) + ' (' + r.facility.days + '일)',
        '시설 본인부담: ' + L.won(r.facility.copay) + ' + 비급여 ' + L.won(r.facility.noncovered),
        '시설 월 총부담: ' + L.won(r.facility.total),
        '재가 본인부담: ' + L.won(r.home.copay),
        '월 차이: ' + (r.monthlyDiff >= 0 ? '+' : '-') + L.won(Math.abs(r.monthlyDiff)),
        '2026.1.1. 기준 참고용 · ydnhayla.github.io/longterm-care-lab'
      ];
    } else if (tab === '3') {
      var items = r.items.map(function (it) {
        return it.label + ' ' + it.count + '회 ' + L.won(it.cost);
      });
      lines = [
        '[부모님 장기요양·간병비 계산소] 서비스 조합',
        '등급: ' + r.gradeName + ' · 본인부담률 ' + L.pct(r.rate)
      ].concat(items, [
        '급여비용 합계: ' + L.won(r.total),
        '본인부담금: ' + L.won(r.copay),
        '한도 초과분: ' + L.won(r.over),
        '2026.1.1. 기준 참고용 · ydnhayla.github.io/longterm-care-lab'
      ]);
    } else {
      lines = [
        '[부모님 장기요양·간병비 계산소] 복지용구 연 한도',
        '연 한도: ' + L.won(r.limit),
        '이미 사용: ' + L.won(Math.min(r.usedRaw, r.limit)),
        '남은 한도: ' + L.won(r.remaining),
        '이번 급여비용: ' + L.won(r.planned) + ' (한도 안 ' + L.won(r.covered) + ')',
        '본인부담금: ' + L.won(r.copay),
        '2026.1.1. 기준 참고용 · ydnhayla.github.io/longterm-care-lab'
      ];
    }
    var text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('결과를 복사했습니다'); },
        function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('결과를 복사했습니다'); }
    catch (e) { toast('복사가 막혔습니다. 화면에서 직접 선택해 주세요'); }
    document.body.removeChild(ta);
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    var words = String(text).split(' ');
    var line = '';
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) { ctx.fillText(line, x, y); }
    return y;
  }

  function cardTitle(tab) {
    return {
      1: ['재가급여 본인부담', '등급별 월 한도 안에서'],
      2: ['시설 vs 재가', '한 달 부담 비교'],
      3: ['방문요양·주야간보호', '이번 달 조합 계산'],
      4: ['복지용구 연 한도', '160만원 안에서']
    }[tab];
  }

  function saveCard(tab) {
    tab = String(tab);
    var r = current[tab];
    if (!r) { toast('먼저 값을 넣어 주세요'); return; }
    var canvas = $('canvas-' + tab);
    if (!canvas) { return; }
    var W = 1080, H = 1350;
    var ctx = canvas.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#f9f4e8');
    grad.addColorStop(1, '#f5efe1');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#2a585c';
    ctx.fillRect(0, 0, W, 18);
    ctx.fillStyle = '#1e2434';
    ctx.fillRect(0, 18, W, 10);
    ctx.fillStyle = '#c1913a';
    ctx.fillRect(0, 28, W, 4);

    ctx.fillStyle = '#c1913a';
    ctx.fillRect(72, 96, 16, 16);
    ctx.font = '700 26px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('LONG-TERM CARE LAB · 2026', 106, 112);

    var t = cardTitle(tab);
    ctx.fillStyle = '#1e2434';
    ctx.font = '800 58px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(t[0], 72, 206);
    ctx.fillStyle = '#2a585c';
    ctx.font = '700 38px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(t[1], 72, 262);

    var head = '';
    var big = '';
    var lines = [];
    if (tab === '1') {
      head = r.gradeName + ' · 본인부담률 ' + L.pct(r.rate);
      big = '월 ' + L.won(r.copay);
      lines = [
        ['월 한도액', L.won(r.limit)],
        ['이용 급여비용', L.won(r.used)],
        ['한도 초과분', L.won(r.over)],
        ['공단부담금', L.won(r.corp)],
        ['남은 한도', L.won(r.remaining)]
      ];
    } else if (tab === '2') {
      head = r.facility.gradeName + ' · ' + r.facility.typeShort;
      big = (r.monthlyDiff >= 0 ? '재가가 월 ' + L.won(r.monthlyDiff) + ' 적음' : '시설이 월 ' + L.won(-r.monthlyDiff) + ' 적음');
      lines = [
        ['시설 월 급여비용', L.won(r.facility.benefit)],
        ['시설 본인부담', L.won(r.facility.copay)],
        ['월 비급여', L.won(r.facility.noncovered)],
        ['시설 월 총부담', L.won(r.facility.total)],
        ['재가 본인부담', L.won(r.home.copay)]
      ];
    } else if (tab === '3') {
      head = r.gradeName + ' · 서비스 ' + r.items.length + '종 · 한도 ' + L.pct(r.utilization);
      big = '월 ' + L.won(r.copay);
      lines = r.items.map(function (it) {
        return [it.label + ' ' + it.count + '회', L.won(it.cost)];
      }).slice(0, 5).concat([
        ['급여비용 합계', L.won(r.total)],
        ['한도 초과분', L.won(r.over)]
      ]).slice(0, 5);
    } else {
      head = '연 한도 ' + L.won(r.limit) + ' 중 ' + L.won(r.remaining) + ' 남음';
      big = '이번 ' + L.won(r.copay);
      lines = [
        ['이미 사용', L.won(Math.min(r.usedRaw, r.limit))],
        ['이번 급여비용', L.won(r.planned)],
        ['한도 안 금액', L.won(r.covered)],
        ['한도 초과분', L.won(r.over)],
        ['공단부담금', L.won(r.corp)]
      ];
    }

    ctx.fillStyle = '#4d566c';
    ctx.font = '700 28px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText(head, 72, 336);

    ctx.fillStyle = '#2a585c';
    var bigSize = 82;
    ctx.font = '800 ' + bigSize + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    while (ctx.measureText(big).width > W - 144 && bigSize > 40) {
      bigSize -= 4;
      ctx.font = '800 ' + bigSize + 'px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    }
    ctx.fillText(big, 72, 428);

    ctx.strokeStyle = 'rgba(30,36,52,.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(72, 480);
    ctx.lineTo(W - 72, 480);
    ctx.stroke();

    var y = 540;
    lines.forEach(function (row, i) {
      ctx.fillStyle = i === lines.length - 1 ? '#1e2434' : '#4d566c';
      ctx.font = '600 30px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      ctx.fillText(row[0], 72, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = i === lines.length - 1 ? '#a83f2c' : '#1e2434';
      ctx.font = '800 32px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
      ctx.fillText(row[1], W - 72, y);
      ctx.textAlign = 'left';
      ctx.strokeStyle = 'rgba(30,36,52,.08)';
      ctx.beginPath();
      ctx.moveTo(72, y + 24);
      ctx.lineTo(W - 72, y + 24);
      ctx.stroke();
      y += 92;
    });

    ctx.fillStyle = '#fdf4e2';
    ctx.fillRect(72, y + 16, W - 144, 150);
    ctx.strokeStyle = 'rgba(193,145,58,.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(72, y + 16, W - 144, 150);
    ctx.fillStyle = '#6a4d1c';
    ctx.font = '600 24px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    wrapText(ctx, '2026년 1월 1일 시행 수가·한도액 기준의 참고용 시뮬레이션입니다. 실제 청구서와 다를 수 있고, 의료·행정·법률 자문이 아닙니다.', 96, y + 64, W - 192, 34);

    ctx.fillStyle = '#4d566c';
    ctx.font = '600 24px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('ydnhayla.github.io/longterm-care-lab', 72, H - 96);
    ctx.textAlign = 'right';
    ctx.fillText('무료 · 서버 전송 0건', W - 72, H - 96);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#6f7789';
    ctx.font = '500 21px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif';
    ctx.fillText('입력값은 브라우저 밖으로 나가지 않습니다.', 72, H - 54);

    try {
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      a.href = url;
      a.download = 'longterm-care-' + tab + '.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast('요약 카드를 저장했습니다');
    } catch (e) {
      toast('이미지를 저장하지 못했습니다');
    }
  }

  /* ------------------------------------------------------------
     초기화·예시
     ------------------------------------------------------------ */
  var DEFAULTS = {
    1: { 'f1-grade': '3', 'f1-reduction': 'none', 'f1-used': '' },
    2: { 'f2-grade': '2', 'f2-type': 'home21', 'f2-days': '30', 'f2-reduction': 'none',
         'f2-noncovered': '', 'f2-homeused': '' },
    3: { 'f3-grade': '3', 'f3-reduction': 'none', 'f3-visit-min': '60', 'f3-visit-count': '',
         'f3-bath-type': 'vehicleHome', 'f3-bath-count': '', 'f3-nursing-key': 'n2',
         'f3-nursing-count': '', 'f3-day-hours': 'h8', 'f3-day-count': '', 'f3-short-count': '' },
    4: { 'f4-reduction': 'none', 'f4-used': '', 'f4-planned': '' }
  };

  var DEMO = {
    1: { 'f1-grade': '3', 'f1-reduction': 'none', 'f1-used': 1300000 },
    2: { 'f2-grade': '2', 'f2-type': 'home21', 'f2-days': '30', 'f2-reduction': 'none',
         'f2-noncovered': 150000, 'f2-homeused': 2331200 },
    3: { 'f3-grade': '3', 'f3-reduction': 'none', 'f3-visit-min': '60', 'f3-visit-count': 20,
         'f3-bath-type': 'vehicleHome', 'f3-bath-count': 4, 'f3-nursing-key': 'n2',
         'f3-nursing-count': 0, 'f3-day-hours': 'h8', 'f3-day-count': 10, 'f3-short-count': 0 },
    4: { 'f4-reduction': 'none', 'f4-used': 700000, 'f4-planned': 950000 }
  };

  function applyValues(map) {
    Object.keys(map).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      var v = map[id];
      el.value = (v === '' || v === null || v === undefined) ? '' : (typeof v === 'number' ? L.comma(v) : v);
    });
    syncFacilityOptions();
    schedule();
  }

  function bindActions() {
    ['1', '2', '3', '4'].forEach(function (n) {
      var demoBtn = $('demo-' + n), resetBtn = $('reset-' + n), printBtn = $('print-' + n);
      var copyBtn = $('copy-' + n), cardBtn = $('card-' + n);
      if (demoBtn) { demoBtn.addEventListener('click', function () { applyValues(DEMO[n]); toast('예시 값을 넣었습니다'); }); }
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          applyValues(DEFAULTS[n]);
          current[n] = null;
          render(n);
          toast('입력값을 지웠습니다');
        });
      }
      if (printBtn) { printBtn.addEventListener('click', function () { window.print(); }); }
      if (copyBtn) { copyBtn.addEventListener('click', function () { copyResult(n); }); }
      if (cardBtn) { cardBtn.addEventListener('click', function () { saveCard(n); }); }
    });
  }

  /* ------------------------------------------------------------
     시작
     ------------------------------------------------------------ */
  function init() {
    if (!L) { return; }
    var had = restore();
    bindTabs();
    bindMoneyInputs(document);
    bindActions();
    Array.prototype.forEach.call(document.querySelectorAll('select'), function (el) {
      el.addEventListener('change', function () {
        if (el.id === 'f2-grade') { syncFacilityOptions(); }
        schedule();
      });
    });
    syncFacilityOptions();
    if (!had) {
      applyValues(DEFAULTS[1]);
      applyValues(DEFAULTS[2]);
      applyValues(DEFAULTS[3]);
      applyValues(DEFAULTS[4]);
    }
    showTab(TAB, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
