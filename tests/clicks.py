"""Replays a real mouse and keyboard on the panel in WebKitGTK, Squadron's engine on Linux, with fake data.

python3 tests/clicks.py            every scenario, 8 browsers at a time
python3 tests/clicks.py timer ...  only these, on the current X display
Needs xvfb, python3-gi, gir1.2-webkit2-4.1 and python3-xlib. SQUADRON_KIT gives Squadron's kit.css, for its styles.
"""
import functools, http.server, json, os, pathlib, re, subprocess, sys, threading

if len(sys.argv) == 1:
    names = re.findall(r'^def (\w+)\(\):  # scenario$', pathlib.Path(__file__).read_text(), re.M)
    env = {**os.environ, 'GDK_BACKEND': 'x11', 'LIBGL_ALWAYS_SOFTWARE': '1'}
    base = 100 + os.getpid() % 400 * 8
    runs = [subprocess.Popen(['timeout', '50', 'xvfb-run', '-n', str(base + g), '-s', '-screen 0 1300x900x24', sys.executable, __file__, *names[g::8]], env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True) for g in range(8)]
    lines = [l for r in runs for l in r.communicate()[0].splitlines()]
    passed = sum(l.startswith('ok') for l in lines)
    print('\n'.join(sorted(lines)), f'\n{passed} ok of {len(names)}')
    sys.exit(passed != len(names))

import gi
gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1'); gi.require_version('GdkX11', '3.0')
from gi.repository import GLib, Gtk, GdkX11, WebKit2
from Xlib import X, XK, display
from Xlib.ext import xtest

PANEL, KIT = str(pathlib.Path(__file__).parents[1] / 'panel'), os.environ.get('SQUADRON_KIT', '/nonexistent')
MOCK = r'''
(() => {
  const calls = window.calls = [], cbs = []
  const mon = (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` })()
  const projects = [['A.ONE', 'Acme', 'One'], ['A.TWO', 'Acme', 'Two'], ['B.TMA', 'Beta', 'Support']].map(([projectCode, client, project]) => ({ projectCode, client, project }))
  let entries = [['e1', 'A.ONE', 'AB-1'], ['e2', 'A.ONE', 'AB-2'], ['e3', 'B.TMA', 'AB-3']].map(([id, projectCode, subject]) => ({ id, weekStart: mon, projectCode, subject, days: [0.25, 0, 0, 0, 0] }))
  let cfg = { minStep: 0.0125, hoursPerDay: 8, timesheetUrl: 'https://x.test', detailSheetName: 'Detail', activeStatus: 'Active', chiffrageProjectCode: '', headerDateRow: 1, gridStartCol: 61, autoExport: false, autoExportHour: 17, timerPromptAfterHours: 4, timerNotifyAfterHours: 6, timerCapDays: 1, absenceClientLabel: 'Abs', absenceProjectCodes: [], absenceChannelId: '', channels: [{ id: 'main', recipients: ['C0123ABC'], intro: 'hi' }], slack: { defaultMention: '' }, projectChannels: [], squadronProjects: [], squadronWaitingMinutes: 5 }
  const at = (h) => { const d = new Date(mon + 'T00:00:00'); d.setHours(h); return { dateTime: d.toISOString() } }
  let sugs = [{ projectCode: 'A.ONE', subject: 'S-1', minutes: 60, days: [0.125, 0, 0, 0, 0] }, { projectCode: 'A.TWO', subject: 'S-2', minutes: 60, days: [0, 0.125, 0, 0, 0] }]
  const api = {
    'referentiel.get': () => ({ projects, fetchedAt: 0 }), 'config.get': () => cfg, 'config.set': (c) => (cfg = c), 'timer.get': () => null,
    'timer.start': (projectCode, subject) => ({ projectCode, subject, startedAt: Date.now() }),
    'entries.get': () => entries, 'entries.range': () => entries,
    'entries.upsert': (e) => { entries = entries.some((x) => x.id === e.id) ? entries.map((x) => (x.id === e.id ? e : x)) : [...entries, e]; return e },
    'entries.add': (weekStart, projectCode, subject, days) => { entries = [...entries, { id: 'n' + entries.length, weekStart, projectCode, subject, days }] },
    'entries.delete': (id) => { entries = entries.filter((e) => e.id !== id) },
    'squadron.week': () => ({ suggestions: sugs, unmapped: [] }), 'squadron.apply': (w, p, s) => { sugs = sugs.filter((x) => x.subject !== s) }, 'squadron.projects': () => [{ id: 'p1', name: 'p1' }],
    'export.status': () => ({ timesheet: null, slack: {}, jiraTotal: 0, jiraTodo: 0 }), 'slack.prepare': () => ({ messages: [] }), 'slack.posted': () => ({}), 'jira.prepare': () => ({ items: [], accounts: 0, hoursPerDay: 8 }),
    'google.status': () => ({ connected: true, hasSecret: true }), 'app.pending': () => null, 'app.storage': () => ({ used: 1, max: 2 }), 'app.version': () => '0',
    'calendar.week': () => [{ id: 'm1', summary: 'Meet 1', start: at(9), end: at(10), guess: { projectCode: 'A.ONE', why: 'title' } }, { id: 'm2', summary: 'Meet 2', start: at(11), end: at(12), guess: { projectCode: 'A.ONE', why: 'title' } }], 'calendar.done': () => null
  }
  window.squadron = { lang: 'en', on: (cb) => cbs.push(cb), send: (m) => { calls.push([m.method, ...m.args]); setTimeout(() => cbs.forEach((cb) => cb({ to: m.to, type: 'result', id: m.id, ok: m.method in api, error: m.method, value: JSON.parse(JSON.stringify((api[m.method] || (() => null))(...m.args) ?? null)) })), 5) } }
  window.onerror = (m) => { (window.errs = window.errs || []).push(m) }
})()
'''

class Files(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        return KIT if path == '/_squadron/kit.css' else super().translate_path(path)
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Files, directory=PANEL))
threading.Thread(target=srv.serve_forever, daemon=True).start()

ucm = WebKit2.UserContentManager()
ucm.add_script(WebKit2.UserScript.new(MOCK, WebKit2.UserContentInjectedFrames.TOP_FRAME, WebKit2.UserScriptInjectionTime.START, None, None))
web = WebKit2.WebView.new_with_user_content_manager(ucm)
win = Gtk.Window(type=Gtk.WindowType.TOPLEVEL)
win.set_default_size(1300, 900); win.add(web); win.show_all(); win.move(0, 0)
dpy = display.Display()

def pump(ms):
    loop = GLib.MainLoop(); GLib.timeout_add(ms, loop.quit); loop.run()
def js(code):
    out, loop = [], GLib.MainLoop()
    def done(w, r):
        try: out.append(w.evaluate_javascript_finish(r).to_string())
        except GLib.Error as e: out.append(json.dumps('JS error: ' + e.message))
        loop.quit()
    web.evaluate_javascript(f'JSON.stringify((() => {{ {code} }})() ?? null)', -1, None, None, None, done); loop.run()
    return json.loads(out[0])
def load():
    web.load_uri(f'http://127.0.0.1:{srv.server_port}/index.html')
    for _ in range(200):
        pump(50)
        if js("return document.readyState === 'complete' && !!st.agents && st.weeks.length > 0 && !!settings.S.status") is True: break
    else: raise SystemExit('the panel did not load')
    dpy.set_input_focus(win.get_window().get_xid(), X.RevertToParent, X.CurrentTime); dpy.sync(); pump(100)
def click(sel, hold=70, button=1):
    p = js(f'const e = document.querySelector({json.dumps(sel)}); if (!e) return null; e.scrollIntoView({{ block: "nearest" }}); const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]')
    assert p, f'no {sel}'
    xtest.fake_input(dpy, X.MotionNotify, x=int(p[0]), y=int(p[1])); dpy.sync(); pump(40)
    xtest.fake_input(dpy, X.ButtonPress, button); dpy.sync(); pump(hold)
    xtest.fake_input(dpy, X.ButtonRelease, button); dpy.sync(); pump(150)
def key(name):
    k = dpy.keysym_to_keycode(XK.string_to_keysym(name))
    xtest.fake_input(dpy, X.KeyPress, k); xtest.fake_input(dpy, X.KeyRelease, k); dpy.sync(); pump(25)
def type_(s):
    for c in s: key({'.': 'period', '-': 'minus', ' ': 'space'}.get(c, c))
def choose(sel, v): js(f'const s = document.querySelector({json.dumps(sel)}); s.focus(); s.value = {json.dumps(v)}; s.dispatchEvent(new Event("change", {{ bubbles: true }}))'); pump(60)
called = lambda m: js(f'return calls.filter((c) => c[0] === {json.dumps(m)}).map((c) => c.slice(1))')
focus = lambda: js('const a = document.activeElement; return a.dataset.focus || a.dataset.q || a.dataset.k || a.tagName')
D = lambda e, d: f'[data-line="{e}"][data-day="{d}"]'

def edit_then_button():  # scenario
    click(D('e1', 1)); type_('0.5'); click('[data-a="view:month"]')
    return js('return st.view'), 'month'
def edit_then_cell():  # scenario
    click(D('e1', 1)); type_('0.5'); click(D('e2', 2)); type_('0.25'); key('Return')
    return js('return st.entries.slice(0, 2).map((e) => e.days)'), [[.25, .5, 0, 0, 0], [.25, 0, .25, 0, 0]]
def edit_then_checkbox():  # scenario
    click(D('e1', 1)); type_('0.5'); click('[data-sel="e2"]')
    return js('return [...st.sel]'), ['e2']
def quick_line():  # scenario
    choose('[data-q="project"]', 'A.TWO'); click('[data-q="subject"]'); type_('hello'); click('[data-q="value"]'); type_('0.5'); click('.quick button[type=submit]')
    return [c[1:3] for c in called('entries.add')], [['A.TWO', 'hello']]
def timer():  # scenario
    choose('[data-bind="tProject"]', 'A.ONE'); click('[data-bind="tSubject"]'); type_('abc'); click('.now button[type=submit]')
    return called('timer.start'), [['A.ONE', 'abc']]
def suggestion():  # scenario
    click('[data-sug="0:0"]'); js('document.activeElement.select()'); type_('0.5'); click('[data-a="sug-add:0"]')
    return [c[2:4] for c in called('squadron.apply')], [['S-1', [.5, 0, 0, 0, 0]]]
def suggestion_disabled():  # scenario
    js('st.agents.suggestions[0].days = [0,0,0,0,0]; render()'); click('[data-sug="0:0"]'); js('document.activeElement.select()'); type_('0.5'); click('[data-a="sug-add:0"]')
    return [c[2:4] for c in called('squadron.apply')], [['S-1', [.5, 0, 0, 0, 0]]]
def meeting():  # scenario
    click('[data-a="meet-load:week"]'); click('[data-mtime="m1"]'); js('document.activeElement.select()'); type_('0.5'); click('[data-a="meet-add:m1"]')
    return [[c[1], c[4]] for c in called('calendar.done')], [['m1', [.5, 0, 0, 0, 0]]]
def settings_typing():  # scenario
    click('[data-a="view:settings"]'); pump(200); click('[data-k="activeStatus"]'); js('document.activeElement.select()'); type_('abc'); click('[data-k="detailSheetName"]'); js('document.activeElement.select()'); type_('def'); click('[data-s="save"]')
    return [[c[0]['activeStatus'], c[0]['detailSheetName']] for c in called('config.set')], [['abc', 'def']]
def settings_number():  # scenario
    click('[data-a="view:settings"]'); pump(200); click('[data-k="hoursPerDay"]'); js('document.activeElement.select()'); type_('7.5'); click('[data-s="save"]')
    return [c[0]['hoursPerDay'] for c in called('config.set')], [7.5]
def background_render():  # scenario
    click(D('e1', 1)); type_('0.'); js('render()'); pump(50); type_('5'); key('Return')
    return js('return st.entries[0].days'), [.25, .5, 0, 0, 0]
def keyboard():  # scenario
    click(D('e1', 1)); type_('1h30'); key('Return'); type_('0.25'); key('Down'); type_('45min'); key('Return')
    return [js('return st.entries.map((e) => e.days[1])'), focus(), js(f'return document.querySelector(\'{D("e3", 1)}\').value')], [[.1875, .25, .1], 'e3-3', '0.1']
def select_popup():  # scenario
    click(D('e1', 1)); type_('0.5'); js('window.kept = document.querySelector(\'[data-q="project"]\')'); click('[data-q="project"]'); key('Down'); key('Down'); key('Return'); pump(200)
    return js('return [st.quick.project !== "", kept.isConnected]'), [True, True]
def rename_down():  # scenario
    click('[data-focus="e1-1"]'); js('document.activeElement.select()'); type_('zz-9'); click(D('e1', 2)); type_('0.5'); key('Return')
    return js('return [st.entries[0].subject, st.entries[0].days]'), ['zz-9', [.25, 0, .5, 0, 0]]
def rename_down_check():  # scenario
    click('[data-focus="e1-1"]'); js('document.activeElement.select()'); type_('zz-9'); click('[data-sel="e2"]')
    return js('return [[...st.sel], [...app.querySelectorAll("tr.ln")].map((r) => r.dataset.id)]'), [['e2'], ['e2', 'e1', 'e3']]
def rename_up_check():  # scenario
    click('[data-focus="e2-1"]'); js('document.activeElement.select()'); type_('aa'); click('[data-sel="e1"]')
    return js('return [[...st.sel], [...app.querySelectorAll("tr.ln")].map((r) => r.dataset.id)]'), [['e1'], ['e2', 'e1', 'e3']]
def right_click():  # scenario
    click(D('e1', 1)); type_('0.5'); click('tr[data-id="e2"] td.tt', button=3)
    return js('return [st.entries[0].days[1], !!st.menu, [...st.sel]]'), [.5, True, ['e2']]
def quick_enter():  # scenario
    choose('[data-q="project"]', 'A.TWO'); click('[data-q="subject"]'); type_('hello'); click('[data-q="value"]'); type_('0.5'); key('Return'); pump(200)
    return [len(called('entries.add')), focus(), js('return [...app.querySelectorAll(".quick input")].map((i) => i.value)')], [1, 'subject', ['', '']]
def quick_project_popup():  # scenario
    click('[data-q="project"]'); js('render()'); key('Down'); key('Down'); key('Return'); pump(200); click('[data-q="subject"]')
    return [js('return st.quick.project !== ""'), focus()], [True, 'subject']
def suggestion_neighbour():  # scenario
    click('[data-sug="0:0"]'); js('document.activeElement.select()'); type_('0.5'); click('[data-a="sug-add:1"]')
    return [[c[2] for c in called('squadron.apply')], js('return [...app.querySelectorAll(".wrow b")].map((b) => b.textContent)')], [['S-2'], ['S-1']]
def escape_and_junk():  # scenario
    click(D('e1', 0)); type_('9'); key('Escape'); click(D('e3', 1)); type_('abc'); key('Return'); a = js(f"return document.querySelector('{D('e3', 1)}').value"); click(D('e1', 1))
    return [js('return st.entries.map((e) => e.days[0])'), a, focus()], [[.25, .25, .25], '', 'e1-3']
def settings_lists():  # scenario
    click('[data-a="view:settings"]'); pump(200); click('[data-s="rcpt-add:0"]'); click('[data-k="channels.0.recipients.1"]'); type_('abc'); click('[data-s="rcpt-del:0:0"]'); a = js("return document.querySelector('[data-k=\"channels.0.recipients.0\"]').value"); click('[data-k="slack.defaultMention"]'); type_('xyz'); click('[data-s="revert"]')
    return [a, js("return ['channels.0.recipients.0', 'slack.defaultMention'].map((k) => document.querySelector(`[data-k=\"${k}\"]`).value)"), js("return document.querySelector('[data-s=save]').disabled")], ['abc', ['C0123ABC', ''], True]
def views():  # scenario
    for v in ['settings', 'month', 'export', 'import', 'week']: click(f'[data-a="view:{v}"]'); pump(150); assert fresh(), f'{v} differs from a fresh render'
    click(D('e1', 1)); type_('0.5'); click(D('e2', 1)); click('[data-a="help"]'); click('[data-a="add-line"]')
    return js('return st.view'), 'week'

FRESH = '''const v = () => [...app.querySelectorAll("input,select,textarea")].map((e) => e.type === "checkbox" ? e.checked : e.value).join("|")
  const a = app.cloneNode(true), b = v(); app.innerHTML = ""; render(); return a.isEqualNode(app) && b === v()'''
fresh = lambda: js(FRESH)

bad = 0
for name in sys.argv[1:]:
    load()
    try: got, want = globals()[name]()
    except AssertionError as e: got, want = str(e), None
    errs = js('return window.errs')
    same = fresh(); ok = got == want and not errs and same
    bad += not ok
    print('ok  ' if ok else 'FAIL', name, '' if ok else f'got {got} want {want} {errs or ""} fresh {same}', flush=True)
sys.exit(bad > 0)
