"""Portable editable ComfyUI graphs matching the official Wan 2.2 5B TI2V template.

Source layout and widget reference:
https://github.com/Comfy-Org/workflow_templates/blob/main/templates/video_wan2_2_5B_ti2v.json
No model download, custom nodes, credentials or remote execution.
"""
import json
import math
import re
import uuid
from pipeline.caption_timing import cues_for_shot

FPS = 24
UNET = "wan2.2_ti2v_5B_fp16.safetensors"
TEXT = "umt5_xxl_fp8_e4m3fn_scaled.safetensors"
VAE = "wan2.2_vae.safetensors"
NEGATIVE = "商品变形，颜色漂移，结构错位，镜头抖动，凭空出现的零部件，错误手指，跳帧，字幕，水印，文字，图纸，尺寸标注，过度锐化"
ROLE = {"H":"钩子 Hook", "S":"卖点 Features", "C":"收尾 CTA"}


def serialize(data):
    return json.dumps(data,ensure_ascii=False,indent=2).encode("utf8")


class Graph:
    """Build both LiteGraph and execution representations from the same typed connections."""
    def __init__(self):
        self.nodes = []
        self.links = []
        self.prompt = {}
        self.groups = []

    def add(self, kind, title, x, y, outputs=(), links=None, values=None, widgets=None, size=(290,135)):
        idx = len(self.nodes)+1
        inputs = []
        args = dict(values or {})
        for key,(src,port,typ) in (links or {}).items():
            if src is None:
                inputs.append(dict(name=key,type=typ,shape=7,link=None))
                continue
            out = self.nodes[src-1]["outputs"][port]
            if out["type"]!=typ:
                raise ValueError("连线类型不符")
            lid=len(self.links)+1
            self.links.append([lid,src,port,idx,len(inputs),typ])
            out["links"].append(lid)
            args[key]=[str(src),port]
            inputs.append(dict(name=key,type=typ,link=lid))
        node=dict(id=idx, type=kind, title=title, pos=[x,y], size=list(size), flags={}, mode=0,
                  order=idx-1, inputs=inputs,outputs=[dict(name=t,type=t,links=[]) for t in outputs],
                  properties={"cnr_id":"comfy-core","Node name for S&R":kind},
                  widgets_values=widgets if widgets is not None else list((values or {}).values()))
        if kind in ("LoadImage","SaveVideo"):
            node.update(color="#21394d",bgcolor="#182733")
        if kind=="CLIPTextEncode":
            node.update(color="#2c4237",bgcolor="#1e3028")
        self.nodes.append(node)
        self.prompt[str(idx)]={"class_type":kind,"inputs":args,"_meta":{"title":title}}
        return idx

    def build(self,prefix,clips):
        model=self.add("UNETLoader","01 · Wan 2.2 TI2V",0,10,["MODEL"],values=dict(unet_name=UNET,weight_dtype="default"))
        clip=self.add("CLIPLoader","02 · UMT5",0,220,["CLIP"],values=dict(clip_name=TEXT,type="wan",device="default"))
        vae=self.add("VAELoader","03 · VAE",0,410,["VAE"],values=dict(vae_name=VAE))
        sampler=self.add("ModelSamplingSD3","时间步偏移 · Shift",350,10,["MODEL"],{"model":(model,0,"MODEL")},dict(shift=8))
        negative=self.add("CLIPTextEncode","全片共用 · 负面提示",350,220,["CONDITIONING"],
                          {"clip":(clip,0,"CLIP")},dict(text=NEGATIVE),size=(315,220))
        refs={}
        for i,item in enumerate(clips):
            y=60+i*480
            name=item["input"]
            if name not in refs:
                refs[name]=self.add("LoadImage",item["image"]+" · 产品首帧",760,y,["IMAGE","MASK"],
                                    values=dict(image=name),widgets=[name,"image"],size=(285,360))
            pos=self.add("CLIPTextEncode",item["id"]+" · "+item["role"],1130,y,["CONDITIONING"],
                         {"clip":(clip,0,"CLIP")},dict(text=item["prompt"]),size=(380,182))
            latent=self.add("Wan22ImageToVideoLatent","竖屏 9:16 · 图生视频",1130,y+236,["LATENT"],
                            {"vae":(vae,0,"VAE"),"start_image":(refs[name],0,"IMAGE")},
                            dict(width=576,height=1024,length=item["frames"],batch_size=1),size=(380,150))
            seed=item["seed"]
            samples=self.add("KSampler",item["id"]+" · 采样",1590,y,["LATENT"],
                             {"model":(sampler,0,"MODEL"),"positive":(pos,0,"CONDITIONING"),
                              "negative":(negative,0,"CONDITIONING"),"latent_image":(latent,0,"LATENT")},
                             dict(seed=seed,steps=20,cfg=5,sampler_name="uni_pc",scheduler="simple",denoise=1),
                             widgets=[seed,"fixed",20,5,"uni_pc","simple",1],size=(290,298))
            decoded=self.add("VAEDecode","解码",1960,y,["IMAGE"],{"samples":(samples,0,"LATENT"),"vae":(vae,0,"VAE")})
            trimmed=self.add("ImageFromBatch","保留 "+str(item["keepFrames"])+" 帧",1960,y+202,["IMAGE"],
                             {"image":(decoded,0,"IMAGE")},dict(batch_index=0,length=item["keepFrames"]))
            video=self.add("CreateVideo","24 fps · 无声原片",2320,y,["VIDEO"],
                           {"images":(trimmed,0,"IMAGE"),"audio":(None,0,"AUDIO")},dict(fps=FPS))
            self.add("SaveVideo","输出 "+item["id"],2680,y,links={"video":(video,0,"VIDEO")},
                     values=dict(filename_prefix="video/"+prefix+"/"+item["id"],format="auto",codec="auto"),size=(330,330))
            self.groups.append(dict(id=i+1,title=f"{item['id']}  ·  {item['role']}  ·  {item['start']}–{item['end']} s",
                                    bounding=[1090,y-56,1970,462],color="#4d7497",font_size=23,flags={}))
        return dict(id=str(uuid.uuid5(uuid.NAMESPACE_URL,prefix+clips[0]["id"]+str(len(clips)))),
                    revision=0,last_node_id=len(self.nodes),last_link_id=len(self.links),nodes=self.nodes,links=self.links,
                    groups=self.groups,config={},extra={"ds":{"scale":.44,"offset":[75,85]}},version=.4),self.prompt


def timed_srt(cues):
    def stamp(seconds):
        ms=round(seconds*1000)
        return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"
    return "\n\n".join(f"{n}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}" for n,c in enumerate(cues,1))


def package(board,images,*,include_comfy=True):
    """Return archive members only. Never open a filename supplied by a client."""
    shots=board["shots"]
    if not 1<=len(shots)<=20 or not images or not isinstance(shots,list):
        raise ValueError("请选择有图的分镜")
    prefix="studio_"+re.sub(r"[^A-Za-z0-9_-]","_",board.get("sku") or "product")[:40]
    style=str(board.get("style",""))[:600]
    if re.search(r"(?i)(?:xai-|sk-)[a-z0-9_-]{14,}|https?://|file:/{2}|[a-z]:\\",json.dumps(board,ensure_ascii=False)):
        raise ValueError("画布包含链接或路径，请先清理")
    total=0
    cuts=[]
    cues=[]
    nodes=[dict(id=k,type="image",file=f"input/{prefix}/{k}.jpg") for k in images]
    edges=[]
    data={}
    for i,s in enumerate(shots):
        duration=float(s["duration"])
        if not .25<=duration<=60 or total+duration>60.01 or s["kind"] not in ROLE:
            raise ValueError("分镜分类或时长不合法")
        refs=s["imageIds"]
        if not refs or not all(k in images for k in refs):
            raise ValueError("画布配图不全")
        sid=f"SH{i+1:02}"
        title=str(s["title"])[:150]
        visual=str(s["visual"])[:3500]
        start=total
        total=round(total+duration,3)
        role=ROLE[s["kind"]]
        line=str(s.get("text") or "")
        cues.extend(cues_for_shot(dict(start=start,end=total,text=line)))
        nodes.append(dict(id=sid,type="shot",sourceId=s["id"],title=title,role=role,visual=visual,
                          text=line,emotion=s.get("emotion"),start=start,end=total,facts=s["factIds"],images=refs))
        edges.extend(dict(source=k,target=sid,input="product_reference") for k in refs)
        edges.append(dict(source=sid,target="ASSEMBLY",input="track",index=i))
        # Keep each branch close to 121 frames. Trim any extra frame deterministically.
        count=math.ceil(duration/5)
        for j in range(count):
            a=round((start+j*duration/count)*FPS)
            b=round((start+(j+1)*duration/count)*FPS)
            # The first selected image is the only start frame in native Wan TI2V.
            # Supplementary diagrams stay available to review without being burned into frames.
            options=s.get("firstImages") or [s.get("firstImage") or refs[0]]
            ref=options[min(len(options)-1,int(j*len(options)/count))]
            if ref not in refs:
                raise ValueError("首帧与镜头参考图不一致")
            text=(style+"。"+visual+f"。本次只拍此镜头的第 {j+1}/{count} 段（镜内 {a/FPS-start:.2f} 至 {b/FPS-start:.2f} 秒）。"
                  "只做一段自然动作，保持商品外观、比例、光向、布局连续。不生成文字、字幕或水印。")
            cuts.append(dict(id=f"{sid}_{j+1:02}",shot=sid,role=role,start=round(a/FPS,4),end=round(b/FPS,4),
                             image=ref,input=prefix+"/"+ref+".jpg",prompt=text,frames=4*math.ceil((b-a-1)/4)+1,
                             keepFrames=b-a,seed=8235700+i))
    nodes.append(dict(id="ASSEMBLY",type="timeline",duration=total,aspect="9:16",fps=FPS,clips=cuts,
                      captions="subtitles.srt",reviewRequired=True))
    data["canvas.json"]=serialize(dict(schema="meiying-storyboard-v1",title=board.get("title",""),
        language=board.get("language",""),style=style,facts=board.get("facts",[]),nodes=nodes,edges=edges))
    from pipeline.storyboard_map import summary_png
    data["canvas.png"]=summary_png(json.loads(data["canvas.json"]),images)
    data["subtitles.srt"]=timed_srt(cues).encode("utf8")
    if not include_comfy:
        return data
    data["comfy/workflow.json"],data["comfy/workflow_api.json"]=map(serialize,Graph().build(prefix,cuts))
    for cut in cuts:
        graph,job=Graph().build(prefix,[cut])
        data["comfy/segments/"+cut["id"]+".json"]=serialize(graph)
        data["comfy/execution/"+cut["id"]+"_api.json"]=serialize(job)
    for iid,raw in images.items():
        data["input/"+prefix+"/"+iid+".jpg"]=raw
    data["README.txt"]=f"""工作台分镜交接 · {total:g} 秒 · 9:16 · {len(cuts)} 段

给 Grok 网页
直接上传 canvas.json、storyboard.txt 与选中的 JPG。请先让 Grok 核对图片、镜头、时间和卖点的关系。canvas.json 是工作台分镜数据，Grok 是否直接生成视频取决于当前网页能力。

给 ComfyUI
1. 复制 input/{prefix} 整个子目录到 ComfyUI/input/ 下，保留目录名。
2. 在支持 Wan22ImageToVideoLatent、ImageFromBatch 和 SaveVideo 的新版 ComfyUI 中安装官方模型。
   models/diffusion_models/{UNET}
   models/text_encoders/{TEXT}
   models/vae/{VAE}
3. 先把 comfy/segments/{cuts[0]['id']}.json 拖入 ComfyUI 核对首帧，试跑单段。画面为 576×1024，24 fps。商品图可能含白底或尺寸字样，必要时先用同款干净的竖幅场景图替换首帧。每段只用一张图作为 Wan 首帧，其余图片在画布中供参考。
4. comfy/workflow.json 是整张可编辑生成图。一次运行会执行全部输出分支，占用较多显存和时间。可改用 segments 逐段执行。带 _api 的文件是 ComfyUI 本地执行节点参数，不会请求 Grok。工作流仅输出无声的独立片段。
5. 在工作台本地视频库中按钩子、卖点、收尾导入生成的片段。逐一审片后按 canvas.json 中 ASSEMBLY 的顺序勾选、裁剪、合成。新剪辑使用 30–50 秒，历史长稿需裁剪。subtitles.srt 是按脚本估时的全片字幕，配音后再校准。
6. 提示词由工作台的分镜字段生成。若手动修改了网页指令，以 storyboard.txt 作为补充说明，运行前核对正面提示词。没有自动购买、提交、发布或渲染。

模板依据 https://docs.comfy.org/tutorials/video/wan/wan2_2
""".encode("utf8")
    return data
