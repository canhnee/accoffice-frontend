"""Run with Python Playwright and Edge against a local Vite dev server."""
import os

from playwright.sync_api import expect, sync_playwright


def check(page):
    origin = os.getenv("ACC_TEST_ORIGIN", "http://localhost:5173")
    page.set_default_timeout(6000)
    page.goto(origin + "/")
    page.get_by_text("Đăng nhập nhanh tài khoản Admin", exact=True).click()
    page.wait_for_url(origin + "/")
    page.goto(origin + "/tax?tool=mst")

    def field(label):
        return page.get_by_label(label, exact=True).filter(visible=True)

    def tool(name):
        page.get_by_role("navigation", name="Công cụ thuế").get_by_role("link", name=name, exact=True).click()

    def desk(name):
        page.get_by_role("navigation", name="Điều hướng chính").get_by_text(name, exact=True).click()

    def tab(name):
        field("Đóng tab " + name).locator("..").get_by_text(name, exact=True).click()

    calls = []

    def lookup(route):
        calls.append(route.request.url)
        route.fulfill(json={"ok": True, "data": {"mst": "0000000001", "name": "Đơn vị thử"}})

    page.route("**/api/tax/mst/*", lookup)
    field("Mã số thuế").fill("0000000001")
    page.get_by_role("button", name="Tra cứu", exact=True).click()
    expect(page.get_by_text("Đơn vị thử")).to_be_visible()
    desk("Biểu mẫu")
    tab("Thuế & MST")
    expect(page).to_have_url(origin + "/tax?tool=mst")
    expect(field("Mã số thuế")).to_have_value("0000000001")
    expect(page.get_by_text("Đơn vị thử")).to_be_visible()
    tool("Tính đơn giá")
    field("Số lượng").fill("2,5")
    tool("Tra cứu MST")
    desk("Hóa đơn")
    desk("Thuế & MST")
    expect(page.get_by_text("Đơn vị thử")).to_be_visible()
    assert len(calls) == 1
    tool("Tính đơn giá")
    expect(field("Số lượng")).to_have_value("2,5")
    page.go_back()
    expect(field("Mã số thuế")).to_have_value("0000000001")
    page.go_forward()
    expect(field("Số lượng")).to_have_value("2,5")

    tool("Nhập danh mục BHXH")
    upload = page.locator("input[type=file]:visible")
    upload.set_input_files({"name": "test.csv", "mimeType": "text/csv", "buffer": b"test"})
    desk("Biểu mẫu")
    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("button", name="Mở menu").click()
    page.get_by_role("navigation", name="Menu di động").get_by_text("Thuế, MST & BHXH").click()
    expect(upload).to_have_value(r"C:\fakepath\test.csv")
    field("Đóng tab Thuế & MST").click()
    page.set_viewport_size({"width": 1440, "height": 900})
    desk("Thuế & MST")
    expect(page).to_have_url(origin + "/tax")
    tool("Tra cứu MST")
    expect(field("Mã số thuế")).to_have_value("")
    field("Mã số thuế").fill("0123456789")
    page.get_by_role("button", name="Đăng xuất", exact=True).click()
    page.get_by_text("Đăng nhập nhanh tài khoản Admin", exact=True).click()
    page.wait_for_url(origin + "/")
    desk("Thuế & MST")
    tool("Tra cứu MST")
    expect(field("Mã số thuế")).to_have_value("")


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        check(browser.new_page(viewport={"width": 1440, "height": 900}))
        browser.close()
        print("Tab checks passed")
