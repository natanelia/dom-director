"""Title cards share the ordinary Studio playhead, file and editing controls."""
import base64
import json
from browser_test import StudioTests


class StudioTitleCardTests(StudioTests):
    def add_card(self, position):
        page = self.page
        page.locator('#add-scene').click()
        page.locator('#add-' + position + 'scene').press('Enter')
        page.locator('#card-heading').wait_for()
        self.assertTrue(page.locator('#card-heading').evaluate('el=>el===document.activeElement'))
        self.assertEqual(page.locator('#studio').get_attribute('data-playback'), 'paused')
        current = page.locator('#scene-list [aria-current=step]').get_attribute('data-scene')
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'), current)
        return current

    def logo(self):
        # A large transparent PNG with an opaque left half. Generate all pixels locally.
        png = self.page.evaluate("""() => {
          const c=document.createElement('canvas'); c.width=960; c.height=320;
          const ctx=c.getContext('2d'); ctx.fillStyle='#ff7733';ctx.fillRect(0,0,480,320);
          return c.toDataURL('image/png').split(',')[1];
        }""")
        with self.page.expect_file_chooser() as chooser:
            self.page.locator('#choose-logo').click()
        chooser.value.set_files({'name':'mark.png', 'mimeType':'image/png', 'buffer':base64.b64decode(png)})
        self.page.locator('#remove-logo').wait_for()

    def test_logo_taglines_and_independent_edges_survive_save_and_reopen(self):
        page = self.page
        before = self.project()
        page.locator('[data-scene="signal"]').click()
        intro = self.add_card('pre')
        self.edit('#card-heading', 'Atlas')
        self.edit('#card-tagline', 'Explore <b>every</b> route')
        self.assertEqual(page.locator('#title-card .card-tagline').inner_text(), 'Explore <b>every</b> route')
        self.assertEqual(page.locator('#title-card b').count(), 0)
        self.logo()
        self.edit('#logo-alt', 'Orange sail')
        self.edit('#scene-duration', '1.235')
        page.locator('#card-background').evaluate("""el => {
          el.value='#253342';el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));
        }""")
        self.assertEqual(page.locator('#title-card').evaluate('el=>getComputedStyle(el).backgroundColor'), 'rgb(37, 51, 66)')
        self.assertIn('Orange sail', page.locator('#title-card').get_attribute('aria-label'))
        self.assertTrue(page.locator('#card-contrast').is_hidden())
        self.edit('#card-color', '#253342')
        self.assertTrue(page.locator('#card-contrast').is_visible())
        self.edit('#card-color', '#ffffff')
        self.assertTrue(page.locator('#card-contrast').is_hidden())
        outro = self.add_card('post')
        self.assertEqual(page.locator('#card-heading').input_value(), 'Atlas')
        self.edit('#card-tagline', 'Your next stop.')
        self.assertEqual(page.locator('.scene-lane .title-clip').count(), 2)
        self.assertEqual(page.locator('#scene-list .title-card canvas').count(), 2)
        bundle = self.bundle()
        project = json.loads(bundle.splitlines()[0])['project']
        start, end = project['scenes'][0], project['scenes'][-1]
        self.assertEqual((start['id'],end['id']), (intro,outro))
        self.assertEqual(start['titleCard']['tagline'], 'Explore <b>every</b> route')
        self.assertEqual(end['titleCard']['tagline'], 'Your next stop.')
        logo = start['titleCard']['logo']
        self.assertEqual(logo, end['titleCard']['logo'])
        self.assertLessEqual(logo['width']*logo['height'], 49152)
        self.assertAlmostEqual(logo['width']/logo['height'], 3, delta=.05)
        self.assertEqual(project['tracks'], before['tracks'])
        self.assertEqual(project['assets'], before['assets'])
        self.assertEqual(project['scenes'][1:-1], before['scenes'])
        page.locator('#remove-logo').click()
        self.assertEqual(page.locator('#title-card canvas').count(), 0)
        page.locator('#project-file').set_input_files({'name':'cards.director','mimeType':'application/x-dom-director','buffer':bundle})
        page.get_by_role('button', name='Open project', exact=True).click()
        page.wait_for_function("document.querySelector('#status').textContent.startsWith('Project reopened')")
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'), intro)
        self.assertEqual(page.locator('#timeline-scroll').evaluate('el=>el.scrollLeft'), 0)
        self.assertEqual(page.locator('#logo-alt').input_value(), 'Orange sail')
        self.assertEqual(page.locator('#title-card canvas').evaluate("""c=>{
          const ctx=c.getContext('2d');
          return [...ctx.getImageData(0,0,1,1).data,ctx.getImageData(c.width-1,0,1,1).data[3]];
        }"""), [255,119,51,255,0])
        self.assertEqual(self.project(), project)
        self.assertFalse([u for u in self.requests if '.mp3' in u or not u.startswith(self.url.rsplit('/',1)[0]+'/')])

    def test_play_pause_replay_and_seek_across_both_cuts_keep_art_independent_of_cc(self):
        page = self.page
        page.locator('#play').click()
        page.wait_for_function("Number(document.querySelector('#seek').value)>.05")
        intro = self.add_card('pre')
        self.edit('#scene-duration', '.5')
        outro = self.add_card('post')
        self.edit('#scene-duration', '.5')
        self.edit('#card-heading', 'Next steps')
        end = int(round(float(page.locator('#seek').get_attribute('max'))*1000))
        self.seek(.5)
        self.assertTrue(page.locator('#title-card').is_hidden())
        self.assertEqual(page.locator('#title-card > *').count(), 0)
        self.assertIsNone(page.locator('#title-card').get_attribute('aria-label'))
        self.assertTrue(page.locator('#caption-overlay').is_visible())
        self.assertGreater(page.locator('#cursor-layer > *').count(), 0)
        page.locator('#captions').click()
        self.choose('titleCard')
        for ms, identifier in [(end,outro), (0,intro), (end-500,outro), (499,intro)]:
            self.seek(ms/1000)
            self.assertEqual(page.locator('#stage').get_attribute('data-scene'),identifier)
            self.assertTrue(page.locator('#title-card').is_visible())
            self.assertTrue(page.locator('#stage-label').is_hidden())
            self.assertTrue(page.locator('#caption-overlay').is_hidden())
            self.assertEqual(page.locator('#cursor-layer > *,#edit-handles > *').count(),0)
        self.seek((end-600)/1000)
        self.assertTrue(page.locator('#title-card').is_hidden())
        page.locator('#play').click()
        page.wait_for_function("document.querySelector('#studio').dataset.playback==='paused' && document.querySelector('#seek').value===document.querySelector('#seek').max")
        self.assertEqual(page.locator('#title-card .card-heading').inner_text(),'Next steps')
        page.locator('#loop').click()
        page.locator('#preview-tour').click()
        self.assertEqual(page.locator('#loop').get_attribute('aria-pressed'), 'false')
        page.wait_for_function("document.querySelector('#stage').dataset.scene==='overview'")
        page.locator('#play').click()
        self.assertTrue(page.locator('#title-card').is_hidden())
        self.assertTrue(page.locator('#scene').evaluate('el=>el.inert'))

    def test_silent_intro_loops_without_flashing_the_app_or_loading_a_take(self):
        page = self.page
        self.add_card('pre')
        self.edit('#scene-duration', '.25')
        page.locator('#sound').click()
        page.locator('#loop').click()
        page.evaluate("""() => {
          const stage=document.querySelector('#stage');
          const intro=stage.dataset.scene;
          let last=0;
          window.wraps=0; window.leftIntro=false;
          const observer=new MutationObserver(()=>{
            const t=Number(stage.dataset.time);
            if(t<last)window.wraps++;
            if(stage.dataset.scene!==intro)window.leftIntro=true;
            last=t;
          });
          observer.observe(stage,{attributes:true,attributeFilter:['data-time']});
        }""")
        page.locator('#play').click()
        page.wait_for_function('window.wraps >= 2')
        page.locator('#stop').click()
        self.assertFalse(page.evaluate('window.leftIntro'))
        self.assertFalse([url for url in self.requests if '.mp3' in url])
        page.locator('#scene-list [data-scene=overview]').press('Enter')
        self.assertEqual(page.locator('#loop').get_attribute('aria-pressed'), 'false')
        self.assertTrue(page.locator('#scene-list [aria-current=step]').evaluate('el=>el===document.activeElement'))
        page.locator('.scene-lane .title-clip').press('Enter')
        self.assertTrue(page.locator('.scene-lane .title-clip').evaluate('el=>el===document.activeElement'))
        self.assertTrue(page.locator('#title-card').is_visible())

    def test_card_selection_history_optional_captions_and_lock_failure(self):
        page = self.page
        before = self.project()
        page.get_by_role('button',name='Lock Camera',exact=True).click()
        page.locator('#add-scene').click()
        page.locator('#add-prescene').click()
        self.assertIn('locked',page.locator('#dialog .error').inner_text())
        page.keyboard.press('Escape')
        self.assertEqual(self.project()['scenes'],before['scenes'])
        page.get_by_role('button',name='Unlock Camera',exact=True).click()
        identifier = self.add_card('pre')
        self.choose('captions')
        page.locator('#add-caption').click()
        self.assertTrue(page.locator('#caption-overlay').is_visible())
        self.assertTrue(page.locator('#title-card').is_visible())
        self.choose('titleCard')
        page.locator('#scene-duplicate').click()
        self.edit('#card-tagline','Only the copy')
        self.assertEqual(self.project()['scenes'][0]['titleCard']['tagline'],'')
        page.locator('#scene-delete').click()
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'),identifier)
        page.locator('#scene-delete').click()
        self.assertTrue(page.locator('#title-card').is_hidden())
        self.assertTrue(page.locator('#caption-text').is_visible())
        page.locator('#undo').click()
        page.locator('.title-clip').click()
        self.assertTrue(page.locator('#card-heading').is_visible())
        page.locator('#redo').click()
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'),'overview')
        self.assertTrue(page.locator('#caption-text').is_visible())

    def test_invalid_files_and_pending_edits_never_replace_content(self):
        page = self.page
        self.add_card('post')
        self.logo()
        before = self.project()
        page.locator('#logo-file').set_input_files({'name':'x.png','mimeType':'image/png','buffer':b'<svg></svg>'})
        page.wait_for_function("document.querySelector('#status').textContent.includes('Choose a PNG')")
        self.assertEqual(self.project(), before)
        page.locator('#card-heading').fill('Temporary edit')
        self.assertEqual(page.locator('#title-card .card-heading').inner_text(), 'Temporary edit')
        page.locator('#card-heading').press('Escape')
        self.assertEqual(page.locator('#title-card .card-heading').inner_text(), before['title'])
        self.edit('#scene-duration','.01')
        page.locator('#add-scene').click()
        self.assertFalse(page.locator('#dialog').is_visible())
        self.assertEqual(page.locator('#scene-duration').get_attribute('aria-invalid'),'true')
        page.keyboard.press('Escape')
        self.assertEqual(self.project(),before)

    def test_late_logo_decode_cannot_replace_a_newer_edit(self):
        page = self.page
        self.add_card('post')
        self.logo()
        before = self.project()['scenes'][-1]['titleCard']
        jpeg = page.evaluate("""() => {
          const decode=window.createImageBitmap.bind(window);
          window.createImageBitmap=async file=>{
            const image=await decode(file);
            await new Promise(resolve=>window.finishLogo=resolve);
            return image;
          };
          return document.createElement('canvas').toDataURL('image/jpeg').split(',')[1];
        }""")
        upload = {'name':'replacement.jpg','mimeType':'image/jpeg','buffer':base64.b64decode(jpeg)}
        page.locator('#logo-file').set_input_files(upload)
        page.wait_for_function("typeof window.finishLogo==='function'")
        self.edit('#card-tagline','New words')
        page.evaluate('window.finishLogo()')
        page.wait_for_function("document.querySelector('#status').textContent.includes('draft changed')")
        card = self.project()['scenes'][-1]['titleCard']
        self.assertEqual(card,{**before,'tagline':'New words'})

    def test_mobile_bay_keyboard_controls_and_reduced_motion(self):
        page = self.page
        page.set_viewport_size({'width':390,'height':844})
        page.emulate_media(reduced_motion='reduce')
        page.goto(self.url+'?example=sky')
        page.locator('#studio[data-ready=true]').wait_for()
        intro=self.add_card('pre')
        self.assertEqual(page.locator('#card-heading').input_value(),'Marina Bay')
        self.edit('#card-heading','Marina Bay')
        self.edit('#card-tagline','View from the water')
        self.logo()
        page.locator('#try-controls').click()
        self.assertTrue(page.locator('#title-card').is_hidden())
        page.keyboard.press('Escape')
        self.assertTrue(page.locator('#title-card').is_visible())
        self.assertEqual(page.locator('#stage').get_attribute('data-scene'),intro)
        self.assertEqual(page.locator('#motion').get_attribute('aria-pressed'),'true')
        self.assertEqual(page.locator('#title-card .card-tagline').inner_text(),'View from the water')
        page.screenshot(path=str(self.output/'title-card-mobile.png'),full_page=True)
        self.edit('#card-heading','W'*80);self.edit('#card-tagline','W'*160)
        self.assertTrue(page.locator('#title-card').evaluate("""el => {
          const r=el.getBoundingClientRect(), content=el.firstElementChild.getBoundingClientRect();
          return r.top<=content.top && r.bottom>=content.bottom && r.left<=content.left && r.right>=content.right;
        }"""))
        self.assertFalse(page.evaluate('document.documentElement.scrollWidth>innerWidth'))
        self.seek(3)
        self.assertEqual(page.locator('#scene').get_attribute('data-shot'),'bay.sky.orbit')
        self.assertTrue(page.locator('#title-card').is_hidden())
