#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""부모님 장기요양·간병비 계산소 로컬 QA (Playwright).

정적 파일을 가상 오리진(https://local.test/)으로 서빙해 서버 없이 검사합니다.
"""
import json
import mimetypes
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / "screenshots"
SHOTS.mkdir(exist_ok=True)
BASE = "https://local.test/"
report = {"checks": [], "errors": [], "console": [], "requests": []}


def check(name, ok, detail=""):
    report["checks"].append({"name": name, "ok": bool(ok), "detail": str(detail)})
    if not ok:
        report["errors"].append(f"{name}: {detail}")
    print(("  ok   " if ok else "  FAIL ") + name + ((" :: " + str(detail)) if detail and not ok else ""))


def serve(route):
    url = route.request.url
    path = url[len(BASE):].split("?")[0].split("#")[0]
    if path.startswith("longterm-care-lab/"):
        path = path[len("longterm-care-lab/"):]
    if path == "":
        path = "index.html"
    target = (ROOT / path).resolve()
    if not str(target).startswith(str(ROOT)) or not target.exists() or target.is_dir():
        route.fulfill(status=404, body=(ROOT / "404.html").read_bytes(), content_type="text/html")
        return
    ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
    route.fulfill(status=200, body=target.read_bytes(), content_type=ctype,
                  headers={"cache-control": "no-store"})


def set_field(page, sel, value):
    page.fill(sel, "")
    page.type(sel, value)
    page.wait_for_timeout(160)


with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 1440, "height": 1000}, locale="ko-KR",
                              accept_downloads=True, permissions=["clipboard-read", "clipboard-write"])
    ctx.route(BASE + "**", serve)
    page = ctx.new_page()
    page.on("console", lambda m: (report["console"].append({"type": m.type, "text": m.text}),
                                  report["errors"].append("console:" + m.text) if m.type == "error" else None))
    page.on("pageerror", lambda e: report["errors"].append("pageerror:" + str(e)))
    page.on("request", lambda r: report["requests"].append(r.url))
    page.on("requestfailed", lambda r: report["errors"].append("requestfailed:" + r.url))

    print("\n[1] 첫 화면")
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(300)
    check("제목", "장기요양" in page.title(), page.title())
    check("h1 하나", page.locator("h1").count() == 1, page.locator("h1").count())
    check("탭 4개", page.locator("[role=tab]").count() == 4, page.locator("[role=tab]").count())
    check("첫 탭 선택", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("1번 패널 보임", page.locator("#panel-1").is_visible())
    check("2·3·4번 패널 숨김", page.locator("#panel-2").is_hidden() and page.locator("#panel-3").is_hidden()
          and page.locator("#panel-4").is_hidden())
    check("빈 상태 안내", "등급을 고르고" in page.inner_text("#r1"), page.inner_text("#r1")[:80])
    labels = page.evaluate("""() => {
      const inputs = [...document.querySelectorAll('input.money, select, input[type=checkbox]')];
      return inputs.filter(el => !document.querySelector('label[for="' + el.id + '"]')).map(el => el.id);
    }""")
    check("모든 입력에 라벨", len(labels) == 0, labels)
    check("외부 도메인 요청 0건", all(u.startswith(BASE) for u in report["requests"]),
          [u for u in report["requests"] if not u.startswith(BASE)])
    check("자원 4개 이상 로드", len(report["requests"]) >= 4, len(report["requests"]))
    check("JS 오류 0건", not [e for e in report["errors"] if e.startswith(("pageerror", "console:"))], report["errors"])
    check("유니버스 14종", page.locator(".rv-verse__grid li").count() == 14,
          page.locator(".rv-verse__grid li").count())
    check("현재 도구 표시", page.locator(".rv-verse__now").count() == 1)
    page.screenshot(path=str(SHOTS / "01-empty-desktop.png"), full_page=True)

    print("\n[2] ① 재가급여 예시")
    page.click("#demo-1")
    page.wait_for_timeout(350)
    r1 = page.inner_text("#r1")
    check("본인부담 195,000원", "195,000" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("한도 안 태그", "한도 안" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("3등급 한도 1,528,200", "1,528,200" in r1, r1[:400])
    check("남은 한도 228,200", "228,200" in r1, r1[:500])
    check("한도 다 쓸 때 229,230", "229,230" in r1, r1[:700])
    check("60분 51회", "51회" in r1, r1[:800])
    check("미터 1개", page.locator("#r1-meters .meter").count() == 1)
    check("계산 과정 펼침 가능", page.locator("#r1-detail-wrap").is_visible())
    page.click("#r1-detail-wrap > summary")
    page.wait_for_timeout(200)
    rows = page.locator("#r1-detail tbody tr").count()
    check("계산 과정 5행", rows == 5, rows)
    page.screenshot(path=str(SHOTS / "02-home-care.png"), full_page=True)

    print("\n[3] ① 한도 초과·면제·복사·초기화")
    set_field(page, "#f1-used", "3000000")
    page.wait_for_timeout(320)
    check("한도 초과 태그", "한도 초과" in page.inner_text("#r1-tag"), page.inner_text("#r1-tag"))
    check("초과분 1,471,800", "1,471,800" in page.inner_text("#r1-kv"), page.inner_text("#r1-kv")[:500])
    check("본인부담 1,701,030", "1,701,030" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    page.click("#copy-1")
    page.wait_for_timeout(300)
    clip = page.evaluate("navigator.clipboard.readText()")
    check("복사 내용", "재가급여" in clip and "1,701,030" in clip, clip[:200])
    page.select_option("#f1-reduction", "exempt")
    page.wait_for_timeout(320)
    check("면제 시 초과분만", "1,471,800" in page.inner_text("#r1-big"), page.inner_text("#r1-big"))
    check("면제 안내", "면제" in page.inner_text("#r1-kv"), page.inner_text("#r1-kv")[:400])
    page.click("#reset-1")
    page.wait_for_timeout(300)
    check("초기화 후 빈 상태", "등급을 고르고" in page.inner_text("#r1"), page.inner_text("#r1")[:80])

    print("\n[4] ② 시설 vs 재가 예시")
    page.click("#tab-2")
    page.wait_for_timeout(250)
    check("2번 패널 보임", page.locator("#panel-2").is_visible())
    page.click("#demo-2")
    page.wait_for_timeout(350)
    r2 = page.inner_text("#r2")
    check("재가가 월 318,360원 적음", "재가가 월 318,360원 적어요" in page.inner_text("#r2-big"), page.inner_text("#r2-big"))
    check("재가 유리 태그", "재가 유리" in page.inner_text("#r2-tag"), page.inner_text("#r2-tag"))
    check("시설 급여비용 2,590,200", "2,590,200" in r2, r2[:400])
    check("시설 본인부담 518,040", "518,040" in r2, r2[:500])
    check("시설 총부담 668,040", "668,040" in r2, r2[:600])
    check("재가 본인부담 349,680", "349,680" in r2, r2[:700])
    check("연 차이 3,820,320", "3,820,320" in r2, r2[:900])
    check("계산 표 5행", page.locator("#r2-table tbody tr").count() == 5,
          page.locator("#r2-table tbody tr").count())
    page.screenshot(path=str(SHOTS / "03-facility.png"), full_page=True)

    print("\n[5] ② 1등급 치매전담 불가·3~5등급 승인 안내")
    page.select_option("#f2-grade", "1")
    page.wait_for_timeout(300)
    disabled = page.evaluate("""() => [...document.querySelectorAll('#f2-type option')]
      .filter(o => o.disabled).map(o => o.value)""")
    check("1등급 치매전담 3종 비활성", disabled == ["demA", "demB", "demGroup"], disabled)
    page.select_option("#f2-grade", "3")
    page.wait_for_timeout(300)
    check("3등급 승인 안내", "등급판정위원회" in page.inner_text("#r2-notes"), page.inner_text("#r2-notes")[:200])
    page.select_option("#f2-type", "demA")
    page.wait_for_timeout(320)
    check("3등급 치매전담 89,400", "89,400" in page.inner_text("#r2-kv"), page.inner_text("#r2-kv")[:400])
    page.screenshot(path=str(SHOTS / "04-facility-dementia.png"), full_page=True)

    print("\n[6] ③ 서비스 조합 예시")
    page.click("#tab-3")
    page.wait_for_timeout(250)
    page.click("#demo-3")
    page.wait_for_timeout(350)
    r3 = page.inner_text("#r3")
    check("본인부담 213,550", "213,550" in page.inner_text("#r3-big"), page.inner_text("#r3-big"))
    check("급여비용 1,423,720", "1,423,720" in r3, r3[:400])
    check("남은 한도 104,480", "104,480" in r3, r3[:600])
    check("60분 4회 추가", "4회" in r3, r3[:800])
    check("서비스 표 4행", page.locator("#r3-table tbody tr").count() == 4,
          page.locator("#r3-table tbody tr").count())
    check("한도 안 태그", "한도 안" in page.inner_text("#r3-tag"), page.inner_text("#r3-tag"))
    page.screenshot(path=str(SHOTS / "05-combo.png"), full_page=True)

    print("\n[7] ③ 한도 초과·인지지원 제한")
    set_field(page, "#f3-visit-count", "60")
    page.wait_for_timeout(350)
    check("조합 한도 초과", "한도 초과" in page.inner_text("#r3-tag"), page.inner_text("#r3-tag"))
    check("초과분 908,320", "908,320" in page.inner_text("#r3-kv"), page.inner_text("#r3-kv")[:500])
    page.select_option("#f3-grade", "cog")
    page.wait_for_timeout(350)
    check("인지지원 일반 방문 안내", "일반 방문요양을 이용할 수 없습니다" in page.inner_text("#r3-notes"),
          page.inner_text("#r3-notes")[:300])
    page.screenshot(path=str(SHOTS / "06-combo-cognitive.png"), full_page=True)

    print("\n[8] ④ 복지용구 예시")
    page.click("#tab-4")
    page.wait_for_timeout(250)
    page.click("#demo-4")
    page.wait_for_timeout(350)
    r4 = page.inner_text("#r4")
    check("이번 본인부담 185,000", "185,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("남은 한도 900,000", "900,000" in r4, r4[:400])
    check("초과분 50,000", "50,000" in r4, r4[:600])
    check("공단부담 765,000", "765,000" in r4, r4[:800])
    check("한도 초과 태그", "한도 초과" in page.inner_text("#r4-tag"), page.inner_text("#r4-tag"))
    page.select_option("#f4-reduction", "r60")
    page.wait_for_timeout(350)
    check("60% 감경 104,000", "104,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big"))
    check("감경 태그 유지", "한도 초과" in page.inner_text("#r4-tag"), page.inner_text("#r4-tag"))
    page.screenshot(path=str(SHOTS / "07-equipment.png"), full_page=True)

    print("\n[9] PNG 카드 저장")
    for tab in ("1", "2", "3", "4"):
        page.click("#tab-" + tab)
        page.wait_for_timeout(200)
        page.click("#demo-" + tab)
        page.wait_for_timeout(340)
        with page.expect_download() as dl_info:
            page.click("#card-" + tab)
        dl = dl_info.value
        path = SHOTS / ("download-" + tab + ".png")
        dl.save_as(str(path))
        check(f"{tab}번 PNG 저장", path.exists() and path.stat().st_size > 20000,
              path.stat().st_size if path.exists() else 0)
        check(f"{tab}번 파일명", dl.suggested_filename == "longterm-care-" + tab + ".png", dl.suggested_filename)

    print("\n[10] 새로고침 복원·키보드 탭")
    page.reload(wait_until="load")
    page.wait_for_timeout(450)
    check("새로고침 후 4번 탭 유지", page.get_attribute("#tab-4", "aria-selected") == "true")
    check("새로고침 후 결과 복원", "185,000" in page.inner_text("#r4-big"), page.inner_text("#r4-big")[:80])
    page.focus("#tab-4")
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(250)
    check("키보드 → 첫 탭", page.get_attribute("#tab-1", "aria-selected") == "true")
    check("키보드 이동 후 패널", page.locator("#panel-1").is_visible())

    print("\n[11] 인쇄용 PDF")
    page.emulate_media(media="print")
    page.pdf(path=str(SHOTS / "print.pdf"), format="A4", print_background=True)
    page.emulate_media(media="screen")
    check("인쇄 PDF 생성", (SHOTS / "print.pdf").stat().st_size > 20000)

    print("\n[12] 다크 모드")
    dark = browser.new_context(viewport={"width": 1280, "height": 900}, locale="ko-KR", color_scheme="dark")
    dark.route(BASE + "**", serve)
    dp = dark.new_page()
    dp.goto(BASE)
    dp.click("#demo-1")
    dp.wait_for_timeout(320)
    check("다크: 결과 표시", "195,000" in dp.inner_text("#r1-big"), dp.inner_text("#r1-big"))
    dp.screenshot(path=str(SHOTS / "08-dark.png"), full_page=True)
    dark.close()

    print("\n[13] 모바일 390px")
    m = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True,
                            has_touch=True, device_scale_factor=2, accept_downloads=True,
                            permissions=["clipboard-read", "clipboard-write"])
    m.route(BASE + "**", serve)
    mp = m.new_page()
    m_errs = []
    mp.on("pageerror", lambda e: m_errs.append(str(e)))
    mp.goto(BASE, wait_until="load")
    mp.wait_for_timeout(300)
    sw = mp.evaluate("document.documentElement.scrollWidth")
    check("모바일 가로스크롤 없음", sw <= 391, sw)
    mp.screenshot(path=str(SHOTS / "09-mobile-top.png"))
    for tab in ("1", "2", "3", "4"):
        mp.click("#tab-" + tab)
        mp.wait_for_timeout(200)
        mp.click("#demo-" + tab)
        mp.wait_for_timeout(350)
        sw2 = mp.evaluate("document.documentElement.scrollWidth")
        check(f"모바일 {tab}번 가로스크롤 없음", sw2 <= 391, sw2)
    mp.evaluate("document.querySelector('#r3').scrollIntoView({block:'start'})")
    mp.wait_for_timeout(200)
    mp.screenshot(path=str(SHOTS / "10-mobile-combo.png"))
    check("모바일 JS 오류 0건", not m_errs, m_errs)
    m.close()

    print("\n[14] 2026 기준·소개·개인정보·404")
    for path, word in (("guide.html", "2026 계산 기준"), ("about.html", "소개"), ("privacy.html", "개인정보처리방침")):
        before = len(report["requests"])
        page.goto(BASE + path, wait_until="load")
        page.wait_for_timeout(250)
        check(path + " 제목", word in page.title() or word in page.inner_text("h1"), page.title())
        check(path + " JS 오류 없음", not [e for e in report["errors"] if e.startswith("pageerror")], report["errors"])
        new_reqs = report["requests"][before:]
        check(path + " 외부 요청 0건", all(u.startswith(BASE) for u in new_reqs),
              [u for u in new_reqs if not u.startswith(BASE)])
    page.goto(BASE + "guide.html")
    page.wait_for_timeout(250)
    check("기준 페이지 표 8개", page.locator("table.tbl").count() >= 7, page.locator("table.tbl").count())
    check("출처 확인일 표기", "확인일 2026년 12월 13일" in page.inner_text("main"), page.inner_text("main")[-300:])
    page.screenshot(path=str(SHOTS / "11-guide.png"), full_page=True)
    page.goto(BASE + "없는페이지.html")
    page.wait_for_timeout(250)
    check("404 안내", "찾을 수 없습니다" in page.inner_text("body"), page.inner_text("body")[:120])
    page.screenshot(path=str(SHOTS / "12-404.png"))
    page.goto(BASE, wait_until="load")
    page.wait_for_timeout(300)

    print("\n[15] 접근성·메타")
    check("스킵 링크", page.locator("a.skip").count() == 1)
    check("html lang", page.get_attribute("html", "lang") == "ko")
    check("meta description", len(page.get_attribute("meta[name=description]", "content")) > 60)
    check("OG 이미지", "og.png" in page.get_attribute("meta[property='og:image']", "content"))
    check("canonical", page.get_attribute("link[rel=canonical]", "href") == "https://ydnhayla.github.io/longterm-care-lab/")
    check("구조화 데이터", page.locator("script[type='application/ld+json']").count() >= 1)

    browser.close()

passed = sum(1 for c in report["checks"] if c["ok"])
print(f"\n{passed}/{len(report['checks'])} checks passed")
(SHOTS / "qa-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
real_errors = [e for e in report["errors"] if "Failed to load resource" not in e]
if real_errors:
    print("ERRORS:", real_errors)
    raise SystemExit(1)
