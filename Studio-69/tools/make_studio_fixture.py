"""Build a local lighting test using only synthetic material spheres, no catalog models.
Usage: python make_studio_fixture.py PATH/TO/index.html OUTPUT_FOLDER
Open OUTPUT_FOLDER/index.html in an offline WebGL 2 browser.
"""
import base64, gzip, hashlib, json, math, re, struct, sys
from pathlib import Path

def create(source, target):
    target.mkdir(exist_ok=True, parents=True)
    positions, colors, indices = [], [], []
    for y in range(49):
        phi = math.pi*y/48
        for x in range(81):
            theta = 2*math.pi*x/80
            positions.extend([math.cos(theta)*math.sin(phi), math.cos(phi), math.sin(theta)*math.sin(phi)])
            colors.extend([1.,1.,1.])
    for y in range(48):
        for x in range(80):
            a = y*81+x
            indices.extend([a,a+1,a+81,a+1,a+82,a+81])
    chunks = [struct.pack('<%df'%len(v),*v) for v in (positions,colors)]
    chunks.append(struct.pack('<%dH'%len(indices),*indices))
    blob = b''.join(chunks); pad = lambda b, c: b + c * (-len(b) % 4)
    pos = dict(bufferView=0, componentType=5126, count=len(positions)//3, type="VEC3", min=[-1]*3,max=[1]*3)
    gltf = dict(asset={"version":"2.0"}, scene=0, scenes=[dict(nodes=[0,1,2])],
                buffers=[dict(byteLength=len(blob))], bufferViews=[dict(buffer=0,byteOffset=sum(map(len,chunks[:i])),byteLength=len(c)) for i,c in enumerate(chunks)],
                accessors=[pos,dict(bufferView=1, componentType=5126, count=len(colors)//3, type="VEC3"),
                           dict(bufferView=2,componentType=5123,count=len(indices),type="SCALAR")],
                nodes=[],meshes=[],materials=[])
    for i,(name,color,metal,rough) in enumerate([
        ('Brushed aluminum',[.69,.70,.72],1,.24),('Matte clay',[.43,.24,.16],0,.85),('Glazed ceramic',[.72,.74,.70],0,.11)]):
        gltf['materials'].append(dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=color+[1], metallicFactor=metal, roughnessFactor=rough)))
        gltf['nodes'].append(dict(mesh=i,translation=[(i-1)*2.65,0,0]))
        gltf['meshes'].append(dict(primitives=[dict(attributes=dict(POSITION=0,NORMAL=0,COLOR_0=1),indices=2,material=i)]))
    js=pad(json.dumps(gltf,separators=(',',':')).encode(),b' '); binary=pad(blob,b'\0')
    glb=struct.pack('<4sII',b'glTF',2,28+len(js)+len(binary))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(binary),b'BIN\0')+binary
    packed=base64.b64encode(gzip.compress(glb,mtime=0)).decode()
    def record(ident):
        return dict(cat='Material studies',name='Studio material study '+ident,id=ident,file='study-'+ident+'.glb',concept=False,
                    tris=len(indices),optic=False,bytes=len(glb),sha256=hashlib.sha256(glb).hexdigest(),
                    maps=[],groups=3,finishes=3,packed=len(packed),photo='',thumb='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=')
    records=[record(i) for i in ['01','02']]
    html=source.read_text(encoding='utf8')
    html,n=re.subn(r'(<script type="application/json" id="catalog">).*?(</script>)',
                   lambda m:m[1]+json.dumps(records)+m[2],html,flags=re.S)
    assert n==1
    (target/'index.html').write_text(html,encoding='utf8')
    data=target/'data';data.mkdir(exist_ok=True)
    for entry in records:
        (data/(entry['id']+'.js')).write_text('registerMesh("'+entry['id']+'","'+packed+'");',encoding='ascii')
    print("Fixture GLB SHA-256:",records[0]['sha256'])

if __name__=='__main__': create(Path(sys.argv[1]),Path(sys.argv[2]))
