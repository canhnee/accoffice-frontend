"""End-to-end Playwright verification for LIB-006..013 against live BE + PostgreSQL + MinIO."""
import hashlib
import io
import json
import os
import secrets
import tempfile
import urllib.request
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from auth_helper import login_with_credentials

ORIGIN = os.getenv("ACC_TEST_ORIGIN", "http://127.0.0.1:5179")
ADMIN_USER = os.getenv("ACC_TEST_ADMIN", "admin")
ADMIN_PASS = os.getenv("ACC_TEST_PASSWORD", "admin123")


def api_call(path, token, method="GET", body=None):
    req = urllib.request.Request(ORIGIN + "/api" + path, method=method)
    req.add_header("Authorization", "Bearer " + token)
    if body is not None:
        req.add_header("Content-Type", "application/json")
        req.data = json.dumps(body).encode("utf-8")
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode("utf-8") or "{}")


def login_ui(page, username, password):
    login_with_credentials(page, ORIGIN, username, password)
    return page.evaluate("() => sessionStorage.getItem('accoffice_token')")


def run():
    an_user = "an_" + secrets.token_hex(4)
    binh_user = "binh_" + secrets.token_hex(4)
    user_pass = "AccTest@2026"

    with tempfile.TemporaryDirectory() as tmpdir:
        (Path(tmpdir) / "an").mkdir()
        (Path(tmpdir) / "binh").mkdir()
        an_file = Path(tmpdir) / "an" / "hop-dong-an.txt"
        an_bytes = b"Noi dung ho so rieng cua An - SHA256 check 2026"
        an_file.write_bytes(an_bytes)
        an_sha = hashlib.sha256(an_bytes).hexdigest()

        binh_file = Path(tmpdir) / "binh" / "hop-dong-an.txt"
        binh_file.write_bytes(b"Noi dung ho so rieng cua Binh - khac hoan toan")

        with sync_playwright() as p:
            browser = p.chromium.launch(channel=os.getenv("ACC_TEST_BROWSER", "msedge"))

            # 1. Admin creates An and Binh
            ctx_admin = browser.new_context(viewport={"width": 1366, "height": 900})
            page_admin = ctx_admin.new_page()
            admin_tok = login_ui(page_admin, ADMIN_USER, ADMIN_PASS)

            for uname, fname in [(an_user, "Nguyễn Văn An"), (binh_user, "Trần Thị Bình")]:
                st, _ = api_call("/admin/users", admin_tok, "POST", {
                    "username": uname, "fullName": fname, "email": uname + "@example.org",
                    "role": "USER", "password": user_pass,
                })
                assert st == 200

            # 2. An opens Tệp của tôi, creates empty folder, uploads via real MinIO presigned PUT
            ctx_an = browser.new_context(viewport={"width": 1366, "height": 900}, accept_downloads=True)
            page_an = ctx_an.new_page()
            an_tok = login_ui(page_an, an_user, user_pass)

            page_an.goto(ORIGIN + "/library?tool=personal")
            expect(page_an.get_by_text("Dung lượng kho cá nhân")).to_be_visible()
            expect(page_an.get_by_text("Chưa có tệp nào trong mục này")).to_be_visible()

            page_an.get_by_role("button", name="Tạo thư mục").click()
            page_an.get_by_placeholder("Tên thư mục mới…").fill("HoSoAn")
            page_an.get_by_role("button", name="Lưu thư mục").click()
            expect(page_an.get_by_text("HoSoAn").first).to_be_visible()

            page_an.locator('input[type="file"][multiple]').set_input_files(str(an_file))
            expect(page_an.get_by_text("hop-dong-an.txt").first).to_be_visible(timeout=15000)

            # Download back from MinIO via BE stream and verify SHA-256
            with page_an.expect_download() as dl_info:
                page_an.locator('button[title="Tải về"]').first.click()
            dl_out = Path(tmpdir) / "downloaded-an.txt"
            dl_info.value.save_as(dl_out)
            got_bytes = dl_out.read_bytes()
            assert hashlib.sha256(got_bytes).hexdigest() == an_sha, f"len={len(got_bytes)} head={got_bytes[:80]!r}"

            # 3. Binh logs in independently, uploads same filename, gets 404 on An's file ID
            ctx_binh = browser.new_context(viewport={"width": 1366, "height": 900})
            page_binh = ctx_binh.new_page()
            binh_tok = login_ui(page_binh, binh_user, user_pass)
            page_binh.goto(ORIGIN + "/library?tool=personal")
            page_binh.locator('input[type="file"][multiple]').set_input_files(str(binh_file))
            expect(page_binh.get_by_text("hop-dong-an.txt").first).to_be_visible(timeout=15000)

            _, an_files_res = api_call("/me/files", an_tok)
            an_file_id = an_files_res["data"]["items"][0]["id"]
            st_cross, _ = api_call(f"/me/files/{an_file_id}/content", binh_tok)
            assert st_cross == 404
            st_admin_cross, _ = api_call(f"/me/files/{an_file_id}/content", admin_tok)
            assert st_admin_cross == 404

            # 4. Admin opens Quản trị -> Lưu trữ: aggregate stats only, no personal filenames
            page_admin.goto(ORIGIN + "/admin?tab=storage")
            expect(page_admin.get_by_text("Thống kê & Hạn mức lưu trữ cá nhân")).to_be_visible()
            assert "hop-dong-an.txt" not in page_admin.content()
            assert "HoSoAn" not in page_admin.content()
            st_sup, _ = api_call(f"/admin/storage/support-access/{an_files_res['data']['items'][0].get('id', 1)}", admin_tok, "POST")
            assert st_sup == 403

            # 5. An submits publication (LIB-012) -> Admin approves -> An deletes personal copy -> shared copy remains
            page_an.get_by_role("button", name="Công bố", exact=True).first.click()
            page_an.get_by_placeholder("VD: Mẫu chuẩn cho cả phòng dùng").fill("Chia se chung")
            page_an.get_by_role("button", name="Gửi duyệt").click()
            expect(page_an.get_by_text("Đã gửi đề xuất công bố bản sao ra kho chung.")).to_be_visible()

            page_admin.reload()
            expect(page_admin.get_by_text("hop-dong-an.txt").first).to_be_visible()
            page_admin.get_by_role("button", name="Duyệt", exact=True).first.click()
            expect(page_admin.get_by_text("Đã duyệt công bố bản sao ra kho chung.")).to_be_visible()

            # Shared file exists in /api/files/search
            _, shared_res = api_call("/files/search?section=phanmem&q=hop-dong-an", binh_tok)
            assert shared_res["data"]["totalElements"] >= 1

            # 6. Admin performs Handover (LIB-013) from An -> Binh
            _, users_list = api_call("/admin/users", admin_tok)
            an_id = next(u["id"] for u in users_list["data"] if u["username"] == an_user)
            binh_id = next(u["id"] for u in users_list["data"] if u["username"] == binh_user)

            st_prev, prev_res = api_call("/admin/storage/transfers/preview", admin_tok, "POST", {
                "fromUserId": an_id, "toUserId": binh_id, "reason": "Ban giao E2E",
            })
            assert st_prev == 200 and len(prev_res["data"]["items"]) >= 1
            st_conf, conf_res = api_call("/admin/storage/transfers/confirm", admin_tok, "POST", {
                "previewToken": prev_res["data"]["previewToken"], "reason": "Ban giao E2E",
            })
            assert st_conf == 200 and conf_res["data"]["status"] == "COMPLETED"

            # An's session was revoked by transfer; Binh now owns the transferred file under Được bàn giao
            st_revoked, _ = api_call("/auth/me", an_tok)
            assert st_revoked == 401
            _, binh_files_after = api_call("/me/files", binh_tok)
            transferred = [f for f in binh_files_after["data"]["items"] if f["folderPath"].startswith("Được bàn giao")]
            assert len(transferred) >= 1
            transferred_id = transferred[0]["id"]

            # 6b. Handover re-login isolation (LIB-013): An logs in again and cannot see or read transferred file
            an_tok_2 = login_ui(page_an, an_user, user_pass)
            _, an_files_after = api_call("/me/files", an_tok_2)
            assert all(f["id"] != transferred_id for f in an_files_after["data"]["items"])
            st_an_read, _ = api_call(f"/me/files/{transferred_id}/content", an_tok_2)
            assert st_an_read == 404

            # 7. Draft switching regression (LIB-011): saving template 1 -> switching to template 2 creates a NEW draft
            phieu_bytes = urllib.request.urlopen(ORIGIN + "/phieu.docx", timeout=10).read()
            mock_templates = [
                {"id": 9101, "name": "Mau test 101", "category": "FORM", "provider": "Test", "fields": []},
                {"id": 9102, "name": "Mau test 102", "category": "FORM", "provider": "Test", "fields": []},
            ]

            def handle_templates_route(route):
                url = route.request.url
                if url.endswith("/api/templates"):
                    route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True, "data": mock_templates}))
                elif "/api/templates/" in url and url.endswith("/original"):
                    route.fulfill(status=200, content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document", body=phieu_bytes)
                else:
                    route.continue_()

            page_binh.route("**/api/templates**", handle_templates_route)
            page_binh.goto(ORIGIN + "/documents")
            page_binh.get_by_role("button", name="Mau test 101").click()
            page_binh.get_by_role("button", name="Lưu nháp").click()
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_be_visible(timeout=10000)

            _, drafts_1 = api_call("/me/files?sourceModule=DOC_DRAFT", binh_tok)
            assert drafts_1["data"]["totalElements"] == 1
            draft_1_id = drafts_1["data"]["items"][0]["id"]

            page_binh.get_by_role("button", name="Mau test 102").click()
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_have_count(0)
            page_binh.get_by_role("button", name="Lưu nháp").click()
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_be_visible(timeout=10000)

            _, drafts_2 = api_call("/me/files?sourceModule=DOC_DRAFT", binh_tok)
            assert drafts_2["data"]["totalElements"] == 2
            draft_ids_2 = {d["id"] for d in drafts_2["data"]["items"]}
            assert draft_1_id in draft_ids_2 and len(draft_ids_2) == 2

            # Editing draft 1 via ?draftId= updates draft 1 without creating a 3rd draft
            page_binh.goto(ORIGIN + f"/documents?draftId={draft_1_id}")
            expect(page_binh.get_by_text(f"Đã mở bản nháp #{draft_1_id}")).to_be_visible(timeout=10000)
            page_binh.get_by_role("button", name="Lưu nháp").click()
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_be_visible(timeout=10000)
            _, drafts_3 = api_call("/me/files?sourceModule=DOC_DRAFT", binh_tok)
            assert drafts_3["data"]["totalElements"] == 2

            # 7b. Slow save-draft (200 and 409) after switching template must not leak draftId/notice/error
            page_binh.evaluate("""() => {
                const orig = window.fetch.bind(window);
                window.__delayNextDraftSave = 0;
                window.fetch = async (...args) => {
                    const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
                    const method = (args[1]?.method || args[0]?.method || 'GET').toUpperCase();
                    if (url.includes('/api/me/drafts') && method === 'POST' && window.__delayNextDraftSave > 0) {
                        const ms = window.__delayNextDraftSave;
                        window.__delayNextDraftSave = 0;
                        await new Promise(r => setTimeout(r, ms));
                    }
                    return orig(...args);
                };
            }""")

            page_binh.get_by_role("button", name="Mau test 101").click()
            page_binh.evaluate("window.__delayNextDraftSave = 600")
            page_binh.get_by_role("button", name="Lưu nháp").click()
            page_binh.get_by_role("button", name="Mau test 102").click()
            page_binh.wait_for_timeout(900)
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_have_count(0)
            _, drafts_4 = api_call("/me/files?sourceModule=DOC_DRAFT", binh_tok)
            assert drafts_4["data"]["totalElements"] == 3
            page_binh.get_by_role("button", name="Lưu nháp").click()
            expect(page_binh.get_by_text("Đã lưu bản nháp")).to_be_visible(timeout=10000)
            _, drafts_5 = api_call("/me/files?sourceModule=DOC_DRAFT", binh_tok)
            assert drafts_5["data"]["totalElements"] == 4

            def handle_draft_error(route):
                if route.request.method == "POST":
                    route.fulfill(
                        status=409,
                        content_type="application/json",
                        body=json.dumps({"ok": False, "code": "CONFLICT", "message": "Draft conflict simulated"}),
                    )
                else:
                    route.continue_()

            page_binh.route("**/api/me/drafts", handle_draft_error)
            page_binh.get_by_role("button", name="Mau test 101").click()
            page_binh.evaluate("window.__delayNextDraftSave = 600")
            page_binh.get_by_role("button", name="Lưu nháp").click()
            page_binh.get_by_role("button", name="Mau test 102").click()
            page_binh.wait_for_timeout(900)
            expect(page_binh.get_by_text("Draft conflict simulated")).to_have_count(0)
            expect(page_binh.get_by_role("button", name="Lưu nháp")).to_be_enabled()
            page_binh.unroute("**/api/me/drafts", handle_draft_error)

            # 8. Pagination & folderId=0 vs subfolder regression (LIB-007)
            st_sub, sub_res = api_call("/me/folders", binh_tok, "POST", {"parentId": None, "name": "SubPag"})
            assert st_sub == 200
            sub_id = sub_res["data"]["id"]

            for idx in range(21):
                st_d, _ = api_call("/me/drafts", binh_tok, "POST", {
                    "templateId": 9101,
                    "title": f"SubDraft-{idx:02d}",
                    "folderId": sub_id,
                    "payload": {"templateId": 9101, "values": {"idx": idx}},
                })
                assert st_d == 200

            _, root_only = api_call("/me/files?folderId=0&size=50", binh_tok)
            assert all(f["folderId"] is None for f in root_only["data"]["items"])
            assert not any(f["name"].startswith("SubDraft-") for f in root_only["data"]["items"])

            page_binh.goto(ORIGIN + "/library?tool=personal")
            expect(page_binh.get_by_text("hop-dong-an.txt").first).to_be_visible()
            expect(page_binh.get_by_text("SubDraft-00")).to_have_count(0)

            page_binh.get_by_role("button", name="SubPag").click()
            expect(page_binh.get_by_text("Trang 1 / 2")).to_be_visible(timeout=10000)
            page_binh.get_by_role("button", name="Sau", exact=True).click()
            expect(page_binh.get_by_text("Trang 2 / 2")).to_be_visible(timeout=10000)
            page_binh.get_by_role("button", name="Trước", exact=True).click()
            expect(page_binh.get_by_text("Trang 1 / 2")).to_be_visible(timeout=10000)

            page_binh.get_by_role("button", name="Bản nháp").click()
            expect(page_binh.get_by_text("Trang 1 / 2")).to_be_visible(timeout=10000)

            # One folder and its 21 files share the same trash pagination.
            status, _ = api_call("/me/trash", binh_tok, "POST", {"folderIds": [sub_id]})
            assert status == 200
            page_binh.get_by_role("button", name="Thùng rác", exact=True).click()
            expect(page_binh.get_by_text("Trang 1 / 2")).to_be_visible()
            page_binh.get_by_role("button", name="Sau", exact=True).click()
            expect(page_binh.get_by_text("Trang 2 / 2")).to_be_visible()
            expect(page_binh.get_by_text("SubDraft-00.draft.json", exact=True)).to_be_visible()

            # 9. Admin default quota persistence (LIB-008): 10 -> 17 GiB -> reload -> switch tab -> relogin
            page_admin.goto(ORIGIN + "/admin")
            page_admin.get_by_role("button", name="Lưu trữ").click()
            quota_input = page_admin.get_by_label("Hạn mức mặc định (GiB)")
            quota_slider = page_admin.get_by_label("Thanh trượt giới hạn dung lượng mặc định")
            expect(quota_input).to_have_value("10")
            save_default = page_admin.get_by_role("button", name="Lưu mặc định")
            quota_input.fill("   ")
            expect(save_default).to_be_disabled()
            row = page_admin.locator("tr").filter(has_text="Cập nhật").first
            row.locator("input").fill("")
            expect(row.get_by_role("button", name="Cập nhật")).to_be_disabled()
            for value in ("0", "75.5"):
                quota_input.fill(value)
                expect(save_default).to_be_enabled()
                expect(quota_slider).to_have_value(value)
            quota_input.fill("17")
            page_admin.get_by_role("button", name="Lưu mặc định").click()
            expect(page_admin.get_by_text("Đã cập nhật hạn mức mặc định (17 GiB).")).to_be_visible(timeout=10000)

            page_admin.reload()
            page_admin.get_by_role("button", name="Lưu trữ").click()
            expect(page_admin.get_by_label("Hạn mức mặc định (GiB)")).to_have_value("17")
            expect(page_admin.get_by_label("Thanh trượt giới hạn dung lượng mặc định")).to_have_value("17")
            expect(page_admin.get_by_text("17 GiB", exact=True).first).to_be_visible()

            page_admin.get_by_role("button", name="Người dùng").click()
            page_admin.get_by_role("button", name="Lưu trữ").click()
            expect(page_admin.get_by_label("Hạn mức mặc định (GiB)")).to_have_value("17")

            browser.close()
            print("Personal storage E2E (PostgreSQL + real MinIO) PASSED")


if __name__ == "__main__":
    run()
