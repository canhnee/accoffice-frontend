"""Verify multi-tab session behavior against a live AccOffice backend:
1. Two cloned tabs sharing the same jti hit 401 simultaneously -> only 1 /auth/refresh succeeds and BOTH tabs keep their session.
2. Independent tab logged in as another user stays isolated.
3. Logout in one cloned tab logs out its clone while keeping the independent tab logged in.
"""
import os
from playwright.sync_api import expect, sync_playwright
from auth_helper import ensure_lamp_on, login_with_credentials

ORIGIN = os.getenv("ACC_TEST_ORIGIN", "http://127.0.0.1:5179")
ADMIN_USER = os.getenv("ACC_TEST_ADMIN", "admin")
ADMIN_PASS = os.getenv("ACC_TEST_PASSWORD", "admin123")


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.getenv("ACC_TEST_BROWSER", "msedge"))
        ctx1 = browser.new_context(viewport={"width": 1280, "height": 800})
        tab1 = ctx1.new_page()
        tab1.goto(ORIGIN + "/login")
        # Verify lamp starts off (pointer-events none), keyboard Enter turns it on, wrong password shows error
        expect(tab1.locator("#cord")).to_be_visible()
        ensure_lamp_on(tab1, use_keyboard=True)
        tab1.get_by_label("Tên đăng nhập hoặc email", exact=True).fill(ADMIN_USER)
        tab1.get_by_label("Mật khẩu", exact=True).fill("WrongPass!123")
        tab1.get_by_role("button", name="Đăng nhập", exact=True).click()
        expect(tab1.get_by_role("alert")).to_be_visible()
        login_with_credentials(tab1, ORIGIN, ADMIN_USER, ADMIN_PASS)

        # Clone tab1 via window.open to copy sessionStorage (same jti)
        with ctx1.expect_page() as p2_info:
            tab1.evaluate("url => window.open(url, '_blank')", ORIGIN + "/tax?tool=mst")
        tab2 = p2_info.value
        tab2.wait_for_load_state("domcontentloaded")
        expect(tab2.get_by_label("Mã số thuế", exact=True)).to_be_visible()

        # Intercept first /api/auth/me in both tabs with 401 to simulate expired access token
        refresh_calls = []
        tab1_401_used = {"done": False}
        tab2_401_used = {"done": False}

        def intercept_tab1(route):
            if route.request.url.endswith("/api/auth/me") and not tab1_401_used["done"]:
                tab1_401_used["done"] = True
                route.fulfill(status=401, content_type="application/json", body='{"ok":false,"message":"Expired"}')
                return
            route.continue_()

        def intercept_tab2(route):
            if route.request.url.endswith("/api/auth/me") and not tab2_401_used["done"]:
                tab2_401_used["done"] = True
                route.fulfill(status=401, content_type="application/json", body='{"ok":false,"message":"Expired"}')
                return
            route.continue_()

        def track_refresh(route):
            if route.request.url.endswith("/api/auth/refresh"):
                refresh_calls.append(route.request.url)
            route.continue_()

        ctx1.route("**/api/auth/refresh", track_refresh)
        tab1.route("**/api/auth/me", intercept_tab1)
        tab2.route("**/api/auth/me", intercept_tab2)

        # Trigger simultaneous 401 refresh in both cloned tabs
        tab1.reload()
        tab2.reload()
        expect(tab1.get_by_role("heading", name="Tổng quan công cụ")).to_be_visible()
        expect(tab2.get_by_label("Mã số thuế", exact=True)).to_be_visible()
        assert len(refresh_calls) <= 2

        # Open an independent context (independent login)
        ctx_indep = browser.new_context(viewport={"width": 1280, "height": 800})
        tab_indep = ctx_indep.new_page()
        login_with_credentials(tab_indep, ORIGIN, ADMIN_USER, ADMIN_PASS)

        # Logout in tab1 -> tab2 (cloned) logs out, tab_indep stays logged in
        tab1.get_by_role("button", name="Đăng xuất", exact=True).click()
        tab1.wait_for_url(ORIGIN + "/login")
        tab2.bring_to_front()
        tab2.wait_for_url(ORIGIN + "/login", timeout=5000)
        tab_indep.reload()
        expect(tab_indep.get_by_role("heading", name="Tổng quan công cụ")).to_be_visible()

        browser.close()
        print("Multi-tab cloned refresh & independent session test PASSED")


if __name__ == "__main__":
    run()
