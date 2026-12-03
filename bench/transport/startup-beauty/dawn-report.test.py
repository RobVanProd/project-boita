from copy import deepcopy
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import unittest

spec=spec_from_file_location("dawn_report", Path(__file__).with_name("dawn-report.py"))
analyzer=module_from_spec(spec)
spec.loader.exec_module(analyzer)


class NativeTiming(unittest.TestCase):
    def setUp(self):
        self.rec={"nativeAnchors":{"first":10,"last":100,"fences":[{},{"start":55,"end":77},{}],"moduleGroups":{"0":2,"1":1},"stageGroups":{"0/2":2}},
                  "stages":[{"name":"biota-first-draw","start":22,"end":78,"detail":{"launchMeshes":14}}]}
        self.events=[{"ph":"M","name":"process_name","pid":2,"args":{"name":"GPU Process"}},
                     {"ph":"R","name":"biota-dawn-nav","pid":1,"ts":10000,"cat":"blink.user_timing"},
                     {"ph":"R","name":"biota-dawn-end","pid":1,"ts":100000,"cat":"blink.user_timing"}]
        def event(name,t,ph="X",d=0,pid=2,tid=0,cat="disabled-by-default-gpu.dawn",label=""):
            self.events.append({"pid":pid,"tid":tid,"ph":ph,"name":name,"dur":d,"ts":t,"cat":cat,"args":{"label":label}})
        event("WebGPUDecoderImpl::HandleDawnCommands",30000,"B")
        event("DeviceBase::APICreateRenderPipeline",38000,"X",26000,label="renderPipeline_ShadowMaterial_1")
        event("DeviceBase::APICreateShaderModule",44000,"X",4000)
        event("WebGPUDecoderImpl::HandleDawnCommands",70000,"E")
        event("DeviceBase::APICreateRenderPipeline",58000,"X",3000,tid=1)
        event("DeviceBase::APICreateRenderPipeline",80000,"X",20000)
        event("DeviceBase::APICreateRenderPipeline",60000,"X",4000,pid=1)
        event("GPU.CopyTexture",60000,"X",5000,cat="disabled-by-default-gpu.dawn.gpu_work")

    def test_clipped_intervals_union_and_thread_scope(self):
        data=analyzer.analyze(self.rec,self.events)
        self.assertEqual(data["offsetDisagreementMs"],0)
        self.assertEqual(data["distinctExactShadowVertexSources"],2)
        self.assertEqual(data["shadowStagePairCalls"],2)
        group=data["firstBeauty"]["classes"]["nativeRenderPipeline"]
        self.assertEqual(group,{"slices":2,"elapsedSumMs":29,"elapsedUnionMs":26})
        self.assertEqual(data["afterFence"]["classes"]["nativeRenderPipeline"]["elapsedUnionMs"],9)
        self.assertEqual(data["firstBeauty"]["classes"]["dawnDecoder"]["elapsedUnionMs"],40)
        self.assertEqual(data["firstBeauty"]["explicitShadowLabel"]["elapsedUnionMs"],26)
        self.assertNotIn("transferRelated",data["firstBeauty"]["classes"])

    def test_clipped_thread_cpu_is_bounded_separately_from_elapsed(self):
        for ev in self.events:
            if ev.get("ph")=="X" and ev["name"]=="DeviceBase::APICreateRenderPipeline":
                ev["tdur"]=ev["dur"]-1000
        group=analyzer.analyze(self.rec,self.events)["afterFence"]["classes"]["nativeRenderPipeline"]
        self.assertEqual(group["threadCpuLowerMs"],10)
        self.assertEqual(group["threadCpuUpperMs"],11)

    def test_compiler_must_be_contained_in_its_actual_thread_and_pipeline(self):
        origin={"pid":2,"tid":0,"ph":"X","cat":"gpu.dawn","args":{}}
        self.events += [{**origin,"name":"ShaderModuleD3D12::Compile","ts":40000,"dur":20000},
                        {**origin,"name":"CompileShaderDXC","ts":48000,"dur":8000},
                        {**origin,"tid":5,"name":"CompileShaderDXC","ts":50000,"dur":2000}]
        result=analyzer.analyze(self.rec,self.events)
        full=result["firstBeauty"]
        self.assertEqual(full["dxcInsideD3D12"]["elapsedUnionMs"],8)
        self.assertEqual(full["dxcWithOneNativePipelineParent"],1)
        self.assertEqual(full["dxcByPipelineLabel"][0]["label"],"ShadowMaterial")
        self.assertEqual(result["afterFence"]["dxcInsideD3D12"]["elapsedUnionMs"],1)

    def test_unregistered_anchors_and_missing_capture(self):
        events=deepcopy(self.events)
        events[2]["ts"]+=3500
        with self.assertRaisesRegex(ValueError,"anchors disagree"): analyzer.analyze(self.rec,events)
        with self.assertRaisesRegex(ValueError,"ambiguous trace clock"): analyzer.analyze(self.rec,[self.events[0],*self.events[2:]])
        with self.assertRaisesRegex(ValueError,"not captured"): analyzer.analyze(self.rec,self.events[:3])


if __name__=="__main__": unittest.main()
