"""Fast checks without requiring a Windows linker or GPU."""
import json
import tempfile
import unittest
from pathlib import Path

from studio import emitter, optical_meter, optical_shader, titles
from studio.mini import plan
from studio.player import frame_count, frame_ms
from studio.project import (Problem, ROOT, blank, example, project_id, read,
                            reference, split, validate)
from studio.server import Studio, inspect
from studio.toolchain import PINNED, bundled


class RiverTests(unittest.TestCase):
    def setUp(self):
        self.doc = example('river')
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.out = Path(temp.name)

    def test_examples(self):
        for doc in (self.doc, blank('river')):
            validate(doc)
            self.assertFalse(inspect(doc)['native'])
        self.assertEqual(reference('river')['size'], 3876)
        for tool in PINNED:
            self.assertTrue(Path(bundled(tool)).is_file())

    def test_track_roundtrip(self):
        split(self.doc, self.out)
        self.assertEqual(self.doc, read(self.out))
        self.assertEqual(project_id(self.doc), project_id(read(self.out)))

    def test_saved_copy_is_independent(self):
        studio = Studio(self.doc, self.out)
        self.addCleanup(studio.close)
        edited = dict(self.doc, title='New scene')
        saved = studio.post('save', {'doc': edited})
        self.assertEqual(read(studio.project_path(saved['id'])), edited)
        self.assertNotEqual(example('river')['title'], edited['title'])
        with self.assertRaises(Problem):
            studio.project_path('../example')

    def test_native_override_requires_consent(self):
        doc = dict(self.doc, source={'main.c': '/* edit */'})
        self.assertTrue(inspect(doc)['native'])
        with self.assertRaises(Problem):
            emitter.emit(doc, self.out)
        with self.assertRaises(Problem):
            inspect(dict(self.doc, source={'../main.c': '/* edit */'}))

    def test_frame_grid_and_camera(self):
        for fps in (24, 25, 30, 50, 60, 120):
            last = frame_count(109000, fps) - 1
            self.assertLess(frame_ms(last, fps, 109000), 109000)
            with self.assertRaises(Problem):
                frame_ms(last + 1, fps, 109000)
        start = {k:self.doc['camera'][k] for k in ('x','height','yaw','pitch','lens')}
        keys = [dict(start, ms=0), dict(start, ms=8000, lens=2.1)]
        self.doc['camera']['keys'] = keys
        validate(self.doc)
        self.assertIn('mix(1.9,2.1', emitter.shader(self.doc))
        keys.reverse()
        with self.assertRaises(Problem):
            validate(self.doc)

    def test_all_effects(self):
        costs = optical_meter.reference_costs()['river']
        library = optical_shader.web_library('river')
        for mode, folder in (('mini','mini'),('full','optics')):
            report = json.loads((ROOT/'checks'/folder/'river.json').read_text())
            self.assertEqual(report['project'], project_id(self.doc))
            self.assertEqual(set(library), set(costs[mode]['']['delta']))
            for name in library:
                with self.subTest(effect=name, mode=mode):
                    doc = dict(self.doc, effects=[{'type':name,'mini':mode=='mini'}])
                    validate(doc)
                    emitter.emit(doc, self.out)
                    self.assertNotIn('{{', (self.out/'scene.frag').read_text())
                    if mode == 'full':
                        self.assertIn('void main', (self.out/'effects.frag').read_text())

    def test_effect_order_and_title(self):
        doc = dict(self.doc, effects=[{'type':'grain','mini':True},
                                      {'type':'bloom'}, {'type':'shade','mini':True}])
        self.assertEqual(plan(doc).baked, 1)
        self.assertEqual([layer['type'] for layer in plan(doc).post], ['bloom','shade'])
        self.assertEqual(titles.title(titles.set_title(doc,'River')), 'River')
        self.assertEqual(titles.set_title(titles.set_title(doc,'River'),''), doc)
        with self.assertRaises(Problem):
            titles.set_title(doc, 'x' * 64)


if __name__ == '__main__':
    unittest.main()
