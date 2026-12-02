"""Produce a sampler-budget control from the exact frozen old-surfaces bundle."""

import argparse, hashlib, json, re, shutil
from pathlib import Path

sha = lambda b: hashlib.sha256(b).hexdigest()
expected = "afa8b17ecb8267389f26d545fb4018a341a2263d0776e03a252a6e214e5cd9a3"


def replace_once(s, a, b):
    if s.count(a) != 1:
        raise ValueError("Unexpected frozen code shape: " + a)
    return s.replace(a, b, 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("archive", type=Path)
    ap.add_argument("out", type=Path)
    args = ap.parse_args()
    if args.out.exists():
        raise ValueError("Select a fresh output directory.")
    html = (args.archive / "index.html").read_text(encoding="utf8")
    bundle = re.search(r'src="(/assets/[^"]+\.js)"', html)[1].lstrip("/")
    original = (args.archive / bundle).read_bytes()
    code = original.decode("utf8")
    if sha(original) != expected:
        raise ValueError("This control is pinned to the old-surfaces build " + expected)
    # All symbols below are verified against this immutable build. Use the two
    # original TextureLoader images, including the browser's own JPEG decoder.
    # A DataTexture retains straight unsigned bytes with no premultiplication.
    helper = """
function archiveNormalAndRoughness(asset) {
  const normal=Hs(asset,"nor_gl"),rough=Hs(asset,"rough"),packed=new Vo();
  packed.name="Archived full normal + roughness / "+asset;
  for(const key of ["wrapS","wrapT","minFilter","magFilter","anisotropy","generateMipmaps","flipY","colorSpace"])
    packed[key]=normal[key];
  const originalsReady=Promise.all([...$S]);
  $S.push(originalsReady.then(()=>{
    const width=normal.image.width,height=normal.image.height;
    if(width!==rough.image.width||height!==rough.image.height)throw Error("Archive texture sizes disagree");
    const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
    const context=canvas.getContext("2d",{willReadFrequently:true,colorSpace:"srgb"});
    context.drawImage(normal.image,0,0);
    const rgba=context.getImageData(0,0,width,height).data;
    context.drawImage(rough.image,0,0);
    const roughness=context.getImageData(0,0,width,height).data;
    for(let k=0;k<rgba.length;k+=4)rgba[k+3]=roughness[k];
    packed.image={width,height,data:new Uint8Array(rgba.buffer)};
    packed.needsUpdate=true;
  }));
  return packed;
}
"""
    code = replace_once(code, "function hk(o){", helper + "function hk(o){")
    code = replace_once(
        code,
        'a=Hs("leafy_grass","nor_gl"),c=Hs("sparse_grass","nor_gl"),l=Hs("sandy_gravel_02","nor_gl"),u=Hs("leafy_grass","rough"),h=Hs("sandy_gravel_02","rough")',
        'a=archiveNormalAndRoughness("leafy_grass"),c=Hs("sparse_grass","nor_gl"),l=archiveNormalAndRoughness("sandy_gravel_02"),u=a,h=l',
    )
    code = replace_once(
        code, "Ve=fs(u,F).r;Z.normalNode=", "Ve=fs(u,F).a;Z.normalNode="
    )
    code = replace_once(
        code, "Z.roughnessNode=us(fs(h,k).r,Ve,S)", "Z.roughnessNode=us(fs(h,k).a,Ve,S)"
    )
    shutil.copytree(args.archive, args.out)
    digest = sha(code.encode("utf8"))
    replacement = "assets/legacy-surfaces-packed-" + digest[:10] + ".js"
    (args.out / replacement).write_text(code, encoding="utf8", newline="")
    (args.out / "index.html").write_text(
        html.replace("/" + bundle, "/" + replacement), encoding="utf8", newline=""
    )
    (args.out / "packing-control.json").write_text(
        json.dumps(
            dict(
                originalBundle=bundle,
                originalSHA256=expected,
                packedBundle=replacement,
                packedSHA256=digest,
                lightingControlSHA256="34c7d6bce1dba5c4d0a1889ccecc649f41e6b7a4f9a2e0b73eee085a0b7611ce",
                changes=[
                    "2 paired legacy JPEG samplers consolidated into RGBA DataTexture arrays with browser-decoded source bytes",
                    "RGB retains full original signed normals stored unmodified in their original bytes; A retains source roughness R",
                    "No UV, exposure, material values, lighting or geometry changes",
                ],
            ),
            indent=2,
        )
        + "\n",
        encoding="utf8",
    )
    print(str(args.out), digest)


if __name__ == "__main__":
    main()
