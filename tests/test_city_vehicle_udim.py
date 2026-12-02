"""Exercise asymmetric UDIM tiles, a triangle spanning rows and shared glTF accessors."""
import sys
import tempfile
import unittest
from io import BytesIO
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from city_vehicle_udim import KINDS, add_atlases, put_accessor, read_accessor, source_tiles, tile_layout


class VehicleAtlasTest(unittest.TestCase):
    def test_source_rows_seams_and_shared_accessors(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            y,x=np.mgrid[:24,:24]
            for tile in (1001,1002,1011,1012):
                for kind in KINDS:
                    rgb=np.stack((x*8,y*7,np.full_like(x,(tile-1000)*10)),axis=-1).astype("uint8")
                    rgba=np.dstack((rgb,np.where(y<12,0,x*9).astype("uint8")))
                    Image.fromarray(rgba).save(folder/f"source_{kind}.{tile}.png")
            doc={"accessors":[],"bufferViews":[]}
            binary=bytearray()
            # The first triangle crosses two UDIM seams. The second one shares its position and UV accessors.
            uv=np.array([[.52,.63],[1.40,.44],[.81,-.67],[.22,.50],[.92,.15],[.72,.02]],dtype="<f4")
            pos=np.column_stack((uv,np.zeros(len(uv),dtype="<f4")))
            uv_id=put_accessor(doc,binary,uv,{"componentType":5126,"type":"VEC2"},34962)
            pos_id=put_accessor(doc,binary,pos,{"componentType":5126,"type":"VEC3","min":[]},34962)
            other_uv_id=put_accessor(doc,binary,1-uv,{"componentType":5126,"type":"VEC2"},34962)
            prims=[]
            for faces in [[[0],[1],[2]],[[3],[4],[5]]]:
                indices=put_accessor(doc,binary,np.array(faces),{"componentType":5123,"type":"SCALAR"},34963)
                prims.append({"indices":indices,"attributes":{"POSITION":pos_id,"TEXCOORD_0":uv_id,"TEXCOORD_1":other_uv_id}})
            doc["meshes"]=[{"primitives":prims}]
            prefix=bytes(binary)
            maps=add_atlases(doc,binary,folder,24,True)
            self.assertEqual(set(maps),set(KINDS))
            self.assertEqual(bytes(binary[:len(prefix)]),prefix)
            self.assertEqual(prims[1]["attributes"]["POSITION"],pos_id)
            self.assertNotEqual(prims[0]["attributes"]["TEXCOORD_0"],prims[1]["attributes"]["TEXCOORD_0"])
            offsets,dims,inner,pad=tile_layout(source_tiles(folder),24)
            weights=np.array([.19,.37,.44])
            area=lambda t:abs(np.linalg.det(np.stack((t[1]-t[0],t[2]-t[0]))))*.5
            for i,prim in enumerate(prims):
                faces=read_accessor(doc,binary,prim["indices"]).reshape(-1,3)
                self.assertTrue(len(faces)>1 if i==0 else len(faces)==1)
                xyz=read_accessor(doc,binary,prim["attributes"]["POSITION"])[:,:2]
                atlas_uv=read_accessor(doc,binary,prim["attributes"]["TEXCOORD_0"])
                uv1=read_accessor(doc,binary,prim["attributes"]["TEXCOORD_1"])
                np.testing.assert_allclose(uv1[faces],1-xyz[faces],atol=1e-6)
                self.assertAlmostEqual(sum(area(xyz[t]) for t in faces),area(uv[3*i:3*i+3]),places=6)
                for t in faces:
                    point=weights@xyz[t];cell=tuple(np.floor(point).astype(int))
                    expected=(offsets[cell]+(point-cell)*inner)/dims
                    np.testing.assert_allclose(weights@atlas_uv[t],expected,atol=1e-6)
            for k in KINDS:
                image=doc["images"][doc["textures"][maps[k]]["source"]]
                view=doc["bufferViews"][image["bufferView"]];start=view["byteOffset"]
                atlas=np.asarray(Image.open(BytesIO(binary[start:start+view["byteLength"]])))
                for cell,(left,top) in offsets.items():
                    tile=1001+cell[0]-10*cell[1]
                    expected=np.asarray(Image.open(folder/f"source_{k}.{tile}.png").convert("RGBA" if k=="Emissive" else "RGB")).copy()
                    if k=="N":expected[:,:,1]=255-expected[:,:,1]
                    np.testing.assert_array_equal(atlas[top:top+24,left:left+24],expected)
                    np.testing.assert_array_equal(atlas[top-pad,left+9],expected[0,9])
                    np.testing.assert_array_equal(atlas[top+23+pad,left+9],expected[-1,9])


if __name__=="__main__":
    unittest.main()
