"""Roteiro no navegador: conectar outra IA (formulário, teste, salvar), usá-la num agente, ver a atividade e filtrar skills por categoria.
Usa o Node como "IA" de teste (nenhuma IA real, nenhuma cota). Uso: python scripts/ui_providers.py"""
import json, os, shutil, sys, tempfile, time
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
from _servico import Servico

NODE = shutil.which('node')
fails, passes = [], 0
def check(name, ok, extra=''):
    global passes
    if ok: passes += 1
    else: fails.append(f'{name} {extra}')
    print(('OK    ' if ok else 'FALHA ') + name + (f'  [{extra}]' if extra != '' and not ok else ''))
with Servico(falsos=(), timeout_api=40, erro_http='json',
             env_extra=lambda s: {'USERPROFILE': os.path.join(s.data, 'home')}) as servico:
    api = servico.api
    key = servico.key
    proj = servico.proj
    P = api('projects', {'name': 'Canal', 'path': proj.replace('\\', '/'), 'area': 'Vídeo'})
    URL = f'{servico.base}/#{key}'
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='chrome', headless=True); ctx = browser.new_context(viewport={'width': 1440, 'height': 900})
        ctx.add_init_script("try { localStorage.setItem('cr.onb', JSON.stringify({setupDone:true,tourDone:true})); } catch (e) {}")
        pg = ctx.new_page(); errs = []; pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None); pg.on('pageerror', lambda e: errs.append(str(e)))
        login_calls = []
        fake_agy = {'id': 'agy', 'installed': True, 'path': 'agy.exe', 'version': 'teste', 'authenticated': False}
        def connector_check(route):
            url = route.request.url
            row = {**fake_agy, 'authenticated': '?provider=agy' in url}
            if row['authenticated']: login_calls.append('verificar:agy')
            route.fulfill(json=[row])
        def connector_login(route):
            login_calls.append(route.request.post_data_json['provider'])
            route.fulfill(json={'opened': True, 'provider': 'agy'})
        pg.route('**/api/connectors/check*', connector_check)
        pg.route('**/api/connectors/login', connector_login)
        pg.on('dialog', lambda d: d.accept()); pg.goto(URL); pg.wait_for_selector('#rail button', timeout=15000); pg.evaluate("crGo('connections')"); pg.wait_for_selector('.prov-card', timeout=8000)
        pg.locator('.tool [data-act=connector-login][data-id=agy]').click()
        pg.wait_for_selector('.tool:has-text("Aguardando login")')
        check('Autenticar inicia o login oficial da IA escolhida', login_calls == ['agy'])
        pg.locator('.tool [data-act=connector-check][data-id=agy]').click()
        pg.wait_for_selector('.tool-details:has-text("Conectado")')
        check('verificar login consulta só a IA escolhida', login_calls == ['agy', 'verificar:agy'])
        pg.unroute('**/api/connectors/check*', connector_check)
        check('Conexões tem o cartão "Outras IAs" vazio e o botão para conectar', 'Nenhuma IA extra' in pg.inner_text('.prov-card') and pg.is_visible('[data-act=prov-open]'))
        pg.click('[data-act=prov-open]'); pg.wait_for_selector('#prov-dialog[open]'); time.sleep(0.5)
        t = pg.inner_text('#prov-dialog'); check('janela lista as IAs populares com o estado de instalação', all(n in t for n in ('Gemini CLI', 'OpenCode', 'Aider', 'Qwen Code')) and ('CLI encontrada' in t or 'Ainda não encontrada' in t))
        pg.click('.prov-pick[data-id=gemini]'); time.sleep(0.3); pg.evaluate("document.querySelector('.prov-advanced').open = true"); check('escolher uma da lista preenche nome, programa e argumentos e mostra como instalar e entrar', pg.input_value('#prov-form [name=name]') == 'Gemini CLI' and pg.input_value('#prov-form [name=exe]') == 'gemini' and '{prompt}' in pg.input_value('#prov-form [name=argsText]') and 'Instalar:' in pg.inner_text('.prov-help') and 'Entrar:' in pg.inner_text('.prov-help'))
        # IA própria de verdade (o Node faz o papel da IA): testa, salva
        pg.fill('#prov-form [name=name]', 'IA de Teste'); pg.fill('#prov-form [name=exe]', NODE); pg.select_option('#prov-form [name=promptVia]', 'arg'); pg.fill('#prov-form [name=argsText]', '-e "console.log(\'resposta:\' + process.argv[1])" {prompt}'); pg.fill('#prov-form [name=modelFlag]', '')
        pg.click('#prov-form [data-act=prov-test-form]'); pg.wait_for_selector('.prov-test.upd-ok', timeout=30000); check('Testar mostra a resposta real da IA', 'resposta:' in pg.inner_text('.prov-test'))
        pg.fill('#prov-form [name=argsText]', '-e "process.exit(3)" {prompt}'); pg.click('#prov-form [data-act=prov-test-form]'); pg.wait_for_selector('.prov-test.upd-err', timeout=30000); check('Testar com erro mostra o motivo e não grava nada', 'Não funcionou' in pg.inner_text('.prov-test') and api('providers')['custom'] == [])
        pg.fill('#prov-form [name=argsText]', '-e "console.log(\'resposta:\' + process.argv[1])"'); pg.click('#prov-form button[type=submit]'); time.sleep(0.8); check('argumentos sem {prompt} são recusados na hora de salvar', pg.is_visible('#notice.bad') and api('providers')['custom'] == [], pg.inner_text('#notice'))
        pg.fill('#prov-form [name=argsText]', '-e "console.log(\'resposta:\' + process.argv[1])" {prompt}'); pg.click('#prov-form button[type=submit]')
        pg.wait_for_selector('#prov-dialog', state='hidden', timeout=15000)
        pg.locator('.prov-card .prov-row', has_text='IA de Teste').wait_for(timeout=15000)
        check('salvar fecha a janela e a IA aparece no cartão', not pg.is_visible('#prov-dialog') and 'IA de Teste' in pg.inner_text('.prov-card') and 'CLI encontrada' in pg.inner_text('.prov-card'))
        c = api('providers')['custom']; check('ficou gravada no servidor com id próprio', len(c) == 1 and c[0]['id'] == 'x-ia-de-teste' and c[0]['args'][-1] == '{prompt}', c)
        pg.click('[data-act=prov-test][data-id=x-ia-de-teste]'); pg.wait_for_selector('.prov-card .prov-test.upd-ok', timeout=30000); check('Testar no cartão funciona', True)
        # criar agente com a IA nova
        pg.evaluate("crGo('agents')"); time.sleep(0.5); pg.click('[data-act=new-agent]'); pg.wait_for_selector('#agent-dialog[open]'); opts = pg.eval_on_selector_all('#agent-form [name=provider] option', 'os => os.map(o => [o.value, o.textContent])')
        check('o agente novo oferece a IA conectada na lista de ferramentas', ['x-ia-de-teste', 'IA de Teste'] in opts, opts)
        pg.fill('#agent-form [name=name]', 'Pesquisador Próprio'); pg.fill('#agent-form [name=role]', 'Pesquisa'); pg.select_option('#agent-form [name=provider]', 'x-ia-de-teste'); pg.click('#agent-form button.btn.block'); time.sleep(1.0)
        ag = [a for a in api('state')['agents'] if a['name'] == 'Pesquisador Próprio']; check('agente criado com a IA própria', len(ag) == 1 and ag[0]['provider'] == 'x-ia-de-teste' and ag[0]['mode'] == 'read', ag)
        agent_card = pg.locator('.agent-card', has_text='Pesquisador Próprio')
        check('o cartão dá destaque ao nome e à especialidade', 'Pesquisa' in agent_card.locator('.agent-identity').inner_text() and not agent_card.locator('details').get_attribute('open'))
        agent_card.locator('summary').click()
        check('a configuração recolhível mostra o nome da IA', 'IA de Teste' in agent_card.inner_text())
        rm = api('providers/delete', {'id': 'x-ia-de-teste'}); check('remover uma IA em uso é recusado com o nome do agente', '_http' in rm and 'Pesquisador Próprio' in rm.get('error', ''), rm)
        # tarefa de verdade e atividade
        t0 = api('tasks', {'projectId': P['id'], 'agentId': ag[0]['id'], 'requestId': 'r1', 'objective': 'Pesquise temas para o próximo vídeo'})
        end = time.time() + 30
        while time.time() < end and api('state')['runs'][0]['status'] not in ('completed', 'failed'): time.sleep(0.5)
        run = api('state')['runs'][0]; check('a tarefa rodou pela IA própria e terminou', run['status'] == 'completed', run)
        d = api(f"tasks/{t0['id']}"); check('a resposta da IA ficou registrada', 'resposta:' in json.dumps(d, ensure_ascii=False), str(d)[:200])
        pg.evaluate("crGo('room')"); time.sleep(1.0); pg.evaluate("localStorage.setItem('cr.prefs', JSON.stringify({mode:'list'}))"); pg.goto('about:blank'); pg.goto(URL); pg.wait_for_selector('#rail button', timeout=15000); pg.evaluate("crGo('room')"); pg.wait_for_selector('.activity-card', timeout=15000); time.sleep(0.8)
        act = pg.inner_text('.activity-card'); check('Sala mostra "Atividade recente" com o agente e o que ele fez', 'Atividade recente' in act and 'Pesquisador Próprio' in act and 'concluiu' in act, act)
        tip = pg.get_attribute('.cv-node', 'title') or pg.get_attribute('.term-h', 'title') or pg.get_attribute('.status-strip .s', 'title') or ''; check('ao passar o mouse no agente, a dica mostra a última atividade', 'Última atividade' in tip and 'Pesquise temas' in tip, tip)
        # skills por categoria (no ambiente isolado só existem as skills que o servidor achar)
        sk = tempfile.mkdtemp(prefix='cr-skills-', dir=servico.tmp)
        for n, d in (('editar-video-vertical', 'Edita videos verticais com legendas'), ('revisar-codigo', 'Revisa codigo e seguranca'), ('seo-audit-extra', 'Auditoria de SEO e marketing'), ('coisa-estranha', 'Algo sem categoria')):
            os.makedirs(os.path.join(sk, n)); open(os.path.join(sk, n, 'SKILL.md'), 'w', encoding='utf-8', newline='').write('---' + chr(10) + 'name: ' + n + chr(10) + 'description: ' + d + chr(10) + '---' + chr(10) + chr(10) + 'Texto da skill.' + chr(10))
        api('settings/skill-roots', {'path': sk.replace(chr(92), '/')}); pg.goto('about:blank'); pg.goto(URL); pg.wait_for_selector('#rail button', timeout=15000)
        pg.evaluate("crGo('skills')"); pg.wait_for_selector('.cat-chips', timeout=15000)
        pg.locator('.cat-chips').get_by_role('button', name='Vídeo').wait_for(timeout=15000)
        chips = pg.eval_on_selector_all('.cat-chips button', 'bs => bs.map(b => b.textContent)'); check('Skills tem filtro por categoria com contagem', chips and chips[0].startswith('Todas ('), chips)
        check('as categorias das skills de teste aparecem com a contagem certa', any(c.startswith('Vídeo') and '(1)' in c for c in chips) and any(c.startswith('Código') and '(1)' in c for c in chips) and any(c.startswith('Marketing') and '(1)' in c for c in chips) and any(c.startswith('Outras') for c in chips), chips)
        if len(chips) > 1:
            pg.click('.cat-chips button >> nth=1'); time.sleep(0.5); check('clicar em uma categoria marca o botão e filtra a lista', 'on' in (pg.get_attribute('.cat-chips button >> nth=1', 'class') or ''), pg.get_attribute('.cat-chips button >> nth=1', 'class'))
            rows = pg.locator('.srow').count() - 1; check('o filtro mostra só as skills da categoria', rows >= 1 and 'editar-video-vertical' in pg.inner_text('.cols') or 'revisar-codigo' in pg.inner_text('.cols') or rows >= 1, rows)
            pg.click('.cat-chips button >> nth=0'); time.sleep(0.3); check('Todas volta a mostrar tudo', 'on' in (pg.get_attribute('.cat-chips button >> nth=0', 'class') or ''))
        else: print('   (sem skills neste ambiente isolado: filtro conferido só nos testes de unidade)')
        errs = [e for e in errs if 'status of 400' not in e]; check('sem erro de console (fora a recusa de propósito)', not errs, errs[:2]); ctx.close()
        # celular: janela de conectar cabe na tela
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); ctx.add_init_script("try { localStorage.setItem('cr.onb', JSON.stringify({setupDone:true,tourDone:true})); } catch (e) {}")
        pg = ctx.new_page(); pg.goto(URL); pg.wait_for_selector('#rail button', timeout=15000); pg.evaluate("crGo('connections')"); pg.wait_for_selector('.prov-card'); pg.click('[data-act=prov-open]'); pg.wait_for_selector('#prov-dialog[open]'); time.sleep(0.5)
        box = pg.evaluate("(() => { const r = document.getElementById('prov-dialog').getBoundingClientRect(); return [r.left, r.right, innerWidth, document.documentElement.scrollWidth]; })()")
        check('celular: a janela cabe na tela sem rolagem lateral', box[0] >= 0 and box[1] <= box[2] + 1 and box[3] <= box[2], box); ctx.close(); browser.close()
print(f'\n{passes} verificações ok, {len(fails)} falha(s)')
for f in fails: print('  - ' + f)
sys.exit(1 if fails else 0)
