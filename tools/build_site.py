#!/usr/bin/env python3
"""Stage an allowlisted SDK-powered site; never uploads a repository tree."""
from pathlib import Path
import hashlib,json,os,re,shutil,subprocess,argparse,stat,tempfile
ROOT=Path(__file__).resolve().parents[1]

def replace_once(text,old,new):
    if text.count(old)!=1:raise ValueError(f'Expected one template marker: {old[:70]}')
    return text.replace(old,new)

def render_html(template, css, revision):
    """Share only the Orbit app with the prototype. The SDK owns its page."""
    start = '<div class="scene" id="scene">'
    end = '<div class="focus-frame" id="focus-frame"'
    if template.count(start) != 1 or template.count(end) != 1 or template.index(end) < template.index(start):
        raise ValueError('Expected a single Orbit application')
    orbit = template[template.index(start):template.index(end)].strip()
    if not orbit.endswith('</div>') or re.search(r'<script\b', orbit, re.I):
        raise ValueError('Unexpected Orbit application markup')
    orbit = replace_once(orbit, '<aside class="app-sidebar">', '<nav class="app-sidebar" aria-label="Orbit workspace">')
    orbit = replace_once(orbit, '</aside>', '</nav>')
    source = ROOT / 'site/index.html'
    if source.is_symlink():
        raise ValueError('Site template symlink is not allowed')
    html = replace_once(source.read_text(), '<!--ORBIT_APP-->', orbit)
    html = replace_once(html, '/*__CSS__*/', css)
    return replace_once(html, '__REVISION__', revision)


def site_css():
    """Keep the archived fixture's styles below all authored page styles."""
    prototype = (ROOT / 'demo/src/style.css').read_text()
    return '@layer prototype {\n' + prototype + '\n}\n' + (ROOT / 'site/style.css').read_text()


STUDIO_SITE_FILES = ('studio.html', 'studio.css', 'studio.mjs', 'studio-view.mjs', 'studio-video.mjs', 'studio-selection.mjs', 'studio-selection.css', 'studio-captions.mjs', 'studio-brief.mjs')
PLAYER_FILES = ('app-entry.mjs', 'player-view.mjs', 'bay-demo.mjs')
EARTH_SITE_FILES = ('earth-demo.mjs', 'earth.mjs', 'earth.css')
STUDIO_MODULES = ('index.js', 'project.js', 'sample.js', 'bay.js', 'evaluator.js', 'editing.js', 'media.js', 'subtitles.js', 'audio-export.js', 'timing.js', 'timing-links.js', 'selection.js', 'caption-search.js', 'brief.js')

BAY_SITE_FILES = tuple('bay/' + name for name in (
    'game.css', 'game.mjs', 'input.mjs', 'instruments.mjs', 'graphics.mjs',
    'simulation.mjs', 'shots.mjs', 'entities.mjs', 'map.mjs', 'projection.mjs',
    'world.mjs', 'landmarks.mjs', 'gpu.mjs', 'shaders.mjs', 'post.mjs', 'software.mjs', 'grade.mjs',
))
BAY_AUDIO = tuple(
    'assets/voice.bay.' + kind + '.' + control + '.mp3'
    for kind, controls in (
        ('sky', ('orbit', 'zoom', 'museum', 'labels', 'night', 'home')),
        ('run', ('throttle', 'steer', 'boost', 'view', 'assist', 'finish')),
    )
    for control in controls
)
EARTH_AUDIO = tuple(
    'assets/voice.earth.' + name + '.mp3'
    for name in ('overview', 'zoom-in', 'zoom-out', 'metric', 'year', 'region', 'connections', 'lighting')
)
ORBIT_AUDIO = tuple(
    'assets/voice.' + name + '.mp3'
    for name in ('overview', 'signal', 'story', 'handoff', 'possibility', 'outro')
)


def sample_audio_files(names):
    """Read only the reviewed sample takes. Never follow a link out of the asset directory."""
    for name in names:
        source = ROOT / 'site' / name
        if source.parent.is_symlink() or source.is_symlink() or not source.is_file():
            raise ValueError('Missing or linked sample voice: ' + name)
        if not 0 < source.stat().st_size <= 256 * 1024:
            raise ValueError('Invalid sample voice size: ' + name)
        yield name, source.read_bytes()


def studio_files(revision):
    """Exact public Studio inputs; no package metadata, test or arbitrary file upload."""
    files = {}
    for name in STUDIO_SITE_FILES:
        source = ROOT / 'site' / name
        if source.is_symlink():raise ValueError('Studio source symlink is not allowed')
        content = source.read_text()
        if name == 'studio.html':
            content = replace_once(content, '</head>', f'<meta name="dom-director-revision" content="{revision}"></head>')
        files[name] = content.encode()
    for name in STUDIO_MODULES:
        source = ROOT / 'packages/studio/src' / name
        if not source.is_file():raise ValueError('Missing approved Studio module: ' + name)
        if source.is_symlink():raise ValueError('Studio source symlink is not allowed')
        content = source.read_text().replace("'@dom-director/core/data'", "'../sdk/json.js'").replace("'@dom-director/core'", "'../sdk/index.js'")
        if re.search(r'\bimport\s*\(', content):raise ValueError('Dynamic Studio imports require an explicit publication review')
        for ref in re.findall(r"(?:\bfrom\s*|\bimport\s*)['\"]([^'\"]+)['\"]", content):
            if ref not in ('../sdk/json.js', '../sdk/index.js') and ref not in {'./' + name for name in STUDIO_MODULES}:
                raise ValueError('Unexpected Studio dependency: ' + ref)
        files['studio-sdk/' + source.name] = content.encode()
    return files

def _build_into(output,revision):
    """Create and validate a complete site in an already-created staging directory."""
    tour=json.loads((ROOT/'site/orbit.tour.json').read_text())
    sdk=output/'sdk';sdk.mkdir()
    modules=sorted((ROOT/'packages/core/src').glob('*.js'))
    if not any(p.name=='schema.generated.js' for p in modules):raise ValueError('Run tools/build_runtime.py first')
    for module in modules:
        if module.is_symlink():raise ValueError('Source symlink is not allowed')
        for reference in re.findall(r"^(?:import|export)[^\n]*?from ['\"]([^'\"]+)['\"]",module.read_text(),flags=re.M):
            if not reference.startswith('./') or not (module.parent/reference).is_file():raise ValueError('Unresolved/non-local SDK import: '+reference)
        shutil.copyfile(module,sdk/module.name)
    (output/'bay').mkdir()
    for name in ['app.mjs','model.mjs','agent.html','agent.mjs',*PLAYER_FILES,*BAY_SITE_FILES,*EARTH_SITE_FILES]:
        source=ROOT/'site'/name
        if source.parent.is_symlink() or source.is_symlink():raise ValueError('Source symlink is not allowed')
        shutil.copyfile(source,output/name)
    for name,content in studio_files(revision).items():
        target=output/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(content)
    css=site_css()
    html=render_html((ROOT/'demo/src/index.html').read_text(),css,revision)
    (output/'index.html').write_text(html)
    (output/'tour.generated.js').write_text('export const ORBIT_TOUR = '+json.dumps(tour,ensure_ascii=True).replace('<','\\u003c')+';\n')
    shutil.copyfile(ROOT/'site/orbit.tour.json',output/'orbit.tour.json')
    shutil.copyfile(ROOT/'LICENSE',output/'LICENSE.txt');(output/'.nojekyll').write_text('')
    prototype=output/'prototype';prototype.mkdir();shutil.copyfile(ROOT/'demo/index.html',prototype/'index.html')
    assets=output/'assets';assets.mkdir();start=0
    for name, content in sample_audio_files(EARTH_AUDIO + BAY_AUDIO):
        (output / name).write_bytes(content)
    if tuple('assets/' + scene['narration']['audioAsset'] + '.mp3' for scene in tour['scenes']) != ORBIT_AUDIO:
        raise ValueError('Unexpected Orbit voice list')
    for scene in tour['scenes']:
        name=scene['narration']['audioAsset']+'.mp3'
        subprocess.run(['ffmpeg','-nostdin','-hide_banner','-loglevel','error','-ss',str(start/1000),'-i',str(ROOT/'demo/assets/narration.mp3'),
            '-t',str(scene['durationMs']/1000),'-vn','-c:a','libmp3lame','-b:a','64k','-ar','22050','-ac','1','-map_metadata','-1',str(assets/name)],check=True,timeout=30)
        start+=scene['durationMs']
    files={str(path.relative_to(output)):hashlib.sha256(path.read_bytes()).hexdigest() for path in sorted(output.rglob('*')) if path.is_file()}
    allowed={'.nojekyll','index.html','LICENSE.txt','tour.generated.js','orbit.tour.json','app.mjs','model.mjs','agent.html','agent.mjs','prototype/index.html',*PLAYER_FILES,*EARTH_SITE_FILES,*STUDIO_SITE_FILES,*('studio-sdk/'+name for name in STUDIO_MODULES)}
    allowed.update(BAY_SITE_FILES)
    allowed.update(BAY_AUDIO)
    allowed.update(EARTH_AUDIO)
    allowed.update(ORBIT_AUDIO)
    allowed.update('sdk/' + module.name for module in modules)
    if files.keys() != allowed:
        raise ValueError('Unexpected public artifact path')
    (output/'_build.json').write_text(json.dumps({'revision':revision,'runtime':'@dom-director/core','schemaVersion':tour['schemaVersion'],'files':files},indent=2)+'\n')
    return {'revision':revision,'files':len(files)+1,'bytes':sum(path.stat().st_size for path in output.rglob('*') if path.is_file())}

def build(output,revision):
    """Publish a fully validated site directory in one same-filesystem rename."""
    if not re.fullmatch(r'[a-f0-9]{40}|development',revision):raise ValueError('Invalid build revision')
    output=Path(output)
    if os.path.lexists(output):raise ValueError('Output must be a new directory; remove the previous build explicitly.')
    output=output.resolve()
    output.parent.mkdir(parents=True,exist_ok=True)
    staging=Path(tempfile.mkdtemp(prefix='.site-staging-',dir=output.parent))
    try:
        # mkdtemp uses 0700; match mkdir()'s umask-filtered default for the published directory.
        mode_probe=staging/'.directory-mode'
        mode_probe.mkdir()
        directory_mode=stat.S_IMODE(mode_probe.stat().st_mode)
        mode_probe.rmdir()
        os.chmod(staging,directory_mode)
        summary=_build_into(staging,revision)
        if os.path.lexists(output):raise FileExistsError(f'Output appeared while building: {output}')
        os.rename(staging,output)
        print(json.dumps(summary))
    finally:
        if staging.exists():shutil.rmtree(staging)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--output',default=str(ROOT/'site-dist'));parser.add_argument('--revision',default=os.environ.get('GITHUB_SHA','development'))
    args=parser.parse_args();build(args.output,args.revision)
