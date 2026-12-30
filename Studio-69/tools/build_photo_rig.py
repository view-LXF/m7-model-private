"""Embed the editable photographic rig into the catalog's self-contained, offline viewer.
Use: python Studio-69/tools/build_photo_rig.py [--check]
Requires only Python 3.8+; does not read, unpack or modify any model asset.
The renderer is vendored in the original HTML as a gzip bundle. On first install
the integration anchors must match exactly, otherwise nothing is written.
"""
from pathlib import Path
import base64
import gzip
import re
import sys

BASE = Path(__file__).resolve().parents[1]
INDEX = BASE / "index.html"
START, END = "/* STUDIO_RIG_SOURCE_START */", "/* STUDIO_RIG_SOURCE_END */"

def once(text, old, new):
    if text.count(old) != 1:
        raise ValueError("Unexpected viewer revision; anchor changed: " + old[:68])
    return text.replace(old, new, 1)

def build(html):
    tag = re.search(r'(<script type="application/octet-stream" id="engine">)([^<]+)(</script>)', html)
    if tag is None:
        raise ValueError("Missing inline engine")
    engine = gzip.decompress(base64.b64decode(tag[2])).decode()
    previous_engine = engine
    rig = START + "\n" + (BASE / "tools/photo-rig.js").read_text(encoding="utf-8").strip() + "\n" + END + "\n"
    if START in engine:
        previous = engine[engine.index(START):engine.index(END) + len(END)+1]
        engine = once(engine, previous, rig)
    else:
        # Use existing PMREM and nodes, adding no per-frame pass, asset or material changes.
        engine = once(engine, "function bx(s){", rig+"function bx(s,look='classic',weak=false){")
        engine = once(engine, "}n(-3.8,4.7,4.6", "}if(look==='photo'){StudioPhoto.cards(e.background,n)}else{n(-3.8,4.7,4.6")
        engine = once(engine, "1.65,16446699);let i=new Cs(s)", "1.65,16446699)}let i=new Cs(s)")
        engine = once(engine, "r=i.fromScene(e,.022,.08,32,{size:256})",
                      "r=i.fromScene(e,look==='photo'?.036:.022,.08,32,{size:look==='photo'&&weak?128:256})")
        engine = once(engine, "let c=bx(n);i.environment=c.texture",
                      "let studioLook='photo',c=bx(n,studioLook,a);i.environment=c.texture")
        engine = once(engine, "n.toneMappingExposure=1.045*j/100", "n.toneMappingExposure=StudioPhoto.exposure(studioLook)*j/100")
        engine = once(engine, 'Je("rotateLight").disabled=Je("lightPower").disabled=!!D.value',
                      'Je("studioLook").disabled=Je("rotateLight").disabled=Je("lightPower").disabled=!!D.value')
        engine = once(engine, 'for(let[J,z]of Oe?[[0,"#f3f5f6"]',
                      'if(studioLook==="photo"){ge=StudioPhoto.backdrop(Ke,De,Me,Oe)}else for(let[J,z]of Oe?[[0,"#f3f5f6"]')
        # Re-bake the active look after a context loss. Only one env target retained at steady state.
        engine = once(engine, 'e.addEventListener("webglcontextrestored",()=>{s()&&',
                      'e.addEventListener("webglcontextrestored",()=>{switchLook(studioLook,true);s()&&')
        engine = once(engine, 'let Y=!1;async function $(H,j,re){', '''
let Y=false;
function switchLook(next,force=false) {
  if(next!=='classic' && next!=='photo')return;
  if(force || next!==studioLook){
    const target=bx(n,next,a),old=c;
    i.environment=target.texture;
    c=target;
    old.dispose();
    studioLook=next;
  }
  StudioPhoto.apply(next,i,n,l,u,ou,Lo);
  Je('studioLook').value=next;
  fe();
}
Je('studioLook').onchange=ev=>switchLook(ev.target.value);
switchLook(studioLook);
async function $(H,j,re){''')
    compressed = tag[2]
    if engine != previous_engine:
        packed = gzip.compress(engine.encode(), compresslevel=9, mtime=0)
        compressed = base64.b64encode(packed[:9] + bytes([255]) + packed[10:]).decode()
    html = html[:tag.start(2)] + compressed + html[tag.end(2):]
    if 'id="studioLook"' not in html:
        html = once(html, '<label><span>方向</span>', '''<label class="pass"><span>布光</span><select id="studioLook" aria-label="布光风格">
            <option value="photo">摄影棚 · 柔光</option><option value="classic">原版布光</option>
          </select></label>
          <label><span>方向</span>''')
        html = once(html, '</style>', '''
body:not(.image) #stage[data-studio-look="photo"]{--surface:var(--studio-dark)}
body.day:not(.image) #stage[data-studio-look="photo"]{--surface:var(--studio-light)}
#stage[data-studio-look="photo"] #view{filter:none}
#lightPanel{max-height:min(72vh,450px);overflow-y:auto;overscroll-behavior:contain}
</style>''')
    return html

if __name__ == "__main__":
    original = INDEX.read_bytes()
    output = build(original.decode("utf-8")).encode("utf-8")
    if sys.argv[1:] == ["--check"]:
        if original != output:
            sys.exit("Stale viewer: rerun build_photo_rig.py")
        print("OK: inline rig matches source")
    elif sys.argv[1:]:
        sys.exit(__doc__)
    elif original != output:
        INDEX.write_bytes(output)
        print("Updated " + str(INDEX))
