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
    # Additional, opt-in gallery mode. Prior photo/classic camera and lighting stay unchanged.
    if "/* STUDIO_GALLERY_FIT */" not in engine:
        engine = once(engine, "if(look==='photo'){StudioPhoto.cards(e.background,n)}",
                      "if(look!=='classic'){StudioPhoto.cards(e.background,n,look)}")
        engine = once(engine, "look==='photo'?.036:.022", "look!=='classic'?.036:.022")
        engine = once(engine, "look==='photo'&&weak?128:256", "look!=='classic'&&weak?128:256")
        engine = once(engine, "let studioLook='photo',c=bx(n,studioLook,a)",
                      "let studioLook=new URLSearchParams(location.search).get('look')==='gallery'?'gallery':'photo',c=bx(n,studioLook,a)")
        engine = once(engine, "if(next!=='classic' && next!=='photo')return;", "if(!['classic','photo','gallery'].includes(next))return;")
        engine = once(engine, "  fe();\n}\nJe('studioLook').onchange", "  fe();\n  if(m&&next==='gallery')V(w,false);\n}\nJe('studioLook').onchange")
        engine = once(engine, 'if(studioLook==="photo"){ge=StudioPhoto.backdrop(Ke,De,Me,Oe)}',
                      'if(studioLook!=="classic"){ge=StudioPhoto.backdrop(Ke,De,Me,Oe,studioLook)}')
        engine = once(engine, "function V(H,j=!0){", """
/* STUDIO_GALLERY_FIT */
// Fit a generic centered static scene using projected bounding corners. This only changes camera FOV;
// no geometry, physical dimensions, material, labels, model exports or asset data are changed.
function fitGallery(){
  if(!m||!s()||Y||t.clientWidth<1||t.clientHeight<1)return;
  let W=t.clientWidth,H=t.clientHeight,top=document.querySelector('header').getBoundingClientRect().bottom+12,
      bottom=document.querySelector('footer').getBoundingClientRect().top-15;
  let margin=Math.max(20,W*.075), mid=(top+bottom)/2;
  if(bottom-top<40){top=H*.18;bottom=H*.82;mid=H/2;}
  r.updateMatrixWorld(true);
  let d=m.userData.size,center=Rr(0,0,0).project(r),cx=(1+center.x)*W/2,cy=(1-center.y)*H/2;
  let ratio=.25;
  for(const sx of [-.5,.5])for(const sy of [-.5,.5])for(const sz of [-.5,.5]){
    let p=Rr(d.x*sx,d.y*sy,d.z*sz).project(r), x=(1+p.x)*W/2,y=(1-p.y)*H/2;
    if(!Number.isFinite(x)||!Number.isFinite(y))return;
    ratio=Math.max(ratio,x>=cx?(x-cx)/Math.max(12,W-margin-cx):(cx-x)/Math.max(12,cx-margin),
                              y>=cy?(y-cy)/Math.max(12,bottom-cy):(cy-y)/Math.max(12,cy-top));
  }
  r.fov=Qn.radToDeg(2*Math.atan(Math.tan(Qn.degToRad(r.fov)/2)*ratio*1.04));
  r.fov=Qn.clamp(r.fov,5,110);
  r.updateProjectionMatrix();q();
}
function V(H,j=!0){""")
        engine = once(engine,'ye=H==="persp"?.34*Math.pow(re.x/10.32,2):0',
                      'ye=H==="persp"&&studioLook!=="gallery"?.34*Math.pow(re.x/10.32,2):0')
        engine = once(engine,'ie(Rr(-ye,ye*.35,0),Fe,H==="persp"?22.48:22.26,j)}',
                      'ie(Rr(-ye,ye*.35,0),Fe,H==="persp"?22.48:22.26,studioLook==="gallery"?false:j);if(studioLook==="gallery")fitGallery()}')
    if "/* STUDIO_GALLERY_STATE */" not in engine:
        engine = once(engine, "let Y=false;\nfunction switchLook(next,force=false) {",
                      "let Y=false,galleryAutoFrame=true;/* STUDIO_GALLERY_STATE */\nfunction switchLook(next,force=false) {\n  const prior=studioLook,restoreFrame=galleryAutoFrame;")
        engine = once(engine,"  if(m&&next==='gallery')V(w,false);",
                      "  if(m&&next==='gallery')V(w,false);\n  else if(m&&prior==='gallery'&&restoreFrame){X();V(w,false);}")
        engine = once(engine,'r.setViewOffset(H,j,0,j/2-De,H,j),r.updateProjectionMatrix(),q()}function ie(',
                      'r.setViewOffset(H,j,0,j/2-De,H,j),r.updateProjectionMatrix();if(studioLook==="gallery"&&galleryAutoFrame)fitGallery();q()}function ie(')
        engine = once(engine,'function V(H,j=!0){if(!m)return;',
                      'function V(H,j=!0){if(!m)return;galleryAutoFrame=true;')
        engine = once(engine,'function tt(H){if(!m||!s())return;',
                      'function tt(H){if(!m||!s())return;if(studioLook==="gallery")galleryAutoFrame=false;')
        engine = once(engine,'o.addEventListener("start",()=>{cancelAnimationFrame(T)',
                      'o.addEventListener("start",()=>{if(studioLook==="gallery")galleryAutoFrame=false;cancelAnimationFrame(T)')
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
    if 'value="gallery"' not in html:
        html = once(html,'<option value="photo">摄影棚 · 柔光</option>',
                    '<option value="gallery">展陈 · 明亮</option><option value="photo" selected>摄影棚 · 柔光</option>')
        html = once(html,'</style>', """
body:not(.image) #stage[data-studio-look="gallery"]{--surface:var(--studio-dark)}
body.day:not(.image) #stage[data-studio-look="gallery"]{--surface:var(--studio-light)}
#stage[data-studio-look="gallery"] #view{filter:none}
</style>""")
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
