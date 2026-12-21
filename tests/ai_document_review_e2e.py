"""Run against a disposable test instance with ACC_TEST_ORIGIN and ACC_TEST_ADMIN/PASSWORD."""
import os
from datetime import datetime, timezone, timedelta
from uuid import uuid4
from playwright.sync_api import expect, sync_playwright
from ai_rag_e2e import api, toggle_source, login_with_credentials

origin = os.environ["ACC_TEST_ORIGIN"]
with sync_playwright() as pw:
    b=pw.chromium.launch(channel=os.getenv('ACC_TEST_BROWSER', 'msedge'),headless=True)
    p=b.new_page()
    p.set_default_timeout(7000)
    p.on('response',lambda r: print(r.status, r.url[:95]) if r.status>=400 else None)
    p.goto(origin+'/login')
    login_with_credentials(p,origin,os.environ['ACC_TEST_ADMIN'], os.environ['ACC_TEST_PASSWORD'])
    marker='D41-'+uuid4().hex[:6]
    a=api(p,'/articles','POST',{'title':marker,'bodyMarkdown':'# Điều 2\n\nNội dung thử riêng.\n# Điều 20\n\nĐoạn không liên quan.'})
    try:
        p.goto(origin+'/admin?tab=ai')
        row=p.get_by_test_id('ai-knowledge-source').filter(has_text=marker)
        expect(row).to_be_visible(timeout=10000)
        toggle_source(p,row,a['id'],marker,True)
        expect(row).to_have_attribute("data-source-status","READY",timeout=30000)
        row.get_by_text('Hiệu lực',exact=True).click()
        d=p.get_by_role('dialog')
        d.get_by_label('Mã dùng chung').fill(marker)
        d.get_by_label('Từ ngày').fill('2025-01-01')
        day = datetime.now(timezone(timedelta(hours=7))).date().isoformat()
        d.get_by_label('Đến hết ngày').fill('2099-12-31')
        with p.expect_response(lambda r: '/documents/' in r.url and r.request.method=='PUT') as r:
            d.get_by_text('Lưu hiệu lực').click()
        assert r.value.ok
        print('Admin OK')
        for path,width in [('/ai',1280),('/',375)]:
            p.set_viewport_size({'width':width,'height':800})
            p.goto(origin+path)
            if path=='/': p.get_by_label('Mở Trợ lý AI').click()
            bell = p.get_by_role('button', name='Tùy chọn và nhắc hạn')
            bell.click()
            d = p.get_by_role('dialog')
            excel = d.get_by_label('Dùng Excel mặc định')
            if path == '/ai':
                if not excel.is_checked(): excel.click()
                expect(excel).to_be_checked()
                d.get_by_label('Văn bản cần nhắc').select_option(label=marker+' · 31/12/2099')
                d.get_by_label('Thời điểm nhắc').fill(day+'T00:00')
                d.get_by_text('Lưu lịch').click()
                expect(d.get_by_text('Đến hạn nhắc',exact=False)).to_be_visible()
                d.get_by_text('Tắt nhắc').click()
                expect(d.get_by_text('Tắt nhắc')).to_have_count(0)
            else:
                expect(excel).to_be_checked()
                excel.click()
                expect(excel).not_to_be_checked()
            d.get_by_text('Đóng',exact=True).click()
            if path == '/ai':
                p.get_by_test_id('ai-chat-input').fill('Xuất kết quả vừa lọc')
                p.get_by_test_id('ai-send').click()
                expect(p.get_by_text('trong cuộc trò chuyện này', exact=False).first).to_be_visible()
            p.get_by_text('Tra văn bản',exact=True).first.click()
            d.locator('select').select_option(label=marker+' · '+marker)
            d.get_by_placeholder('Ví dụ, Điều 2').fill('dieu 2')
            d.get_by_text('Đồng ý và tra cứu').click()
            expect(d.locator('blockquote')).to_have_text('Điều 2 Nội dung thử riêng.')
            expect(d).to_contain_text('01/01/2025')
            assert d.evaluate('el => el.scrollWidth <= el.clientWidth')
            if path=='/':
                api(p,f"/admin/ai/knowledge/ARTICLE/{a['id']}?enabled=false",'PUT')
                d.get_by_text('Mở đoạn nguồn').click()
                expect(d.get_by_role('alert')).to_contain_text('Không xác minh')
                expect(d.locator('blockquote')).to_have_count(0)
            else:
                d.get_by_text('Mở đoạn nguồn').click()
                expect(d.get_by_text('Thu gọn',exact=True)).to_be_visible()
            d.get_by_text('Đóng',exact=True).click()
            print(path,width,'OK')
    finally:
        api(p,f"/articles/{a['id']}",'DELETE')
        b.close()
