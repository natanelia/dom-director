import importlib.util,unittest,tempfile,stat,re
from unittest.mock import patch
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('build_site',ROOT/'tools/build_site.py');builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
class SiteBuildTests(unittest.TestCase):
    def test_template_uses_sdk_and_keeps_controls_outside_camera(self):
        html=builder.render_html((ROOT/'demo/src/index.html').read_text(),'/* local test CSS */','a'*40)
        self.assertIn('src="./app-entry.mjs"',html);self.assertIn('id="sdk-overlay"',html)
        self.assertNotIn('/*__',html);self.assertNotIn('id="demo-cursor"',html)
        self.assertLess(html.index('id="toast"'),html.index('id="caption"'))
        ids=re.findall(r' id="([^"]+)"',html)
        self.assertEqual(len(ids),len(set(ids)),'Each fixture control must have exactly one owner.')
        self.assertIn('canonical SDK schema',html);self.assertIn('Original prototype',html)
    def test_unexpected_template_changes_fail_instead_of_silently_shipping(self):
        with self.assertRaises(ValueError):builder.render_html('<html></html>','', 'a'*40)
    def test_legacy_source_is_read_only(self):
        path=ROOT/'demo/src/index.html';before=path.read_bytes();builder.render_html(before.decode(),'','b'*40);self.assertEqual(path.read_bytes(),before)
    def test_studio_is_explicitly_staged_with_local_rewritten_imports(self):
        files=builder.studio_files('a'*40)
        self.assertIn('studio.html',files)
        self.assertIn(b'content="'+b'a'*40+b'"',files['studio.html'])
        self.assertIn('studio-sdk/editing.js',files)
        self.assertIn('studio-sdk/brief.js',files)
        self.assertIn('studio-brief.mjs',files)
        self.assertNotIn(b"from '@dom-director",b''.join(files.values()))
        self.assertFalse(any(name.endswith('.d.ts') or '/test/' in name for name in files))
    def test_only_the_eight_named_earth_takes_are_read_and_source_links_are_rejected(self):
        with tempfile.TemporaryDirectory() as parent, patch.object(builder,'ROOT',Path(parent)):
            site = Path(parent) / 'site'
            assets = site / 'assets'
            assets.mkdir(parents=True)
            for name in builder.EARTH_AUDIO:
                (site / name).write_bytes(b'fixture')
            (assets / 'voice.earth.unreviewed.mp3').write_bytes(b'excluded')
            voices = dict(builder.sample_audio_files(builder.EARTH_AUDIO))
            self.assertEqual(len(voices),8)
            self.assertEqual(set(voices),set(builder.EARTH_AUDIO))
            first = site / builder.EARTH_AUDIO[0]
            first.rename(assets / 'other.mp3')
            first.symlink_to('other.mp3')
            with self.assertRaisesRegex(ValueError,'linked sample voice'):
                list(builder.sample_audio_files(builder.EARTH_AUDIO))
            assets.rename(site / 'other')
            assets.symlink_to('other',target_is_directory=True)
            with self.assertRaisesRegex(ValueError,'linked sample voice'):
                list(builder.sample_audio_files(builder.EARTH_AUDIO))

    def test_bay_assets_have_a_closed_public_inventory(self):
        expected = {
            'assets/voice.bay.' + kind + '.' + control + '.mp3'
            for kind, controls in [('sky', 'orbit zoom museum labels night home'),
                                   ('run', 'throttle steer boost view assist finish')]
            for control in controls.split()
        }
        self.assertEqual(set(builder.BAY_AUDIO), expected)
        self.assertEqual(len(builder.BAY_AUDIO), 12)
        self.assertEqual(set(dict(builder.sample_audio_files(builder.BAY_AUDIO))), expected)
        self.assertEqual(
            set(builder.BAY_SITE_FILES),
            {'bay/' + name + '.mjs' for name in (
                'game input instruments graphics simulation shots entities map projection '
                'world landmarks gpu shaders post software grade').split()} | {'bay/game.css'})
        self.assertIn('studio-sdk/bay.js', builder.studio_files('9' * 40))

    def test_bay_sample_files_cannot_add_unreviewed_voices_or_follow_links(self):
        with tempfile.TemporaryDirectory() as parent, patch.object(builder, 'ROOT', Path(parent)):
            site = Path(parent) / 'site'
            (site / 'assets').mkdir(parents=True)
            reviewed = site / builder.BAY_AUDIO[0]
            for name in builder.BAY_AUDIO:
                (site / name).write_bytes(b'fixture')
            extra = site / 'assets/voice.bay.sky.unreviewed.mp3'
            extra.write_bytes(b'excluded')
            self.assertEqual(set(dict(builder.sample_audio_files(builder.BAY_AUDIO))), set(builder.BAY_AUDIO))
            reviewed.unlink()
            reviewed.symlink_to(extra)
            with self.assertRaisesRegex(ValueError, 'linked sample voice'):
                list(builder.sample_audio_files(builder.BAY_AUDIO))
            reviewed.unlink()
            reviewed.write_bytes(b'x' * (256 * 1024 + 1))
            with self.assertRaises(ValueError):
                list(builder.sample_audio_files(builder.BAY_AUDIO))

    def test_failed_build_removes_staging_and_preserves_absent_destination(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist'
            def fail(staging,revision):
                (staging/'partial.txt').write_text('incomplete')
                raise RuntimeError('generation failed')
            with patch.object(builder,'_build_into',side_effect=fail):
                with self.assertRaisesRegex(RuntimeError,'generation failed'):
                    builder.build(output,'development')
            self.assertFalse(output.exists())
            self.assertEqual(list(Path(parent).iterdir()),[])
    def test_successful_build_publishes_only_after_staging_completes(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist'
            expected=Path(parent)/'expected';expected.mkdir()
            expected_mode=stat.S_IMODE(expected.stat().st_mode);expected.rmdir()
            def succeed(staging,revision):
                self.assertFalse(output.exists())
                (staging/'index.html').write_text('complete')
                return {'revision':revision,'files':1,'bytes':8}
            with patch.object(builder,'_build_into',side_effect=succeed):
                builder.build(output,'development')
            self.assertEqual((output/'index.html').read_text(),'complete')
            self.assertEqual(stat.S_IMODE(output.stat().st_mode),expected_mode)
            self.assertEqual([path.name for path in Path(parent).iterdir()],['site-dist'])
    def test_dangling_destination_symlink_is_rejected(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist'
            output.symlink_to(Path(parent)/'missing-target')
            with patch.object(builder,'_build_into') as build_into:
                with self.assertRaisesRegex(ValueError,'new directory'):
                    builder.build(output,'development')
            build_into.assert_not_called()
            self.assertTrue(output.is_symlink())
            self.assertFalse((Path(parent)/'missing-target').exists())
    def test_dangling_symlink_created_during_build_is_not_replaced(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist'
            target=Path(parent)/'missing-target'
            def create_dangling_link(staging,revision):
                output.symlink_to(target)
                return {'revision':revision,'files':1,'bytes':0}
            with patch.object(builder,'_build_into',side_effect=create_dangling_link):
                with self.assertRaisesRegex(FileExistsError,'Output appeared while building'):
                    builder.build(output,'development')
            self.assertTrue(output.is_symlink())
            self.assertEqual(output.readlink(),target)
            self.assertFalse(target.exists())
            self.assertEqual([path.name for path in Path(parent).iterdir()],['site-dist'])
    def test_long_output_name_uses_bounded_staging_name(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/('o'*246)
            def succeed(staging,revision):
                self.assertLessEqual(len(staging.name.encode()),255)
                (staging/'index.html').write_text('complete')
                return {'revision':revision,'files':1,'bytes':8}
            with patch.object(builder,'_build_into',side_effect=succeed):
                builder.build(output,'development')
            self.assertEqual((output/'index.html').read_text(),'complete')
            self.assertEqual([path.name for path in Path(parent).iterdir()],[output.name])
    def test_publication_failure_removes_staging_and_preserves_absent_destination(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist'
            def succeed(staging,revision):
                (staging/'index.html').write_text('complete')
                return {'revision':revision,'files':1,'bytes':8}
            with patch.object(builder,'_build_into',side_effect=succeed), patch.object(builder.os,'rename',side_effect=OSError('publication failed')):
                with self.assertRaisesRegex(OSError,'publication failed'):
                    builder.build(output,'development')
            self.assertFalse(output.exists())
            self.assertEqual(list(Path(parent).iterdir()),[])
    def test_existing_destination_is_never_modified(self):
        with tempfile.TemporaryDirectory() as parent:
            output=Path(parent)/'site-dist';output.mkdir()
            (output/'owner.txt').write_text('keep')
            with patch.object(builder,'_build_into') as build_into:
                with self.assertRaisesRegex(ValueError,'new directory'):
                    builder.build(output,'development')
            build_into.assert_not_called()
            self.assertEqual((output/'owner.txt').read_text(),'keep')
if __name__=='__main__':unittest.main(verbosity=2)
