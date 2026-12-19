"""Browser E2E against an explicitly isolated local AI test backend."""
import os
from playwright.sync_api import expect, sync_playwright
from auth_helper import login_with_credentials

ORIGIN = os.getenv("ACC_TEST_ORIGIN", "http://127.0.0.1:15142")
ADMIN = os.getenv("ACC_TEST_ADMIN", "admin")
PASSWORD = os.getenv("ACC_TEST_PASSWORD", "admin123")


def run():
    if os.getenv("ACC_AI_E2E_ISOLATED") != "YES" or ORIGIN != "http://127.0.0.1:15142":
        raise RuntimeError("Refusing AI E2E outside the isolated loopback harness.")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.getenv("ACC_TEST_BROWSER", "msedge"))
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        login_with_credentials(page, ORIGIN, ADMIN, PASSWORD)
        page.goto(ORIGIN + "/ai")
        expect(page.get_by_role("heading", name="Trợ lý AI")).to_be_visible()
        box = page.get_by_test_id("ai-chat-input")
        box.fill("E2E: kiểm tra câu trả lời streaming")
        page.get_by_test_id("ai-send").click()
        user = page.get_by_test_id("ai-user-message").filter(has_text="E2E: kiểm tra câu trả lời streaming")
        expect(user).to_be_visible()
        assistant = page.get_by_test_id("ai-assistant-message").last
        expect(assistant).to_contain_text("HELIX_E2E_MOCK_OK", timeout=15000)
        expect(page.get_by_test_id("ai-stop")).to_have_count(0)
        box.fill("Kiểm tra ô nhập sau khi terminal")
        expect(page.get_by_test_id("ai-send")).to_be_enabled(timeout=15000)
        box.fill("")

        # Send a second turn without reload and verify the same conversation remains interactive.
        box.fill("Câu hỏi thứ hai trong cùng hội thoại")
        page.get_by_test_id("ai-send").click()
        expect(page.get_by_test_id("ai-user-message").filter(has_text="Câu hỏi thứ hai trong cùng hội thoại")).to_be_visible()
        expect(page.get_by_test_id("ai-assistant-message").last).to_contain_text("HELIX_E2E_MOCK_OK", timeout=15000)
        expect(page.get_by_test_id("ai-stop")).to_have_count(0)

        # Stop while deltas are still arriving; do not depend on a page reload.
        box.fill("E2E: dừng giữa stream")
        page.get_by_test_id("ai-send").click()
        expect(page.get_by_test_id("ai-assistant-message").last).to_contain_text("HELIX", timeout=5000)
        page.get_by_test_id("ai-stop").click()
        expect(page.get_by_test_id("ai-stop")).to_have_count(0, timeout=10000)
        expect(page.get_by_test_id("ai-chat-input")).to_be_visible()

        # Switching during a live stream must not append the old response to the new conversation.
        box.fill("E2E: chuyển hội thoại khi đang stream")
        page.get_by_test_id("ai-send").click()
        expect(page.get_by_test_id("ai-assistant-message").last).to_contain_text("HELIX", timeout=5000)
        page.get_by_role("button", name="Trò chuyện mới", exact=True).click()
        expect(page.get_by_text("Bạn cần hỗ trợ việc gì?")).to_be_visible()
        page.wait_for_timeout(1200)
        expect(page.get_by_test_id("ai-assistant-message")).to_have_count(0)

        # A fresh conversation is independent; reopening the first one retains its persisted messages.
        page.reload()
        expect(page.get_by_role("heading", name="Trợ lý AI")).to_be_visible()
        expect(page.get_by_test_id("ai-chat-input")).to_be_visible()
        page.get_by_role("button", name="E2E: kiểm tra câu trả lời streaming", exact=True).first.click()
        expect(page.get_by_test_id("ai-user-message").filter(has_text="E2E: kiểm tra câu trả lời streaming")).to_be_visible()
        expect(page.get_by_test_id("ai-assistant-message").first).to_contain_text("HELIX_E2E_MOCK_OK")
        for width, height in [(390, 844), (320, 568)]:
            page.set_viewport_size({"width": width, "height": height})
            expect(box).to_be_in_viewport(ratio=1)
            expect(page.get_by_test_id("ai-send")).to_be_in_viewport(ratio=1)
            expect(page.get_by_label("Chế độ tra cứu")).to_be_in_viewport(ratio=1)
            page.get_by_role("button", name="Mở lịch sử hội thoại").click()
            expect(page.get_by_role("button", name="Trò chuyện mới", exact=True)).to_be_in_viewport()
            page.get_by_role("button", name="E2E: kiểm tra câu trả lời streaming", exact=True).first.click()
            expect(box).to_be_in_viewport(ratio=1)
        box.fill("Tách VAT 10% cho 1.100.000 đồng")
        page.get_by_test_id("ai-send").click()
        expect(page.get_by_test_id("ai-assistant-message").last).to_contain_text("1.000.000")
        browser.close()
    print("AI chat browser E2E passed")


if __name__ == "__main__":
    run()
