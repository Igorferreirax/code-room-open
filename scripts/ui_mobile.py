"""Fluxo do aparelho pareado, com serviço temporário e CLI simulada."""
import sys
import time
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from _servico import Servico

sys.stdout.reconfigure(encoding='utf-8')

with Servico(copiar_app=True, timeout_api=30) as servico:
    api = servico.api
    project = api('projects', {'name': 'Cortes', 'path': servico.proj, 'area': 'Programação'})
    agent = api('agents', {
        'name': 'Editor', 'role': 'Editor', 'room': 'Programação', 'provider': 'codex',
        'instructions': 'Prepare a prévia.', 'mode': 'write', 'skillIds': [],
    })
    first = api('tasks', {
        'projectId': project['id'], 'agentId': agent['id'], 'requestId': str(uuid4()),
        'objective': 'Primeiro corte [[fake write=previa.html:<h1>Primeiro</h1>]]',
    })
    second = api('tasks', {
        'projectId': project['id'], 'agentId': agent['id'], 'requestId': str(uuid4()),
        'objective': 'Segundo corte [[fake write=segundo.html:<h1>Segundo</h1>]]',
    })
    deadline = time.monotonic() + 35
    while time.monotonic() < deadline:
        if all(api('tasks/' + task['id'])['status'] == 'completed' for task in (first, second)):
            break
        time.sleep(.3)
    else:
        raise AssertionError('As tarefas simuladas não concluíram.')

    code = api('devices/pair-code', {})['code']
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        context.add_init_script("""
            if (window.top === window) {
                localStorage.setItem('cr.prefs', '{"mediaOnlyReview":false}');
                Object.defineProperty(crypto, 'randomUUID', {value: undefined});
            }
        """)
        page = context.new_page()
        errors, forbidden = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('response', lambda r: forbidden.append(r.url.split('/api/')[-1]) if '/api/' in r.url and r.status >= 400 else None)
        page.goto(f'{servico.base}/#pair={code}')
        expect(page.locator('#shell.device-ui')).to_be_visible(timeout=15000)
        nav = page.locator('#rail')
        expect(nav.locator('button')).to_have_text(['Hoje', 'Tarefas', 'Entregas', 'Nico'])
        expect(page.get_by_role('heading', name='Hoje')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

        nav.get_by_role('button', name='Tarefas').click()
        page.locator(f'.mobile-row[data-id="{first["id"]}"]').click()
        expect(page.get_by_role('heading', name='Tarefa', exact=True)).to_be_visible()
        page.get_by_role('button', name='Ver entrega', exact=True).click()
        expect(page.frame_locator('.dl-prev iframe').get_by_text('Primeiro')).to_be_visible()
        expect(page.locator('[data-act=open-in-browser]')).to_have_count(0)
        page.get_by_role('button', name='Aprovar', exact=True).click()
        expect(page.get_by_text('Aprovada', exact=True).last).to_be_visible()
        assert api('tasks/' + first['id'])['review']['status'] == 'approved'

        nav.get_by_role('button', name='Hoje').click()
        page.get_by_role('button', name='Ver 1 entrega para revisar').click()
        expect(page.frame_locator('.dl-prev iframe').get_by_text('Segundo')).to_be_visible()
        page.locator('#review-note').fill('Encurte a abertura.')
        page.get_by_role('button', name='Pedir ajustes').click()
        expect(page.get_by_role('heading', name='Tarefa', exact=True)).to_be_visible()
        review = api('tasks/' + second['id'])['review']
        assert review['status'] == 'changes_requested' and review['note'] == 'Encurte a abertura.'

        nav.get_by_role('button', name='Nico').click()
        expect(page.locator('#chat')).to_be_visible()
        expect(page.locator('#chat [data-act=asst-ai]')).to_have_count(0)
        page.locator('#mission').fill('/status')
        page.get_by_role('button', name='Enviar mensagem').click()
        expect(page.locator('#asst-log .as-msg.ai')).to_be_visible(timeout=12000)
        expect(page.locator('#mission')).to_have_value('')
        assert not errors and not forbidden, (errors, forbidden)
        browser.close()

print('OK: quatro destinos, prévia e aprovação, pedido de ajuste, Nico e envio sem randomUUID.')
