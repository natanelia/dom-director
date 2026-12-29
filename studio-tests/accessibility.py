"""Studio-only automated audit; retain incomplete findings, never claim certification."""
import json
import os
from pathlib import Path
from browser_test import StudioTests, ROOT
from caption_search_audit import audit_caption_search
from voice_impact_audit import audit_voice_impact
from earth_audit import audit_earth


def main():
    axe = Path(os.environ['AXE_PATH'])
    if not axe.is_file():
        raise ValueError('Provide the pinned local axe-core script.')
    report = {'revision': os.environ.get('GITHUB_SHA', 'local'), 'automatedOnly': True,
              'axeVersion': '4.10.3', 'audits': [], 'passed': False}
    StudioTests.setUpClass()
    case = StudioTests('runTest')
    case.setUp()
    page = case.page
    output = ROOT / 'studio-results' / 'accessibility'
    output.mkdir(parents=True, exist_ok=True)
    def save():
        (output / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
    def audit(name):
        result = page.evaluate("""async()=>{
          if(axe.version!=='4.10.3')throw Error('Unexpected axe version');
          return axe.run(document,{runOnly:{type:'tag',values:
            ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']} });
        }""")
        report['audits'].append({'name': name, 'violations': result['violations'],
                                'incomplete': result['incomplete'], 'passes': len(result['passes'])})
        page.screenshot(path=str(output / (name + '.png')), full_page=True)
        print(json.dumps({'state': name, 'violations': [v['id'] for v in result['violations']],
                          'incomplete': len(result['incomplete'])}), flush=True)
        save()
    try:
        report['browser'] = StudioTests.browser.version
        page.add_script_tag(path=str(axe))
        page.emulate_media(reduced_motion='reduce')
        audit('caption-ready')
        page.locator('#add-scene').press('Enter')
        audit('title-card-picker')
        page.locator('#add-prescene').press('Enter')
        assert page.locator('#card-heading').evaluate('el=>el===document.activeElement')
        audit('title-card')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('title-card-mobile')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#undo').click()
        assert page.locator('#scene-list button').count() == 3
        page.locator('#scene-duplicate').focus()
        page.keyboard.press('Enter')
        assert page.locator('#scene-list [aria-current="step"]').evaluate('el=>el===document.activeElement')
        audit('scene-duplicated')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('scene-duplicated-mobile')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#undo').click()
        assert page.locator('#scene-list button').count() == 3
        for kind in ['voice', 'cursor', 'camera']:
            case.choose(kind)
            audit(kind + '-inspector')
        case.choose('captions')
        page.get_by_text('Word highlighting', exact=True).click()
        page.locator('#add-word-timing').click()
        audit('word-timing')
        case.choose('camera')
        page.locator('.key-list [data-key="camera.to.overview"]').click()
        page.locator('#link-word-open').click()
        page.locator('#link-word').select_option('1')
        audit('word-link-review')
        page.locator('#link-apply').focus()
        page.keyboard.press('Enter')
        assert page.locator('#link-word-open').evaluate('el=>el===document.activeElement')
        audit('word-link-inspector')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('word-link-mobile')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#go-to-linked-caption').click()
        audit('caption-link-dependencies')
        case.edit('#caption-text', 'Replacement caption pending review.')
        audit('caption-link-removal-review')
        page.get_by_role('button', name='Cancel', exact=True).click()
        page.get_by_text('Scene and clip timing', exact=True).click()
        case.edit('#clip-end', '-1')
        audit('invalid-timing')
        page.locator('#clip-end').press('Escape')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('mobile-caption')
        page.locator('#export-open').click()
        audit('project-export-dialog')
        page.get_by_role('button', name='Voice WAV…', exact=True).click()
        audit('voice-export-options')
        page.locator('#mix-render').focus()
        page.keyboard.press('Enter')
        page.locator('#mix-download').wait_for(timeout=15000)
        audit('voice-export-ready')
        page.keyboard.press('Escape')
        assert page.locator('#export-open').evaluate('el=>el===document.activeElement')
        page.locator('#export-open').click()
        page.locator('#video-open').click()
        audit('video-local-options')
        page.locator('#video-range').select_option('range')
        page.locator('#video-end').fill('0')
        audit('video-local-invalid-range')
        page.keyboard.press('Escape')
        assert page.locator('#export-open').evaluate('el=>el===document.activeElement')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        case.choose('voice')
        page.get_by_text('Available takes', exact=True).click()
        page.locator('#inspector details').filter(has=page.get_by_text('Available takes', exact=True)).locator('.clip-list-item').nth(1).click()
        audit('voice-audition-ready')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('voice-audition-mobile')
        page.keyboard.press('Escape')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#clip-list').click()
        page.locator('#selection-scene').click()
        audit('selection-choices')
        page.locator('#selection-apply').focus()
        page.keyboard.press('Enter')
        audit('selection-inspector')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('selection-mobile')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#clip-list').click()
        page.locator('#selection-none').click()
        for identifier in ['cc.overview.0', 'cc.signal.0']:
            page.locator('[data-selection-clip="' + identifier + '"]').check()
        page.locator('#selection-apply').click()
        page.locator('#selection-appearance summary').click()
        audit('selection-appearance')
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('selection-appearance-mobile')
        page.set_viewport_size({'width': 1440, 'height': 1000})
        page.locator('#clip-list').click()
        page.locator('#selection-none').click()
        for identifier in ['voice.overview', 'voice.signal']:
            page.locator('[data-selection-clip="' + identifier + '"]').check()
        page.locator('#selection-apply').click()
        page.locator('#selection-voice-mix summary').click()
        audit('selection-voice-mix')
        page.locator('#selection-mix-fade-in').fill('180')
        page.locator('#selection-mix-apply').click()
        assert 'fit every selected clip' in page.locator('#selection-mix-status').inner_text()
        audit('selection-voice-mix-error')
        page.locator('#selection-mix-fade-in').fill('0.200')
        page.locator('#selection-mix-volume').fill('75')
        page.locator('#selection-mix-apply').click()
        page.set_viewport_size({'width': 390, 'height': 844})
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        audit('selection-voice-mix-mobile')
        audit_caption_search(case, audit)
        audit_voice_impact(case, audit)
        assert page.locator('#timecode').get_attribute('aria-live') == 'off'
        audit_earth(case, audit, axe)
        for kind in ('sky', 'run'):
            page.set_viewport_size({'width': 1440, 'height': 1000})
            page.goto(case.url + '?example=' + kind)
            page.locator('#studio[data-ready=true][data-host=' + kind + ']').wait_for()
            page.add_script_tag(path=str(axe))
            audit(kind + '-ready')
            page.locator('#agent-draft').press('Enter')
            audit(kind + '-brief')
            page.locator('#brief-example').press('Enter')
            page.locator('#brief-review').press('Enter')
            page.locator('#brief-result').wait_for()
            audit(kind + '-brief-review')
            page.set_viewport_size({'width': 390, 'height': 844})
            assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
            audit(kind + '-brief-mobile')
            page.keyboard.press('Escape')
            page.locator('#try-controls').press('Enter')
            assert not page.locator('#scene').evaluate('el=>el.inert')
            audit(kind + '-manual-mobile')
            page.set_viewport_size({'width': 1440, 'height': 1000})
            audit(kind + '-manual')
            page.locator('[data-control=help]').press('Enter')
            page.locator('.bay-help[open]').wait_for()
            audit(kind + '-controls')
        report['passed'] = not any(a['violations'] for a in report['audits'])
        report['manualReviewStillRequired'] = True
        assert not case.errors, case.errors
        if not report['passed']:
            raise AssertionError('Studio accessibility violations require repair; inspect retained report.')
    except Exception as error:
        report['error'] = str(error)
        raise
    finally:
        save()
        try:
            case.tearDown()
        finally:
            StudioTests.tearDownClass()

if __name__ == '__main__':
    main()
