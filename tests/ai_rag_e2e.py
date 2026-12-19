"""RAG source lifecycle browser E2E using synthetic Markdown and isolated local services."""
import os
import time
from playwright.sync_api import expect, sync_playwright
from auth_helper import login_with_credentials

ORIGIN = os.getenv("ACC_TEST_ORIGIN", "http://127.0.0.1:15142")
ADMIN = os.getenv("ACC_TEST_ADMIN", "admin")
PASSWORD = os.getenv("ACC_TEST_PASSWORD", "admin123")


def api(page, path, method="GET", body=None):
    result = page.evaluate("""async ({path, method, body}) => {
      const token=sessionStorage.getItem('accoffice_token');
      const response=await fetch('/api'+path,{method,headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},body:body===null?undefined:JSON.stringify(body)});
      return {status:response.status,body:await response.json().catch(()=>null)};
    }""", {"path": path, "method": method, "body": body})
    if result["status"] < 200 or result["status"] >= 300:
        raise AssertionError(f"API {method} {path} returned {result['status']}: {result['body']}")
    return result["body"].get("data")


def toggle_source(page, row, article_id, title, expected_enabled):
    control = row.get_by_role("checkbox", name=f"Cho AI tra cứu: {title}")
    url_part = f"/api/admin/ai/knowledge/ARTICLE/{article_id}?enabled={str(expected_enabled).lower()}"
    with page.expect_response(lambda response: url_part in response.url and response.request.method == "PUT") as response_info:
        control.click(force=True)
    response = response_info.value
    if not response.ok:
        raise AssertionError(f"Knowledge source update API returned HTTP {response.status}.")
    expect(control).to_be_checked() if expected_enabled else expect(control).not_to_be_checked()


def interrupt_stream(page, article_id, marker, inherited):
    box = page.get_by_test_id("ai-chat-input")
    send = page.get_by_test_id("ai-send")
    bots = page.get_by_test_id("ai-assistant-message")
    question = f"Mã tham chiếu trong tài liệu nội bộ {marker} là gì?"
    if inherited:
        box.fill(question)
        send.click()
        expect(page.get_by_text("Nguồn tham khảo").last).to_be_visible(timeout=15000)
        page.get_by_label("Chế độ tra cứu").select_option("GENERAL")
        question = "Giải thích câu trả lời vừa rồi"
    box.fill("SLOW_REVOKE " + question)
    # Chromium can discard the body of an SSE response. Capture the bytes from
    # a cloned stream without consuming or altering the application's response.
    page.evaluate("""() => {
        const original = window.fetch;
        window.fetch = async (...args) => {
            const response = await original(...args);
            if (response.url.endsWith('/ai/chat/stream')) {
                window.capturedStream = response.clone().text();
                window.fetch = original;
            }
            return response;
        };
    }""")
    with page.expect_response("**/ai/chat/stream"):
        send.click()
    expect(bots).to_have_count(2 if inherited else 1)
    expect(bots.last).to_contain_text("HELIX_", timeout=15000)
    api(page, f"/admin/ai/knowledge/ARTICLE/{article_id}?enabled=false", "PUT")
    raw = page.evaluate("() => window.capturedStream")
    assert "source_invalidated" in raw and "E2E_MOCK_" not in raw and "event:done" not in raw, raw
    expect(page.get_by_text("Nguồn tham khảo đã bị thu hồi", exact=False)).to_be_visible()
    expect(bots.last).not_to_contain_text("HELIX_")
    conversation = api(page, "/ai/conversations")[0]["id"]
    messages = api(page, f"/ai/conversations/{conversation}/messages")
    assert messages[-1]["status"] == "FAILED"
    assert all("HELIX_" not in m["content"] for m in messages if m["role"] == "ASSISTANT")
    box.fill("Câu hỏi mới sau thu hồi")
    page.get_by_label("Chế độ tra cứu").select_option("GENERAL")
    send.click()
    expect(bots.last).to_contain_text("HELIX_E2E_MOCK_OK", timeout=15000)
    requests = page.request.get("http://127.0.0.1:18242/__test__/requests").json()["requests"]
    payload = next(r for r in reversed(requests) if r.get("stream"))["messages"]
    assert payload[-1]["content"] == "Câu hỏi mới sau thu hồi"
    assert all("HELIX_" not in m["content"] and marker + "_SOURCE" not in m["content"] for m in payload)
    print("PASS", "inherited revoke" if inherited else "direct revoke")


def run(interrupt=None):
    if os.getenv("ACC_AI_E2E_ISOLATED") != "YES" or ORIGIN != "http://127.0.0.1:15142":
        raise RuntimeError("Refusing AI E2E outside the isolated loopback harness.")
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.getenv("ACC_TEST_BROWSER", "msedge"))
        page = browser.new_page(viewport={"width": 1360, "height": 950})
        login_with_credentials(page, ORIGIN, ADMIN, PASSWORD)
        marker = f"DOC_RAG_E2E_{int(time.time())}"
        article_id = None
        user_b = None
        try:
            article = api(page, "/articles", "POST", {
                "title": marker,
                "bodyMarkdown": f"# {marker}\n\nQuy trình kiểm thử tổng hợp. Mã tham chiếu là **{marker}_SOURCE**."
            })
            article_id = article["id"]
            page.goto(ORIGIN + "/admin?tab=ai")
            expect(page.get_by_role("heading", name="Kho tài liệu cho AI")).to_be_visible()
            row = page.get_by_test_id("ai-knowledge-source").filter(has_text=marker)
            expect(row).to_be_visible(timeout=10000)
            toggle_source(page, row, article_id, marker, True)
            expect(row).to_have_attribute("data-source-status", "READY", timeout=30000)
            expect(row).to_contain_text("đoạn")
            initial_count = row.locator('[role="status"]').inner_text()
            row.get_by_role("button", name="Nạp lại cho AI").click()
            expect(row).to_have_attribute("data-source-status", "READY", timeout=30000)
            expect(row.locator('[role="status"]')).to_have_text(initial_count)

            # Updating a source must reindex the persisted version without a manual reindex.
            updated_marker = marker + "_UPDATED"
            api(page, f"/articles/{article_id}", "POST", {
                "title": updated_marker,
                "bodyMarkdown": f"# {updated_marker}\n\nMã tham chiếu phiên bản mới là **{updated_marker}_SOURCE**."
            })
            page.get_by_role("button", name="Làm mới").click()
            expect(row).to_contain_text(updated_marker, timeout=10000)
            expect(row).to_have_attribute("data-source-status", "READY", timeout=30000)

            toggle_source(page, row, article_id, updated_marker, False)
            expect(row).to_have_attribute("data-source-status", "REVOKED", timeout=10000)
            toggle_source(page, row, article_id, updated_marker, True)
            expect(row).to_have_attribute("data-source-status", "READY", timeout=30000)

            # Exercise a real RAG request through the chat UI and require a source card.
            page.goto(ORIGIN + "/ai")
            expect(page.get_by_label("Chế độ tra cứu")).to_have_value("AUTO")
            if interrupt is not None:
                interrupt_stream(page, article_id, updated_marker, interrupt == "inherited")
                return
            page.get_by_test_id("ai-chat-input").fill(f"Mã tham chiếu trong tài liệu nội bộ {updated_marker} là gì?")
            page.get_by_test_id("ai-send").click()
            expect(page.get_by_test_id("ai-assistant-message").last).to_contain_text("HELIX_E2E_MOCK_OK", timeout=15000)
            expect(page.get_by_text("Nguồn tham khảo").last).to_be_visible(timeout=15000)
            source_card = page.locator("details").filter(has_text=updated_marker).last
            expect(source_card).to_be_visible()
            source_card.locator("summary").click()
            source_card.get_by_role("button", name="Mở nguồn gốc").click()
            page.wait_for_url("**/library**", timeout=10000)

            conversations = api(page, "/ai/conversations")
            conversation_id = conversations[0]["id"]
            page.goto(ORIGIN + "/admin?tab=ai")
            row = page.get_by_test_id("ai-knowledge-source").filter(has_text=updated_marker)

            # After revocation, history and browser reload must keep sourced answers hidden.
            toggle_source(page, row, article_id, updated_marker, False)
            expect(row).to_have_attribute("data-source-status", "REVOKED", timeout=10000)
            page.goto(ORIGIN + "/ai")
            expect(page.get_by_text("Câu trả lời đã được ẩn vì một nguồn tham khảo đã thay đổi hoặc bị thu hồi.")).to_be_visible(timeout=10000)
            expect(page.locator("body")).not_to_contain_text("HELIX_E2E_MOCK_OK")
            messages = api(page, f"/ai/conversations/{conversation_id}/messages")
            assistant = next(message for message in messages if message["role"] == "ASSISTANT")
            citation_id = assistant["id"]
            assert "HELIX_E2E_MOCK_OK" not in assistant["content"]

            # Hard deletion must not restore the answer or let another account read it.
            api(page, f"/articles/{article_id}", "DELETE")
            article_id = None
            page.reload()
            expect(page.get_by_text("Câu trả lời đã được ẩn vì một nguồn tham khảo đã thay đổi hoặc bị thu hồi.")).to_be_visible(timeout=10000)
            expect(page.locator("body")).not_to_contain_text("HELIX_E2E_MOCK_OK")
            username = f"ai041b_{int(time.time())}"
            user_b = api(page, "/admin/users", "POST", {
                "username": username, "fullName": "AI E2E User B", "email": None,
                "role": "USER", "password": "Ai041bUserB!2026"
            })["id"]
            context_b = browser.new_context(viewport={"width": 1280, "height": 900})
            page_b = context_b.new_page()
            login_with_credentials(page_b, ORIGIN, username, "Ai041bUserB!2026")
            cross_account = page_b.evaluate("""async ({conversationId, messageId}) => {
              const token=sessionStorage.getItem('accoffice_token');
              const headers={Authorization:'Bearer '+token};
              const history=await fetch(`/api/ai/conversations/${conversationId}/messages`,{headers});
              const citation=await fetch(`/api/ai/knowledge/${messageId}/1`,{headers});
              return {historyStatus:history.status,history:await history.text(),citationStatus:citation.status,citation:await citation.text()};
            }""", {"conversationId": conversation_id, "messageId": citation_id})
            assert cross_account["historyStatus"] >= 400 and "HELIX_E2E_MOCK_OK" not in cross_account["history"]
            assert cross_account["citationStatus"] >= 400 and updated_marker not in cross_account["citation"]
            context_b.close()
            print("AI RAG source lifecycle browser E2E passed")
        finally:
            if user_b is not None:
                try:
                    api(page, f"/admin/users/{user_b}", "PUT", {
                        "fullName": "AI E2E User B", "email": None, "role": "USER", "active": False
                    })
                except Exception as ex:
                    print(f"Synthetic account cleanup failed: {ex}")
            if article_id is not None:
                try:
                    api(page, f"/articles/{article_id}", "DELETE")
                except Exception as ex:
                    print(f"Synthetic article cleanup failed: {ex}")
            browser.close()


if __name__ == "__main__":
    run()
    run("direct")
    run("inherited")
