"""Shared Playwright login helper for the pull-cord desk lamp LoginPage."""
from playwright.sync_api import expect


def _wait_or_goto_login(page, origin: str):
    if "/login" in page.url:
        return
    try:
        page.wait_for_url("**/login", timeout=2500)
        return
    except Exception:
        pass
    if "/login" not in page.url:
        page.goto(origin + "/login")


def ensure_lamp_on(page, use_keyboard: bool = False):
    cord = page.locator("#cord")
    expect(cord).to_be_visible()
    is_dimmed = page.locator("form").evaluate(
        "el => getComputedStyle(el).pointerEvents === 'none'"
    )
    if is_dimmed:
        if use_keyboard:
            cord.focus()
            page.keyboard.press("Enter")
        else:
            cord.click()
        page.wait_for_function(
            "() => getComputedStyle(document.querySelector('form')).pointerEvents !== 'none'"
        )


def login_with_credentials(page, origin: str, username: str, password: str, use_keyboard: bool = False):
    _wait_or_goto_login(page, origin)
    ensure_lamp_on(page, use_keyboard=use_keyboard)
    page.get_by_label("Tên đăng nhập hoặc email", exact=True).fill(username)
    page.get_by_label("Mật khẩu", exact=True).fill(password)
    page.get_by_role("button", name="Đăng nhập", exact=True).click()
    page.wait_for_url(origin + "/")
    expect(page.get_by_role("heading", name="Tổng quan công cụ")).to_be_visible()


def quick_login_admin(page, origin: str):
    _wait_or_goto_login(page, origin)
    ensure_lamp_on(page)
    page.get_by_text("Đăng nhập nhanh tài khoản Admin", exact=True).click()
    page.wait_for_url(origin + "/")
    expect(page.get_by_role("heading", name="Tổng quan công cụ")).to_be_visible()
