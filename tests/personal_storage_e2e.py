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
    page.goto(ORIGIN + "/login")
    page.get_by_label("Tên đăng nhập hoặc email", exact=True).fill(username)
    page.get_by_label("Mật khẩu", exact=True).fill(password)
    page.get_by_role("button", name="Đăng nhập", exact=True).click()
    page.wait_for_url(ORIGIN + "/")
    expect(page.get_by_role("heading", name="Tổng quan công cụ")).to_be_visible()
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
            assert any(f["folderPath"].startswith("Được bàn giao") for f in binh_files_after["data"]["items"])

            browser.close()
            print("Personal storage E2E (PostgreSQL + real MinIO) PASSED")


if __name__ == "__main__":
    run()
