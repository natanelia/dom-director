#!/usr/bin/env python3
"""Synthetic benchmark evidence, not a physical-device or arbitrary-app guarantee."""
import json,os,platform,subprocess,threading
from pathlib import Path
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT,text=True)
def baseline_modules(base):
    # Isolated namespace: never mix baseline and candidate module imports.
    paths=git('ls-tree','-r','--name-only',base,'packages/core/src').splitlines()
    modules={Path(path).name:git('show',f'{base}:{path}') for path in paths if path.endswith('.js')}
    schemas={name:json.loads(git('show',f'{base}:schemas/{name}.schema.json'))
             for name in ('tour','agent-command')}
    modules['schema.generated.js']='export const schemas = '+json.dumps(schemas,separators=(',',':'))+';'
    return modules
base=os.environ.get('PLAYBACK_BASE')
if not base and os.environ.get('GITHUB_EVENT_NAME')=='pull_request':
    base=json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text())['pull_request']['base']['sha']
# Only add paired work to PRs that change playback implementation.
if base and not git('diff','--name-only',base,'HEAD','--',
                    'packages/core/src/director.js','packages/core/src/session.js','packages/core/src/surface.js').strip():
    base=None
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(ROOT)))
thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
output=ROOT/'performance-results';output.mkdir(exist_ok=True)
result={'commit':os.environ.get('GITHUB_SHA','local'),'complete':False,'budgetMet':False,'workloads':[]}
def save():
    (output/'results.json').write_text(json.dumps(result,indent=2)+'\n')
try:
    with sync_playwright() as p:
        browser=p.chromium.launch();page=browser.new_page(viewport={'width':1200,'height':900});page.set_default_timeout(300000)
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        if base:
            modules=baseline_modules(base)
            def serve_baseline(route):
                name=route.request.url.rsplit('/',1)[-1]
                if name not in modules:
                    route.abort();return
                route.fulfill(body=modules[name],content_type='text/javascript')
            page.route('**/playback-baseline/*.js',serve_baseline)
        page.goto(f'http://127.0.0.1:{server.server_port}/performance/fixture.html');page.wait_for_function('window.performanceReady')
        result.update({'environment':{'browser':browser.version,'os':platform.platform(),'python':platform.python_version()},'method':{'warmupRuns':5,'measuredRuns':20,'framesPerRun':30,'clock':'manual presentation clock, real requestAnimationFrame scheduling','cpu':'synchronous host update plus transform/player callback; excludes paint and raster','comparison':'baseline host, direct CSS transform using identical sampler, full SDK','setupPhases':'construct = createDirector; load = compile and prepare initial visual state','updateFramePhases':'write = host text mutation; afterWrite = following frame; other = remaining frames','provisionalCpuP95BudgetMs':3}})
        result['cleanup']=page.evaluate('window.checkCleanup(100)');save()
        print('CLEANUP',json.dumps(result['cleanup']),flush=True)
        for count,updating in [(1000,False),(10000,False),(1000,True),(10000,True)]:
            for kind in ['baseline','direct','sdk']:
                value=page.evaluate('options=>window.measureWorkload(options)',{'count':count,'updating':updating,'kind':kind})
                result['workloads'].append(value);save();print(json.dumps({k:v for k,v in value.items() if k!='runsData'}),flush=True)
        assert not errors,errors
        result['complete']=True
        result['budgetMet']=all(w['summary']['cpuP95Ms']<3 for w in result['workloads'] if w['kind']=='sdk')
        save();print('PROVISIONAL_CPU_BUDGET_MET',result['budgetMet'])
        if base:
            result['pairedPlayback']={'base':base,'candidate':git('rev-parse','HEAD').strip(),
                'warmupPairs':5,'measuredPairs':20,'framesPerRun':30,
                'order':'alternating baseline/candidate, exact isolated module closures','workloads':[]}
            save()
            for count,updating in [(1000,False),(10000,False),(1000,True),(10000,True)]:
                pair=page.evaluate('options=>window.comparePlayback(options)',{'count':count,'updating':updating})
                result['pairedPlayback']['workloads'].append(pair);save()
                print('PAIRED_PLAYBACK',json.dumps({k:v for k,v in pair.items() if k!='pairs'}),flush=True)
            assert not errors,errors
        browser.close()
        if not result['budgetMet']:raise AssertionError('Provisional 3ms p95 synchronous CPU budget exceeded; inspect raw measurements.')
finally:
    save();server.shutdown();server.server_close();thread.join()
