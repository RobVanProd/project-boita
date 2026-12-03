from importlib.util import spec_from_file_location,module_from_spec
from pathlib import Path
import copy
import unittest

spec=spec_from_file_location("pair",Path(__file__).with_name("cache-pair.py"));pair=module_from_spec(spec);spec.loader.exec_module(pair)
def fixture():
    s={"release":"r","entry":"b","adapter":{"vendor":"amd"},"browser":"c","perPipeline":[]}
    ps=[]
    for key,valid in [("same",True),("same",True),("old",False)]:
        ps.append({k:key for k in ("descriptor","vertex","fragment","layout","stageOptions","fixedFunction")})
        s["perPipeline"].append({"descriptor":key,"stageOutcomes":{"dxcFallback":1} if valid else {"cacheHit":2}})
    return s,{"identities":{"pipelines":ps,"shaderCounts":{"module":3}}}
class CacheIdentities(unittest.TestCase):
    def test_equal_multisets_respect_occurrences_and_outcomes(self):
        a,ra=fixture();b,rb=copy.deepcopy((a,ra));rb["identities"]["pipelines"][2]["descriptor"]="new"
        b["perPipeline"][1]["stageOutcomes"]={"cacheHit":2}
        r=pair.compare(a,b,ra,rb)
        self.assertEqual(r["pipelineFingerprints"]["descriptor"]["occurrencesShared"],2)
        self.assertEqual(r["atLeastOneDxcFallbackBoth"]["occurrencesShared"],1)
        self.assertEqual(r["allObservedStagesCacheHitBoth"]["occurrencesShared"],1)
    def test_refuses_changed_input_version_and_disjoint_or_wrong_thread(self):
        a,ra=fixture();b,rb=copy.deepcopy((a,ra));b["entry"]="new"
        with self.assertRaisesRegex(ValueError,"Different builds"):pair.compare(a,b,ra,rb)
        p={"tid":1,"ts":10,"dur":20}
        self.assertTrue(pair.contained({"tid":1,"ts":15},p))
        self.assertFalse(pair.contained({"tid":2,"ts":15},p))
        self.assertFalse(pair.contained({"tid":1,"ts":24,"dur":7},p))
if __name__=="__main__":unittest.main()
