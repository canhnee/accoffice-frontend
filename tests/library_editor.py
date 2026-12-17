"""Run with Python Playwright and Edge on the local Vite server. All API calls use fixtures."""
import os
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

ORIGIN = os.getenv('ACC_TEST_ORIGIN', 'http://localhost:5173')


def check(page):
    files = [dict(id=1, section='phanmem', name='driver.zip', size=123,
                  prefixPath='Chung/Driver', internal=False, createdAt='2026-12-16T07:00:00Z')]
    uploads = []
    articles = []

    def fixture(route):
        req = route.request
        path = req.url.split('/api/')[-1]
        data = None
        if path == 'auth/me':
            data = dict(id=10, role='ADMIN', fullName='Admin', username='admin')
        elif path == 'files/banks':
            data = {'MB': 'MBBank · Ngân hàng TMCP Quân đội', 'NAB': 'NamABank · Ngân hàng TMCP Nam Á'}
        elif path.startswith('files/folders'):
            qs = parse_qs(urlparse(req.url).query)
            sec = qs.get('section', ['phanmem'])[0]
            paths = set()
            for f in files:
                if f['section'] == sec and f.get('prefixPath'):
                    parts = f['prefixPath'].split('/')
                    for i in range(1, len(parts) + 1):
                        paths.add('/'.join(parts[:i]))
            data = sorted(paths)
        elif path.startswith('files/search'):
            qs = parse_qs(urlparse(req.url).query)
            sec = qs.get('section', ['phanmem'])[0]
            folder = qs.get('folder', [''])[0]
            q = qs.get('q', [''])[0].lower()
            matched = [
                f for f in files
                if f['section'] == sec
                and (not folder or f['prefixPath'] == folder or f['prefixPath'].startswith(folder + '/'))
                and (not q or q in f['name'].lower() or q in f['prefixPath'].lower())
            ]
            data = dict(items=matched, totalElements=len(matched), totalPages=1 if matched else 0,
                        totalSize=sum(f['size'] for f in matched), branchCount=len(matched))
        elif path.startswith('files?section='):
            data = [f for f in files if f['section'] == path.split('=')[-1]]
        elif path == 'files/presign':
            uploads.append(req.post_data_json)
            data = dict(id=10 + len(uploads), uploadUrl=ORIGIN + '/api/mock-upload')
        elif path.endswith('/complete'):
            item = uploads[-1]
            files.append(dict(item, id=10 + len(uploads), name=item['fileName'], createdAt='2026-12-16T07:00:00Z'))
        elif path.startswith('articles/search'):
            qs = parse_qs(urlparse(req.url).query)
            q = qs.get('q', [''])[0].lower()
            matched = [a for a in articles if not q or q in a['title'].lower() or q in a['bodyMarkdown'].lower()]
            data = dict(items=[dict(id=a['id'], title=a['title'], updatedAt=a['updatedAt']) for a in matched],
                        totalElements=len(matched), totalPages=1 if matched else 0)
        elif path.startswith('articles/') and path.split('/')[-1].isdigit():
            aid = int(path.split('/')[-1])
            data = next((a for a in articles if a['id'] == aid), None)
        elif path == 'articles':
            if req.method == 'POST':
                articles.append(dict(req.post_data_json, id=1, updatedAt='2026-12-16T07:00:00Z'))
                data = articles[-1]
            else:
                data = articles
        route.fulfill(json={'ok': True, 'data': data})

    page.route(ORIGIN + '/api/**', fixture)
    page.add_init_script("try { sessionStorage.setItem('accoffice_token', 'fixture'); } catch {}")
    page.goto(ORIGIN + '/library?tool=upload')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def combo(name):
        return page.get_by_role('combobox', name=name, exact=True)

    def nav(name):
        page.get_by_role('navigation', name='Thư viện').get_by_role('link', name=name, exact=True).click()

    def send(target):
        page.locator('input[type=file]:visible').set_input_files(
            dict(name='example.pdf', mimeType='application/pdf', buffer=b'example'))
        button('Bắt đầu tải').click()
        expect(page.get_by_text('Đã tải lên 1 tệp.', exact=True)).to_be_visible()
        assert uploads[-1]['prefixPath'] == target

    combo('Thư mục đích').select_option('Chung/Driver')
    send('Chung/Driver')
    combo('Thư mục đích').select_option('Chung')
    button('Tạo thư mục mới').click()
    new = page.get_by_label('Tên thư mục mới')
    new.fill('Driver')
    expect(page.get_by_role('alert')).to_contain_text('đã có')
    new.fill('Hồ sơ')
    send('Chung/Hồ sơ')
    expect(combo('Thư mục đích')).to_have_value('Chung/Hồ sơ')
    combo('Kho đích').select_option('bank')
    page.set_viewport_size({"width": 1260, "height": 480})
    button('Ngân hàng Chọn ngân hàng').click()
    for height in (480, 800, 445):
        page.set_viewport_size({"width": 1260, "height": height})
        page.wait_for_function("""() => {
            const input = document.querySelector('[cmdk-input]');
            const box = input.getBoundingClientRect();
            return box.top >= document.querySelector('header').getBoundingClientRect().bottom
                && box.bottom <= innerHeight
                && document.elementFromPoint(box.left + 10, box.top + 10) === input;
        }""", timeout=2500)
    page.set_viewport_size({"width": 1260, "height": 800})
    page.locator('[cmdk-input]:visible').fill('quan doi')
    page.keyboard.press('Enter')
    send('MB')
    nav('Biểu mẫu ngân hàng')
    button('Ngân hàng Tất cả ngân hàng').click()
    page.get_by_role('option', name='NAB', exact=False).click()
    expect(page.get_by_text('Không có tệp khớp bộ lọc.')).to_be_visible()
    button('Ngân hàng NAB · NamABank').click()
    page.keyboard.press('Escape')

    nav('Hướng dẫn')
    button('Viết hướng dẫn').click()
    page.get_by_label('Tiêu đề', exact=True).fill('Bài thử')
    body = page.get_by_label('Nội dung Markdown')
    body.fill('Hướng dẫn')
    body.press('Control+a')
    button('In đậm').click()
    expect(page.locator('article strong')).to_have_text('Hướng dẫn')
    button('Xem trước').click()
    expect(body).to_be_hidden()
    button('Soạn').click()
    expect(body).to_have_value('**Hướng dẫn**')
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    button('Lưu bài').click()
    expect(button('Sửa bài')).to_be_visible()
    assert articles[0]['bodyMarkdown'] == '**Hướng dẫn**'


if __name__ == '__main__':
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='msedge')
        check(browser.new_page())
        browser.close()
        print('Library editor and picker checks passed')
