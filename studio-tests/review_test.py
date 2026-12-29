"""Run every focused Studio review journey before and after publication."""
import os
import unittest
from bay_test import StudioBayTests
from brief_test import StudioBriefTests
from earth_test import StudioEarthTests, EarthDemoTests
from caption_search_test import StudioCaptionSearchTests
from scene_duplication_test import StudioSceneDuplicationTests
from title_card_test import StudioTitleCardTests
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


# Group independent classes by measured browser time. Both CI and the full
# staged/public runner use this same inventory, including the canvas and Earth
# regressions. Only methods defined on each class belong to the focused suite.
GROUPS = {
    'earth': (EarthDemoTests, StudioEarthTests),
    'bay': (StudioBayTests, StudioBriefTests, StudioVideoHandoffTests),
    'player': (
        StudioVoiceMixTests, StudioVoiceAuditionTests, StudioVoiceImpactTests,
        StudioAudioExportTests, StudioCaptionSearchTests,
    ),
    'editing': (
        StudioSceneDuplicationTests, StudioTitleCardTests, StudioAppearanceTests, StudioSelectionTests,
        StudioReviewTests, StudioCanvasTests, StudioKeyframeTests, StudioTimelineTests,
        StudioTimingLinkTests, StudioTimingLinkAccessibilityTests,
    ),
}


def load_tests(loader, tests, pattern):
    group = os.environ.get('STUDIO_REVIEW_GROUP')
    groups = [GROUPS[group]] if group is not None else GROUPS.values()
    return unittest.TestSuite(
        case(name) for classes in groups for case in classes
        for name in case.__dict__ if name.startswith('test_')
    )


if __name__ == '__main__':
    unittest.main(verbosity=2)
