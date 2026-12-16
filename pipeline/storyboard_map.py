"""A contact sheet of the real canvas graph, for recipients without a graph editor."""
import io
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter


@lru_cache(maxsize=20)
def font(size, bold=False):
    path=Path("C:/Windows/Fonts/msyhbd.ttc" if bold else "C:/Windows/Fonts/msyh.ttc")
    if not path.is_file():
        path=Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
    return ImageFont.truetype(str(path),size) if path.is_file() else ImageFont.load_default()


def summary_png(board, photos):
    assets=[n for n in board["nodes"] if n["type"]=="image"]
    shots=[n for n in board["nodes"] if n["type"]=="shot"]
    timeline=board["nodes"][-1]
    h=max(1110,300+len(shots)*256,300+len(assets)*158)
    canvas=Image.new("RGB",(1900,h),"#101522")
    d=ImageDraw.Draw(canvas)
    ink="#f0f5ff";muted="#a9bbd4";cyan="#61d7e2"
    for x in range(15,1900,22):
        for y in range(158,h-64,22):
            d.point((x,y),fill="#2d3951")
    def label(x,y,v,sz=20,color=ink,bold=False,maxw=None):
        face=font(sz,bold)
        value=str(v)
        if maxw and d.textlength(value,font=face)>maxw:
            while len(value)>1 and d.textlength(value+"…",font=face)>maxw:
                value=value[:-1]
            value+="…"
        d.text((x,y),value,font=face,fill=color,anchor="lm")
    def box(x,y,w,height,border="#34445f",fill="#1b2435"):
        d.rounded_rectangle((x,y,x+w,y+height),radius=16,fill=fill,outline=border,width=2)
    def pin(x,y,color=cyan):
        d.ellipse((x-7,y-7,x+7,y+7),fill="#101522",outline=color,width=3)
    def pos(i,n):
        return round(245+(h-330)*(i+.5)/n)
    def color(s):
        return {"钩":"#75d1eb","卖":"#ac9bff","收":"#76e3b4"}[s["role"][0]]
    layer=Image.new("RGBA",canvas.size)
    l=ImageDraw.Draw(layer)
    def wire(x,y,u,v,shade):
        pts=[]
        for i in range(51):
            t=i/50
            pts.append((x+(u-x)*(.5*(3*t-3*t*t+2*t*t*t)),y+(v-y)*(3*t*t-2*t*t*t)))
        l.line(pts,fill=shade+"b0",width=3)
        l.polygon([(u-11,v-5),(u-3,v),(u-11,v+5)],fill=shade)
    right_y=h//2+80
    for j,s in enumerate(shots):
        y=pos(j,len(shots))
        for i,a in enumerate(assets):
            if a["id"] in s["images"]:
                wire(398,pos(i,len(assets)),675,y,color(s))
        wire(1270,y,1465,right_y,color(s))
    blur=layer.filter(ImageFilter.GaussianBlur(5))
    canvas.paste(blur,mask=blur.getchannel("A"))
    canvas.paste(layer,mask=layer.getchannel("A"))
    d=ImageDraw.Draw(canvas)
    label(66,48,"MEIYING   /   VIDEO STUDIO",18,cyan,True)
    label(66,104,board["title"],31,ink,True,1300)
    label(1450,83,f"{timeline['duration']:g} s    /    9:16    /    {board['language']}",25,ink,True)
    d.line((64,148,1835,148),fill="#33425b",width=2)
    for x,txt in [(66,"01    商品图   /   ASSETS"),(675,"02    已选分镜   /   SHOTS"),(1465,"03    后期组装   /   ASSEMBLY")]:
        label(x,198,txt,20,muted,True)
    for i,a in enumerate(assets):
        y=pos(i,len(assets))
        box(66,y-64,332,128)
        im=Image.open(io.BytesIO(photos[a["id"]])).convert("RGB")
        preview=ImageOps.pad(im,(146,100),color="#ffffff")
        canvas.paste(preview,(80,y-50))
        label(248,y-13,a["id"],22,ink,True)
        label(248,y+19,"商品参考",17,muted)
        pin(398,y)
    for j,s in enumerate(shots):
        y=pos(j,len(shots));shade=color(s)
        box(675,y-104,595,208,shade)
        pin(675,y,shade);pin(1270,y,shade)
        label(702,y-68,s["id"]+"    "+s["role"],21,shade,True)
        label(1085,y-68,f"{s['start']:g} – {s['end']:g} s",21,muted,True)
        label(702,y-23,s["title"],24,ink,True,528)
        label(702,y+20,"图    "+"  ·  ".join(s["images"]),17,muted,False,528)
        label(702,y+65,"据    "+"  ·  ".join(s["facts"]),17,muted,False,528)
    box(1465,right_y-178,366,356,"#566985")
    pin(1465,right_y)
    label(1492,right_y-138,"成片时间线",26,ink,True)
    label(1492,right_y-95,"FINAL ASSEMBLY",16,muted,True)
    x=1492
    for s in shots:
        end=1492+round(310*s["end"]/timeline["duration"])
        d.rounded_rectangle((x,right_y-47,max(x+1,end-3),right_y-4),radius=4,fill=color(s))
        x=end
    label(1492,right_y+27,f"{len(shots)} 镜  /  {len(timeline['clips'])} 个渲染片段",19,ink,True)
    label(1492,right_y+77,"剪辑   →   口播与字幕   →   审片",17,muted)
    label(1492,right_y+128,"9:16    ·    24 fps    ·    MP4",18,cyan,True)
    label(66,h-43,"统一风格    "+board["style"],17,muted,False,1390)
    label(1492,h-43,"制作计划   /   待渲染与审片",17,muted)
    out=io.BytesIO()
    canvas.save(out,format="PNG")
    return out.getvalue()
