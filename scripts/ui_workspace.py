"""Roteiro do Workspace (layout por projeto) e da prévia isolada, na largura de um notebook (1357 px, zoom 100%).
Confere: com Navegador e Nico abertos, nada se cobre e os controles ficam acessíveis; a Sala não espreme o Canvas;
divisória arrastável com a largura salva por projeto (volta igual depois de recarregar); presets Vídeo e Código;
Modo Foco recolhe Atividade/Missão/Supervisor; o terminal não passa por baixo do Nico; e a prévia de um servidor
local roda numa origem própria, em sandbox, sem acesso à sessão do painel nem à API.
Uso: python scripts/ui_workspace.py"""
import json, os, re, sys, tempfile, threading, time
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import expect, sync_playwright
from _servico import Servico, porta_livre

fails, passes = [], 0
def check(name, ok, extra=''):
    global passes
    if ok: passes += 1
    else: fails.append(f'{name} {extra}')
    print(('OK    ' if ok else 'FALHA ') + name + (f'  [{extra}]' if extra != '' and not ok else ''))

# "Servidor de desenvolvimento" do projeto: uma página que tenta alcançar o painel.
site = tempfile.mkdtemp(prefix='cr-ws-site-')
open(os.path.join(site, 'index.html'), 'w', encoding='utf-8').write('<!doctype html><title>Meu site</title><h1>Prévia do meu site</h1><button id="b">Botão do site</button>')
class Quiet(SimpleHTTPRequestHandler):
    project = None
    def log_message(self, *a): pass
    def do_GET(self):
        if self.path == '/api/projects':
            value = {'projects': [{'id': 'site-a', 'dir': self.project}]}
        elif self.path == '/api/projects/site-a/selection':
            value = {'selection': {'schemaVersion': 1, 'projectId': 'site-a', 'compositionPath': 'cenas/abertura.html',
                                   'currentTime': 8.125, 'target': {'hfId': 'titulo'}}}
        else:
            return super().do_GET()
        data = json.dumps(value).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)
dev = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=site)); dev_port = dev.server_address[1]
threading.Thread(target=dev.serve_forever, daemon=True).start()

def wait_until(condition, description, timeout=10):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if condition():
            return
        time.sleep(0.05)
    raise AssertionError(description)

def rect(pg, sel): return pg.evaluate(f"(() => {{ const e = document.querySelector({json.dumps(sel)}); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return {{ x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }} }})()")
def overlap(a, b): return a and b and not (a['r'] <= b['x'] + 1 or b['r'] <= a['x'] + 1 or a['b'] <= b['y'] + 1 or b['b'] <= a['y'] + 1)
def inview(pg, sel, W, H):
    r = rect(pg, sel); return bool(r) and r['x'] >= 0 and r['r'] <= W + 1 and r['y'] >= 0 and r['b'] <= H + 1 and r['w'] > 0

W, H = 1357, 760
with Servico(falsos=['codex.exe'], env_extra={'CODE_ROOM_PREVIEW_PORT': str(porta_livre())}) as servico:
    api = servico.api
    Quiet.project = servico.proj
    static_index = os.path.join(servico.proj, 'index.html')
    with open(static_index, 'w', encoding='utf-8') as f:
        f.write('<!doctype html><h1>Prévia inicial</h1>')
    pa = api('projects', {'name': 'Site A', 'path': servico.proj.replace(chr(92), '/'), 'area': 'Programação'})
    pb_dir = tempfile.mkdtemp(prefix='cr-ws-b-'); pb = api('projects', {'name': 'Vídeo B', 'path': pb_dir.replace(chr(92), '/'), 'area': 'Programação'})
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True)
        ctx = browser.new_context(viewport={'width': W, 'height': H})
        ctx.add_init_script("try { localStorage.setItem('cr.onb', JSON.stringify({setupDone:true,tourDone:true,helloSeen:true})); localStorage.setItem('cr.project', %s); } catch (e) {}" % json.dumps(pa['id']))
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'status of 4' not in m.text and 'CORS policy' not in m.text and 'ERR_FAILED' not in m.text else None)   # o bloqueio da prévia tentando a API é o esperado
        pg.goto(f'{servico.base}/#{servico.key}'); pg.wait_for_selector('.top-right', timeout=15000)
        pg.evaluate("crGo('room')")

        # 1) Navegador + Nico abertos, padrão: o Nico encaixa ao lado (não cobre a prévia)
        pg.bring_to_front()
        with pg.expect_response(lambda res: 'preview-info?revision=1' in res.url and res.ok, timeout=45000):
            pg.click('[data-act=browser-toggle]')
        static_heading = pg.frame_locator('#browser-dock iframe.bd-iframe').locator('h1')
        expect(static_heading).to_have_text('Prévia inicial')
        check('Navegador abre diretamente o index.html do projeto', True)
        with open(static_index, 'w', encoding='utf-8') as f:
            f.write('<!doctype html><h1>Prévia atualizada ao salvar</h1>')
        expect(static_heading).to_have_text('Prévia atualizada ao salvar', timeout=10000)
        check('Auto mostra uma edição salva sem esperar tarefa concluir', True)
        auto = pg.locator('#browser-dock [data-bd=auto]')
        auto.click()
        expect(auto).to_have_attribute('aria-pressed', 'false')
        with open(static_index, 'w', encoding='utf-8') as f:
            f.write('<!doctype html><h1>Prévia pausada</h1>')
        pg.wait_for_timeout(1900)  # janela maior que o intervalo de consulta
        expect(static_heading).to_have_text('Prévia atualizada ao salvar')
        auto.click()
        expect(static_heading).to_have_text('Prévia pausada', timeout=10000)
        check('Auto respeita a pausa e busca a versão atual ao voltar', True)
        pg.click('[data-act=asst-toggle]'); pg.wait_for_selector('#chat:not([hidden])'); pg.wait_for_selector('#shell.ws-nico-dock.main-narrow')
        wait_until(lambda: not overlap(rect(pg, '#chat'), rect(pg, '#browser-dock')), 'Navegador e Nico encaixados')
        rc, rb, rm = rect(pg, '#chat'), rect(pg, '#browser-dock'), rect(pg, '.main')
        check('Navegador e Nico abertos: o Nico encaixa ao lado e não cobre o Navegador', rc and rb and not overlap(rc, rb) and rc['r'] >= W - 2, (rc, rb))
        check('o Navegador tem largura útil e seus controles ficam visíveis', rb and rb['w'] >= 360 and inview(pg, '#browser-dock .bd-url', W, H) and inview(pg, '#browser-dock [data-bd=reload]', W, H), rb)
        check('o campo do Nico e o Enviar ficam visíveis', inview(pg, '#mission', W, H) and inview(pg, '#send', W, H))
        check('a página não fica por baixo do Navegador nem do Nico', rm and rm['r'] <= rb['x'] + 2, (rm, rb))
        cols = pg.evaluate("(() => { const c = document.querySelector('.cols.c-2-1'); return c ? getComputedStyle(c).gridTemplateColumns.split(' ').length : 0 })()")
        check('Sala estreita: a coluna lateral vai para baixo em vez de espremer o Canvas', cols == 1, cols)
        check('sem rolagem lateral', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        focus = pg.locator('#browser-dock [data-bd=expand]')
        focus.click()
        expect(focus).to_have_attribute('aria-pressed', 'true')
        expect(pg.locator('#chat')).to_be_hidden()
        focus.click()
        expect(pg.locator('#chat')).to_be_visible()
        check('Modo Foco da prévia recolhe o Nico e restaura o painel ao sair', True)

        # 2) Prévia de um servidor local: origem própria, sandbox, sem sessão nem API do painel
        pg.fill('#browser-dock .bd-url', f'http://localhost:{dev_port}/#project/site-a'); pg.keyboard.press('Enter')
        ifr = pg.locator('#browser-dock iframe.bd-iframe').first
        expect(ifr).to_have_attribute('src', re.compile(rf'/lp/{dev_port}/|127\.0\.0\.1:{dev_port}/'))
        src, sb = ifr.get_attribute('src') or '', ifr.get_attribute('sandbox') or ''
        # servidor que aceita moldura abre direto na própria origem (como no Chrome); os que proíbem seguem pelo proxy /lp
        check('a prévia abre numa origem própria, não na do painel', src.startswith('http://127.0.0.1:') and f':{servico.port}/' not in src and ('/lp/' in src or src.startswith(f'http://127.0.0.1:{dev_port}/')), src[:80])
        check('o iframe da prévia tem sandbox', 'allow-scripts' in sb and 'allow-top-navigation' not in sb, sb)
        expect(pg.frame_locator('#browser-dock iframe.bd-iframe').locator('h1')).to_have_text(re.compile('do meu site$'), timeout=12000)
        fr = next((f for f in pg.frames if '/lp/' in (f.url or '') or (f.url or '').startswith(f'http://127.0.0.1:{dev_port}/')), None)
        if fr:
            fr.wait_for_selector('h1', timeout=8000)
            probe = fr.evaluate("""async () => {
              const out = { title: document.title, keys: Object.keys(sessionStorage), parent: 'bloqueado', api: 'bloqueado' };
              try { out.parent = window.parent.document.title; } catch (e) {}
              try { const r = await fetch(%s + '/api/state'); out.api = r.status; } catch (e) {}
              return out; }""" % json.dumps(servico.base))
            check('a prévia mostra o site do projeto', probe['title'] == 'Meu site', probe)
            check('de dentro da prévia: não lê a sessão do painel nem o painel', probe['keys'] == [] and probe['parent'] == 'bloqueado', probe)
            check('de dentro da prévia: a API do painel recusa', probe['api'] in ('bloqueado', 401, 403), probe)
        else: check('a prévia carregou no iframe', False, [f.url for f in pg.frames])

        selection = api(f'browser/studio-selection?projectId={pa["id"]}&port={dev_port}&studioId=site-a')
        check('API lê a seleção só se o projeto corresponde à pasta em foco', selection.get('selection') == {'composition': 'cenas/abertura.html', 'time': 8.125, 'target': 'titulo'}, selection)
        check('API recusa seleção de outro projeto', api(f'browser/studio-selection?projectId={pb["id"]}&port={dev_port}&studioId=site-a') == {'selection': None})
        pg.locator('#browser-dock [data-bd=tweak]').click()
        review = pg.locator('#browser-dock .bd-tweak')
        review.locator('[name=scene]').fill('Abertura')
        review.locator('[name=time]').fill('00:08')
        review.locator('[name=region]').fill('Legenda inferior')
        review.locator('[data-bd=save-review]').click()
        review.locator('[name=note]').fill('Subir a legenda')
        review.locator('button[type=submit]').click()
        expect(pg.locator('#mission')).to_have_value(re.compile('Subir a legenda'))
        draft = pg.input_value('#mission')
        check('Ajustar prepara rascunho com cena, tempo e região', all(s in draft for s in ('Subir a legenda', 'Abertura', '00:08', 'Legenda inferior')) and not api('state')['runs'], draft)
        pg.fill('#mission', '')
        pg.locator('#browser-dock [data-bd=tweak]').click()
        review.locator('[name=time]').fill('')
        review.locator('[name=scene]').fill('')
        review.locator('[name=note]').fill('Ajustar o título')
        review.locator('button[type=submit]').click()
        expect(pg.locator('#mission')).to_have_value(re.compile(r'8\.125 s'))
        check('HyperFrames preenche composição e tempo da seleção', 'cenas/abertura.html' in pg.input_value('#mission'))
        pg.fill('#mission', '')

        # 3) Divisória: arrastar o Navegador, recarregar e voltar igual (salvo por projeto)
        g = rect(pg, '#browser-dock > .ws-grip'); w0 = rect(pg, '#browser-dock')['w']
        pg.mouse.move(g['x'] + 4, g['y'] + g['h'] / 2); pg.mouse.down(); pg.mouse.move(g['x'] + 60, g['y'] + g['h'] / 2, steps=6); pg.mouse.up()
        wait_until(lambda: api('state').get('workspace', {}).get(pa['id'], {}).get('preset') == 'personalizado', 'layout salvo no servidor')
        w1 = rect(pg, '#browser-dock')['w']
        check('arrastar a divisória muda a largura do Navegador', w1 < w0 - 30, (w0, w1))
        pg.reload(); pg.wait_for_selector('.top-right', timeout=15000)
        if pg.locator('#browser-dock:not([hidden])').count() == 0: pg.click('[data-act=browser-toggle]')
        if pg.locator('#chat:not([hidden])').count() == 0: pg.click('[data-act=asst-toggle]')
        pg.wait_for_selector('#shell.ws-nico-dock'); w2 = rect(pg, '#browser-dock')['w']
        check('depois de recarregar, o layout volta como deixei', abs(w2 - w1) < 4, (w1, w2))
        clean = browser.new_context(viewport={'width': W, 'height': H})
        clean.add_init_script("localStorage.setItem('cr.onb', JSON.stringify({setupDone:true,tourDone:true,helloSeen:true})); localStorage.setItem('cr.project', %s)" % json.dumps(pa['id']))
        fresh = clean.new_page()
        fresh.goto(f'{servico.base}/#{servico.key}')
        expect(fresh.locator('[data-act=ws-menu]')).to_contain_text('Personalizado')
        check('o layout vem do servidor em um navegador sem dados locais', fresh.evaluate("!localStorage.getItem('cr.ws')"))
        clean.close()
        pg.locator('#browser-dock [data-bd=restore-review]').click()
        pg.wait_for_selector('#browser-dock .bd-tweak:not([hidden])')
        check('Retomar revisão recupera o ponto salvo depois de recarregar', review.locator('[name=time]').input_value() == '00:08' and review.locator('[name=region]').input_value() == 'Legenda inferior')
        pg.locator('#browser-dock [data-bd=tweak]').click()
        g = rect(pg, '#browser-dock > .ws-grip'); pg.focus('#browser-dock > .ws-grip'); pg.keyboard.press('ArrowRight'); wait_until(lambda: rect(pg, '#browser-dock')['w'] < w2 - 10, 'largura após pressionar a seta')
        check('a divisória também funciona pelo teclado (setas)', rect(pg, '#browser-dock')['w'] < w2 - 10, rect(pg, '#browser-dock'))

        # 4) Modo Foco e presets
        pg.click('[data-act=ws-menu]'); pg.click('[data-act=ws-focus]'); pg.wait_for_selector('#shell.ws-focus')
        check('Modo Foco recolhe Atividade, Missão e Supervisor', pg.locator('.activity-card:visible').count() == 0)
        pg.click('[data-act=ws-menu]'); pg.click('[data-act=ws-preset][data-id=video]'); pg.wait_for_selector('#shell.ws-bd-center')
        wait_until(lambda: rect(pg, '#browser-dock')['w'] > W * 0.5, 'largura final do Espaço Vídeo')
        rb, rc = rect(pg, '#browser-dock'), rect(pg, '#chat')
        check('Espaço Vídeo: a prévia ocupa o centro e o Nico fica ao lado', rb and rc and rb['w'] > W * 0.5 and not overlap(rb, rc) and 'Vídeo' in pg.inner_text('[data-act=ws-menu]'), (rb, rc))
        n_ifr = pg.locator('#browser-dock iframe').count()
        pg.click('#ws-tabs [data-peek=page]'); pg.wait_for_selector('#shell.ws-peek-page')
        check('com a prévia no centro, a aba Página mostra a página sem fechar a prévia', pg.is_visible('#view') and pg.evaluate("getComputedStyle(document.getElementById('browser-dock')).visibility") == 'hidden' and pg.locator('#browser-dock iframe').count() == n_ifr, (pg.is_visible('#view'), pg.evaluate("[getComputedStyle(document.getElementById('browser-dock')).visibility, document.getElementById('shell').className, !!document.getElementById('ws-tabs')]"), pg.locator('#browser-dock iframe').count()))
        pg.click('#ws-tabs [data-peek=browser]'); pg.wait_for_selector('#shell:not(.ws-peek-page)')
        check('a aba Prévia traz a prévia de volta', pg.evaluate("getComputedStyle(document.getElementById('browser-dock')).visibility") == 'visible')
        pg.click('[data-act=ws-menu]'); pg.click('[data-act=ws-preset][data-id=codigo]'); pg.wait_for_selector('#term-dock:not([hidden])', timeout=30000)
        rt, rc = rect(pg, '#term-dock'), rect(pg, '#chat')
        check('Espaço Código: terminal aberto e sem passar por baixo do Nico', rt and rc and rt['r'] <= rc['x'] + 2, (rt, rc))

        # 5) Por projeto: o outro projeto tem o próprio layout
        atual = pg.input_value('#project-select'); outro = pa['id'] if atual == pb['id'] else pb['id']
        pg.select_option('#project-select', outro); expect(pg.locator('[data-act=ws-menu]')).to_contain_text('Padrão')
        check('outro projeto abre com o layout dele (Padrão)', 'Padrão' in pg.inner_text('[data-act=ws-menu]'), pg.inner_text('[data-act=ws-menu]'))
        pg.select_option('#project-select', atual); expect(pg.locator('[data-act=ws-menu]')).to_contain_text('Código')
        check('voltar ao projeto traz o layout salvo dele', 'Código' in pg.inner_text('[data-act=ws-menu]'))
        # 6) Ctrl+K: “Espaço Vídeo”
        pg.evaluate("document.activeElement?.blur()"); pg.keyboard.press('Control+k')   # dentro do terminal o Ctrl+K é do shell
        pg.wait_for_selector('.pal-q', state='visible', timeout=5000); pg.fill('.pal-q', 'espaço vídeo'); pg.keyboard.press('Enter')
        expect(pg.locator('[data-act=ws-menu]')).to_contain_text('Vídeo')
        check('Ctrl+K aplica o Espaço Vídeo', 'Vídeo' in pg.inner_text('[data-act=ws-menu]'), (pg.inner_text('[data-act=ws-menu]'), pg.evaluate("[window.crWorkspace?.state?.preset, document.querySelector('.pal-box') ? 'paleta aberta' : 'paleta fechada', document.activeElement?.className]")))
        pg.click('[data-act=ws-menu]'); pg.click('[data-act=ws-reset]'); expect(pg.locator('[data-act=ws-menu]')).to_contain_text('Padrão')
        check('Restaurar o padrão volta ao layout padrão', 'Padrão' in pg.inner_text('[data-act=ws-menu]'))
        pg.screenshot(path=os.path.join(tempfile.gettempdir(), 'ws-final.png'))
        check('sem erro de console', not errs, errs[:3])
        browser.close()
dev.shutdown()
print(f'\n{passes} verificações ok, {len(fails)} falha(s)')
for f in fails: print('  - ' + f)
sys.exit(1 if fails else 0)
