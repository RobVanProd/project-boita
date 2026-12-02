"""Trace Forest & Kim Starr's Lido Beach sea grape leaf. Licence and attribution in assets/sea-grape.json."""
import hashlib
from pathlib import Path
import sys
from PIL import Image, ImageDraw

source=Path(sys.argv[1])
if hashlib.sha256(source.read_bytes()).hexdigest()!= 'f67bdb5b9ed493e7e68b675ac22436832d5e6bdca0de59250a6619838f1dda05':
    raise ValueError('Expected Starr 031108-0019 on Wikimedia Commons')
im=Image.open(source).convert('RGB')
# Outline in the 525 x 394 registration. The petiole enters at (317,294).
contour=[(319,291),(325,309),(341,313),(359,312),(379,307),(395,298),(412,282),(431,264),
 (445,241),(457,215),(463,194),(462,166),(457,144),(447,121),(434,101),(417,83),
 (400,65),(379,47),(359,32),(335,21),(310,15),(289,13),(265,17),(242,23),(223,29),
 (202,39),(180,49),(159,64),(142,80),(124,96),(108,117),(96,137),(87,159),(80,184),
 (76,208),(75,233),(78,257),(87,281),(101,301),(117,319),(138,337),(161,351),
 (184,359),(209,363),(234,365),(258,363),(276,358),(290,349),(303,337),(313,318)]
scale=im.width/525
mask=Image.new('L',im.size)
ImageDraw.Draw(mask).polygon([(round(x*scale),round(y*scale)) for x,y in contour],fill=255)
im.putalpha(mask)
crop=(69,8,469,370)
im=im.crop(tuple(round(x*scale)for x in crop)).resize((512,464),Image.Resampling.LANCZOS)
out=Path('public/assets/vegetation/sea-grape/leaf.png');out.parent.mkdir(parents=True,exist_ok=True)
im.save(out,optimize=True)
print(hashlib.sha256(out.read_bytes()).hexdigest())
