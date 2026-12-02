"""Read the original registered channels from ambientCG's CC0 Grass 004 archive."""
from pathlib import Path
import hashlib
import io
import urllib.request
import zipfile

URL='https://ambientcg.com/get?file=Grass004_1K-JPG.zip'
ARCHIVE_SHA256='4b63495f459db8481f4d5144e4e9069345c81cf898cc71f2216f5dd3bb344469'

def fetch_grass(destination:Path,archive:bytes|None=None):
    if archive is None:
        request=urllib.request.Request(URL,headers={'User-Agent':'BIOTA material importer'})
        archive=urllib.request.urlopen(request,timeout=60).read()
    if hashlib.sha256(archive).hexdigest()!=ARCHIVE_SHA256:
        raise RuntimeError('Grass 004 archive differs from the pinned source.')
    files=[]
    with zipfile.ZipFile(io.BytesIO(archive)) as source:
        for member,channel in [('Color','diff'),('NormalGL','nor_gl'),('Roughness','rough')]:
            entry=f'Grass004_1K-JPG_{member}.jpg'
            blob=source.read(entry)
            file=destination/f'grass_004_{channel}_1k.jpg'
            file.write_bytes(blob)
            files.append(dict(path='public/assets/pbr/'+file.name,url=URL,archiveMember=entry,
                              sha256=hashlib.sha256(blob).hexdigest(),bytes=len(blob),channel=channel,
                              colorSpace='sRGB' if channel=='diff' else 'linear'))
    return dict(id='grass_004',source='https://ambientcg.com/view?id=Grass004',license='CC0-1.0',
                licenseSource='https://ambientcg.com/license',physicalWidthMetres=1.4,resolution=1024,
                sourceArchiveSHA256=ARCHIVE_SHA256,files=files)
