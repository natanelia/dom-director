"""Run every focused Studio review journey before and after publication."""
import unittest
from bay_test import StudioBayTests
from brief_test import StudioBriefTests
from earth_test import StudioEarthTests, EarthDemoTests
from caption_search_test import StudioCaptionSearchTests
from scene_duplication_test import StudioSceneDuplicationTests
from selection_test import StudioSelectionTests
from appearance_test import StudioAppearanceTests
from voice_mix_test import StudioVoiceMixTests
from gesture_test import StudioReviewTests
from canvas_test import StudioCanvasTests
from keyframe_test import StudioKeyframeTests
from timeline_test import StudioTimelineTests
from audio_export_test import StudioAudioExportTests
from video_handoff_test import StudioVideoHandoffTests
from voice_audition_test import StudioVoiceAuditionTests
from voice_impact_test import StudioVoiceImpactTests
from timing_link_test import StudioTimingLinkTests
from timing_link_accessibility_test import StudioTimingLinkAccessibilityTests


def load_tests(loader, tests, pattern):
    # Explicit own-method selection avoids rerunning the inherited baseline suite.
    cases = []
    for case in (StudioBayTests, StudioBriefTests, StudioEarthTests, EarthDemoTests, StudioSceneDuplicationTests, StudioCaptionSearchTests, StudioVoiceMixTests,StudioAppearanceTests, StudioSelectionTests, StudioVoiceAuditionTests, StudioVoiceImpactTests, StudioTimingLinkTests, StudioTimingLinkAccessibilityTests, StudioVideoHandoffTests, StudioReviewTests, StudioCanvasTests, StudioKeyframeTests, StudioTimelineTests, StudioAudioExportTests):
        cases.extend(case(name) for name in case.__dict__ if name.startswith('test_'))
    return unittest.TestSuite(cases)


if __name__ == '__main__':
    unittest.main(verbosity=2)
