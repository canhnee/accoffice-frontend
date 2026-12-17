"""Verify PDF tools process in browser and NEVER upload file content to backend."""
import os
from io import BytesIO
from PIL import Image
from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv('ACC_TEST_ORIGIN', 'http://localhost:5173')


def make_png_bytes():
    buf = BytesIO()
    Image.new('RGB', (120, 120), color=(30, 58, 95)).save(buf, format='PNG')
    return dict(name='sample.png', mimeType='image/png', buffer=buf.getvalue())


with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    page = browser.new_page(viewport={'width': 1366, 'height': 900})
    page.set_default_timeout(10000)
    page.add_init_script("try { sessionStorage.setItem('accoffice_token', 'fixture'); } catch {}")

    history_posts = []

    def handle_api(route):
        req = route.request
        if req.url.endswith('/auth/me'):
            route.fulfill(json=dict(ok=True, data=dict(id=1, role='USER', fullName='Ke Toan', username='kt')))
            return
        if req.url.endswith('/signing/history') and req.method == 'GET':
            route.fulfill(json=dict(ok=True, data=[]))
            return
        if req.url.endswith('/signing/history') and req.method == 'POST':
            ct = req.headers.get('content-type', '')
            assert 'application/json' in ct, f'Expected metadata-only JSON, got {ct}'
            assert 'multipart/form-data' not in ct, 'PDF tool must NOT upload file content!'
            body = req.post_data_json or {}
            assert 'file' not in body, 'Body must not contain file payload'
            history_posts.append(body)
            route.fulfill(json=dict(ok=True, data=dict(
                id=len(history_posts),
                tool=body.get('tool', ''),
                filename=body.get('filename', ''),
                detail=body.get('detail', ''),
                mime=body.get('mime', 'application/pdf'),
                size=body.get('size', 0),
                hasFile=False,
                createdAt='2026-12-17T04:00:00Z',
            )))
            return
        route.fulfill(json=dict(ok=True, data=None))

    page.route(ORIGIN + '/api/**', handle_api)
    page.goto(ORIGIN + '/signing?tool=from-img')
    page.locator('input[type=file]:visible').first.set_input_files(make_png_bytes())
    page.get_by_role('button', name='Tạo PDF A4 (1 ảnh)', exact=True).click()
    expect(page.get_by_text('anh-sang-pdf-a4.pdf', exact=False)).to_be_visible()
    assert len(history_posts) == 1
    assert history_posts[0]['tool'] == 'Ảnh → PDF A4'
    assert history_posts[0]['size'] > 0
    # No download-from-server button should be rendered for metadata-only history (hasFile=false)
    expect(page.get_by_role('button', name='Tải lại từ lịch sử')).to_have_count(0)
    browser.close()
    print('PDF no-upload network verification passed')
