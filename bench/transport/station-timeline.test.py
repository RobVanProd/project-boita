from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import unittest

def load(name):
    spec=spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    module=module_from_spec(spec);spec.loader.exec_module(module)
    return module

timeline, gaps=load("station-timeline-report"),load("station-frame-gap")

class StationTimeline(unittest.TestCase):
    def test_previous_issue_and_interframe_gap_close_the_raf_interval(self):
        a={"frame":114,"raf":0,"start":11,"end":45.2,"update":1.9,"submit":32.3}
        b={"frame":115,"raf":100,"start":103,"interval":100}
        report=gaps.association(a,b)
        self.assertEqual(report["precedingCpuStepMs"],34.2)
        self.assertEqual(report["fromPreviousStepEndToCurrentStartMs"],57.8)
        b["interval"]=98
        with self.assertRaises(ValueError):gaps.association(a,b)

    def test_report_keeps_native_and_main_thread_unions_separate(self):
        source=[{"name":"RunTask","pid":1,"tid":4,"ts":10,"dur":15},
                {"name":"RunTask","pid":1,"tid":4,"ts":15,"dur":2},
                {"name":"CompileShaderDXC","pid":2,"tid":9,"ts":12,"dur":12},
                {"name":"MinorGC","pid":1,"tid":8,"ts":11,"dur":11}]
        c=timeline.interval_classes(source,{1:"Renderer",2:"GPU Process"},(1,4))
        out=timeline.summarize_interval(12,22,c)
        self.assertEqual(out,{"wallMs":.01,"rendererMainTaskUnionMs":.01,"gpuServiceDxcUnionMs":.01})

    def test_cross_thread_intersection_counts_shared_time_once(self):
        self.assertEqual(timeline.interval_intersection(10,25,[(3,18),(14,21)],[(13,16),(14,29)]),8)

    def test_compiler_parent_requires_same_native_thread_and_time(self):
        rows=[{"name":"DeviceBase::APICreateRenderPipeline","pid":2,"tid":3,"ts":9,"dur":30,"args":{"label":"renderPipeline_ShadowMaterial_4"}},
              {"name":"ShaderModuleD3D12::Compile","pid":2,"tid":3,"ts":10,"dur":20},
              {"name":"CompileShaderDXC","pid":2,"tid":3,"ts":13,"dur":11,"tdur":8}]
        mark={(0,114,"callback"):{"ts":4},(0,115,"callback"):{"ts":20}}
        result=timeline.compiler_attribution(rows,mark,{2})["nestedCalls"][0]
        self.assertEqual((result["lastMarkedCallbackAtStart"],result["lastMarkedCallbackAtEnd"]),([0,114],[0,115]))
        self.assertEqual(result["threadCpuMs"],.008)
        rows[1]["tid"]=7
        with self.assertRaises(ValueError):timeline.compiler_attribution(rows,mark,{2})

if __name__=="__main__":unittest.main()
