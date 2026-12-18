"""DOC OCR consent, preview, edit and apply flow using a synthetic PNG and mock Gateway."""
import base64
import os
from playwright.sync_api import expect, sync_playwright
from auth_helper import login_with_credentials

ORIGIN = os.getenv("ACC_TEST_ORIGIN", "http://127.0.0.1:15142")
ADMIN = os.getenv("ACC_TEST_ADMIN", "admin")
PASSWORD = os.getenv("ACC_TEST_PASSWORD", "admin123")
# A tiny valid 1x1 PNG containing no real document data.
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l2sAAAAASUVORK5CYII=")


def run():
    if os.getenv("ACC_AI_E2E_ISOLATED") != "YES" or ORIGIN != "http://127.0.0.1:15142":
        raise RuntimeError("Refusing AI E2E outside the isolated loopback harness.")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.getenv("ACC_TEST_BROWSER", "msedge"))
        page = browser.new_page(viewport={"width": 1360, "height": 950})
        login_with_credentials(page, ORIGIN, ADMIN, PASSWORD)
        page.goto(ORIGIN + "/documents")
        page.get_by_role("button", name="Mở tệp mẫu dựng sẵn").click()
        upload = page.locator('input[type="file"][accept*=".png"]')
        upload.set_input_files({"name": "synthetic-e2e.png", "mimeType": "image/png", "buffer": PNG})
        expect(page.get_by_text("synthetic-e2e.png", exact=False)).to_be_visible()
        expect(page.get_by_alt_text("Xem trước synthetic-e2e.png")).to_be_visible()
        page.get_by_text("Tôi đồng ý gửi tài liệu đã chọn đến dịch vụ AI bên ngoài để phân tích.").click()
        page.get_by_role("button", name="Phân tích tài liệu").click()
        expect(page.get_by_text("Kết quả trích xuất — hãy xác nhận trước khi áp dụng")).to_be_visible(timeout=20000)
        company = page.get_by_label("companyName")
        expect(company).to_have_value("HELIX_E2E_COMPANY")
        company.fill("HELIX_E2E_EDITED_COMPANY")
        page.get_by_role("button", name="Áp dụng vào trường còn trống").click()
        expect(page.get_by_role("status")).to_contain_text("áp dụng", timeout=5000)
        browser.close()
    print("AI OCR browser E2E passed")


if __name__ == "__main__":
    run()
