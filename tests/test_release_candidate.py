"""Keep release claims tied to inspectable contracts, not design-only completion."""
import json
from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
class ReleaseCandidateTests(unittest.TestCase):
    def test_packages_remain_private_and_candidate_versions_match(self):
        core=json.loads((ROOT/'packages/core/package.json').read_text())
        react=json.loads((ROOT/'packages/react/package.json').read_text())
        status=json.loads((ROOT/'docs/implementation-status.json').read_text())
        self.assertTrue(core['private']);self.assertTrue(react['private'])
        self.assertEqual(core['version'],react['version']);self.assertEqual(core['version'],status['packageCandidate'])
        self.assertFalse(status['npmPublished'])
    def test_manual_and_optional_gates_are_not_marked_certified(self):
        status=json.loads((ROOT/'docs/implementation-status.json').read_text())
        self.assertEqual([m['id'] for m in status['milestones']],[f'M{i}' for i in range(7)])
        self.assertGreaterEqual(len(status['manualGates']),5)
        self.assertIn('Browser-only video export and general-host rendering',status['optionalDeferred'])
        self.assertNotEqual(status['milestones'][-1]['status'],'certified')
    def test_local_video_candidate_does_not_claim_browser_or_general_host_support(self):
        status=json.loads((ROOT/'docs/implementation-status.json').read_text())
        video=next(item for item in status['extensions'] if item['id']=='local-video-renderer')
        self.assertEqual(video['status'],'implementation-candidate')
        self.assertEqual(video['delivery'],'local-cli')
        self.assertEqual(video['host'],'orbit-960x540')
        self.assertEqual(set(video['supportedHosts']), {'sky', 'run', 'earth', 'orbit'})
        self.assertGreaterEqual(len(video['limits']),5)
        self.assertTrue((ROOT/video['docs']).is_file())
    def test_performance_summary_preserves_method_and_provenance(self):
        evidence=json.loads((ROOT/'docs/evidence/performance.json').read_text())
        self.assertTrue(evidence['complete']);self.assertTrue(evidence['budgetMet'])
        self.assertEqual(evidence['cleanup']['cycles'],100)
        self.assertEqual(len(evidence['testedCommit']),40)
        self.assertEqual(len(evidence['rawResultsSha256']),64)
        self.assertEqual(evidence['method']['measuredRuns'],20)
        self.assertIn('paint',evidence['method']['excluded'])
        self.assertEqual(len(evidence['workloads']),3)
if __name__=='__main__':unittest.main(verbosity=2)
