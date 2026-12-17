"""Run with Vite on 5173, Edge, Playwright, python-docx and PyMuPDF."""
import os
from io import BytesIO
from docx import Document
from docx.shared import Mm, Pt
from playwright.sync_api import sync_playwright
import pymupdf


def sample(lines, manual=False):
    doc = Document()
    section = doc.sections[0]
    section.page_width, section.page_height = Mm(210), Mm(297)
    section.top_margin = section.bottom_margin = Mm(20)
    for i in range(lines):
        if manual and i == 1:
            doc.add_page_break()
        p = doc.add_paragraph(f'Line {i:03} ghi chú')
        p.paragraph_format.line_spacing = Pt(18)
        p.paragraph_format.space_after = Pt(0)
    data = BytesIO()
    doc.save(data)
    return dict(name=f'{lines}.docx', mimeType='application/octet-stream', buffer=data.getvalue())


ORIGIN = os.getenv('ACC_TEST_ORIGIN', 'http://localhost:5173')

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge')
    page = browser.new_page()
    page.set_default_timeout(8000)
    page.add_init_script("try { sessionStorage.setItem('accoffice_token', 'fixture'); } catch {}")
    network_posts = []

    def handle_api(route):
        req = route.request
        if req.method == 'POST':
            ct = req.headers.get('content-type', '')
            assert 'multipart/form-data' not in ct, f'Unexpected file upload: {ct}'
            network_posts.append((req.url, ct, req.post_data))
        if req.url.endswith('/signing/history') and req.method == 'GET':
            route.fulfill(json=dict(ok=True, data=[]))
            return
        if req.url.endswith('/signing/history') and req.method == 'POST':
            body = req.post_data_json or {}
            route.fulfill(json=dict(ok=True, data=dict(
                id=1, tool=body.get('tool', ''), filename=body.get('filename', ''),
                detail=body.get('detail', ''), mime='application/pdf', size=0, hasFile=False,
                createdAt='2026-12-17T04:00:00Z')))
            return
        route.fulfill(json=dict(ok=True, data=dict(
            id=1, role='ADMIN', fullName='Admin', username='admin')))

    page.route(ORIGIN + '/api/**', handle_api)
    page.goto(ORIGIN + '/signing?tool=word-pdf')
    for lines, manual, count in [(41, False, 1), (2, True, 2), (80, False, 2)]:
        page.locator('input[accept=".docx,.doc,.odt"]').set_input_files(sample(lines, manual))
        button = page.get_by_role('button', name='In / Lưu PDF A4')
        button.wait_for()
        frame = page.locator('iframe[title="Xem trước Word để lưu PDF"]').element_handle().content_frame()
        frame.evaluate("window.print = () => { window.printed = true }")
        button.click()
        assert frame.evaluate('window.printed')
        # CDP prints the top-level frame. Use the exact rendered document and force browser furniture on.
        target = browser.new_page()
        target.set_content(frame.content())
        options = dict(format='A4', prefer_css_page_size=True, display_header_footer=True,
                       margin=dict(top='12mm', bottom='12mm', left='12mm', right='12mm'))
        if lines == 41:
            target.set_content('<title>AccOffice</title>Control')
            with pymupdf.open(stream=target.pdf(**options), filetype='pdf') as control:
                assert 'AccOffice' in control[0].get_text()
            target.set_content(frame.content())
        pdf = target.pdf(**options)
        with pymupdf.open(stream=pdf, filetype='pdf') as result:
            text = ''.join(p.get_text() for p in result)
            print(lines, 'lines', len(result), 'pages', text[-60:])
            assert text.splitlines() == [f'Line {i:03} ghi chú' for i in range(lines)]
            assert len(result) == count
            if manual:
                assert 'Line 001' in result[1].get_text()
        target.close()
    browser.close()
