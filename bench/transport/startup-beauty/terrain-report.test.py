from copy import deepcopy
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import unittest

spec = spec_from_file_location("terrain", Path(__file__).with_name("terrain-report.py"))
terrain = module_from_spec(spec)
spec.loader.exec_module(terrain)


class TerrainReport(unittest.TestCase):
    def test_cross_worker_overlap_and_clipping(self):
        rows = [{"ts": 10, "dur": 10}, {"ts": 13, "dur": 15}, {"ts": 32, "dur": 2}]
        summary = terrain.dxc_span(rows, 15, 33)
        self.assertEqual(summary, {"slices": 3, "elapsedUnionMs": .014, "elapsedSumMs": .019})

    def test_only_registered_color_targets_qualify(self):
        draws = {"h": {'["output","normal","velocity","transport"]': 17, '["ShadowMap"]': 4}}
        self.assertEqual(terrain.scene_draws(draws, "h"), 17)
        self.assertEqual(terrain.scene_draws(draws, "missing"), 0)

    def test_reuse_can_move_work_without_saving_wall_time(self):
        phase = {"elapsedUnionMs": 30, "elapsedSumMs": 33}
        a = {"reference": {"source": "fixed"}, "prewarm": None, "normalPipelines": {"h": 1},
             "terrain": {"h": {"directColorDraws": 5, "byAttachment": {"MRT": 5}, "nativeParents": 1,
                              "firstBeautyDxcMs": 7}}, "unmatchedGroundNativeGroups": [],
             **{k: 120 for k in ["readyMs", "firstDrawStartMs", "firstValidatedDrawMs",
                                  "firstQueueFenceWaitMs", "first24MaxIntervalMs"]},
             **{k: phase.copy() for k in ["wholeOpeningDxc", "beforeBeautyDxc", "duringBeautyDxc"]}}
        b = deepcopy(a)
        b["terrain"]["h"]["firstBeautyDxcMs"] = 0
        b["prewarm"] = {"rows": [{"descriptor": "h"}], "completedBeforeDemand": True}
        b["beforeBeautyDxc"]["elapsedSumMs"] += 7
        b["duringBeautyDxc"]["elapsedSumMs"] -= 7
        result = terrain.compare(a,b)
        self.assertTrue(result["exactGroundDirectDrawsMatch"])
        self.assertTrue(result["eachOrdinaryGroundPipelineLostAllPreviouslyObservedDxc"])
        self.assertEqual(result["candidateMinusControlMs"]["readyMs"], 0)
        b["terrain"]["h"]["byAttachment"] = {"MRT": 0}
        b["terrain"]["h"]["nativeParents"] = 0
        result = terrain.compare(a,b)
        self.assertFalse(result["exactGroundDirectDrawsMatch"])
        self.assertFalse(result["eachOrdinaryGroundPipelineLostAllPreviouslyObservedDxc"])


if __name__ == "__main__":
    unittest.main()
