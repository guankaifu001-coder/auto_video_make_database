"""Grok website handoff and shared, dedicated browser lifecycle."""
import base64
import json
import re
import threading
import uuid
from pathlib import Path
from urllib.parse import urlsplit

from pipeline.grok_shot import image_data
from pipeline.segment_store import digest
from pipeline.video_package import save_package, index_refill

_STAGE_LOCK = threading.Lock()
LIMIT = 14
URL = "https://grok.com/"


def stage_files(store, data):
    # Only accept explicit text and content-addressed image IDs, never client paths.
    text = data.get("text", "").strip()
    images = data.get("images", [])
    if not text or len(text) > 24000 or re.search(r"(?i)(?:xai-|sk-)[A-Za-z0-9_-]{14,}|file:///|(?:\b[a-z]:\\)|https?://", text):
        raise ValueError("请提供不带密钥、文件路径和网址的脚本，最多 24000 字")
    if not isinstance(images,list) or len(images) > LIMIT:
        raise ValueError("每次最多带入 14 张商品图，请逐镜选择")
    if len({i["name"] for i in images}) != len(images):
        raise ValueError("图片名重复")
    files = {}
    for img in images:
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,48}",img["name"]) or not re.fullmatch("[a-f0-9]{64}",img["mediaId"]):
            raise ValueError("图片编号无效")
        raw = image_data(store, img["mediaId"])["url"].split(",",1)[1]
        files[img["name"]+".jpg"] = base64.b64decode(raw)
    board=data.get("board")
    pure = data.get("grokOnly") is True
    if board:
        from pipeline.comfy_export import package
        extra=package(board,{k[:-4]:v for k,v in files.items()},include_comfy=not pure)
        files.update(extra)
    takes = data.get("takes") or []
    if pure and board and not takes:
        raise ValueError("请先选择至少一个 Grok 片段")
    include_photos = pure and data.get("includePhotos") is True
    imagine_files = {}
    refill = []
    if include_photos:
        imagine_files.update({"商品图/"+img["name"]+".jpg":files[img["name"]+".jpg"] for img in images})
    if takes:
        if not board or not isinstance(takes,list) or len(takes)>40:
            raise ValueError("请核对 Grok 分段计划")
        timeline, plan = [], []
        seconds = 0
        for i,t in enumerate(takes):
            name = f"G{i+1:02}"
            first = t["first"]
            duration = float(t["duration"])
            prompt = t["prompt"]
            if (not 0 < duration <= 15 or first not in {img["name"] for img in images} or not isinstance(prompt,str) or not prompt.strip()
                    or not 1 <= len(prompt) <= 10000 or re.search(
                    r"(?i)(?:xai-|sk-)[A-Za-z0-9_-]{14,}|file:///|(?:\b[a-z]:\\)|https?://", prompt)):
                raise ValueError("请核对本段时长、配图和指令")
            if include_photos:
                linked = [s for s in board["shots"] if s["id"] == t.get("sourceId") or
                          re.fullmatch(re.escape(s["id"])+r"-part[0-9]+", str(t.get("sourceId")))]
                if len(linked)!=1 or first not in linked[0]["imageIds"]:
                    raise ValueError(name+" 首帧未在本镜勾选，请重新配图。")
                shot = linked[0]
                if t.get("kind", shot["kind"]) != shot["kind"]:
                    raise ValueError(name+" 的分类与镜头不符。")
                refill.append(dict(id=name, kind=shot["kind"], shot=shot["id"], duration=duration,
                                   title=shot["title"], image=first, text=str(t.get("text") or "")[:3000],
                                   factIds=shot.get("factIds", [])))
                if any(m != first for m in re.findall(r"(?<![a-zA-Z0-9])IMG[0-9]{2,}(?![a-zA-Z0-9])",prompt)):
                    raise ValueError(name+" 指令与首帧图号不符，请核对本段指令。")
            if pure:
                plan.append(dict(id=name, start=seconds, end=round(seconds+duration,3),image=first,
                                 file=name+".jpg",prompt=name+".txt",sourceId=t.get("sourceId"),kind=t.get("kind")))
                imagine_files[name+".jpg"] = files[first+".jpg"]
                imagine_files[name+".txt"] = prompt.encode("utf8")
                seconds=round(seconds+duration,3)
                continue
            files[f"Grok/{name}/prompt.txt"] = prompt.encode("utf8")
            files[f"Grok/{name}/{first}.jpg"] = files[first+".jpg"]
            plan.append(dict(id=name, start=seconds, end=round(seconds+duration,3), image=first,
                             file=f"Grok/{name}/{first}.jpg", prompt=f"Grok/{name}/prompt.txt",
                             sourceId=t.get("sourceId"), kind=t.get("kind")))
            timeline.append(f"{name}   {seconds:g}–{seconds+duration:g}s   {first}.jpg")
            seconds=round(seconds+duration,3)
        if abs(seconds-sum(float(s["duration"]) for s in board["shots"]))>.01:
            raise ValueError("分段时长与画布不一致")
        if include_photos:
            order = list(dict.fromkeys(r["shot"] for r in refill))
            if (order != [s["id"] for s in board["shots"]] or
                    [r["shot"] for r in refill] != sorted((r["shot"] for r in refill), key=order.index) or
                    any(abs(sum(r["duration"] for r in refill if r["shot"] == s["id"])-float(s["duration"]))>.01
                        for s in board["shots"])):
                raise ValueError("请核对每个镜头的分段顺序与时长。")
        if pure:
            canvas=json.loads(files["canvas.json"])
            for node in canvas["nodes"]:
                if node["type"]=="image":
                    node["file"]=("商品图/"+node["id"]+".jpg") if include_photos else next((r["file"] for r in plan if r["image"]==node["id"]),None)
                if node["type"]=="timeline":
                    node["clips"]=plan
            if include_photos:
                names = {"H":"钩子","S":"卖点","C":"收尾"}
                mapping = ["按顺序把 G 编号 JPG 和同名 TXT 交给 Grok Imagine。请下载 MP4 后按下方建议命名，导回工作台。", ""]
                for clip, row in zip(plan,takes):
                    name=clip["id"]
                    mapping.append(f'{name}  {clip["start"]:g}–{clip["end"]:g} 秒  {clip["image"]}  {clip["sourceId"]}  {names.get(clip["kind"],"")}  建议下载名 {name}.mp4')
                    if row.get("imageReason"):
                        refs=row.get("referenceImages",[])
                        if not isinstance(refs,list) or any(x not in {im['name'] for im in images} for x in refs):
                            raise ValueError("辅助参考图不在本次商品图中。")
                        mapping.append("选图依据  "+str(row["imageReason"])[:700])
                        if refs:mapping.append("辅助参考  "+" / ".join(refs)+"（仅用于核对，首帧见上方）")
                    mapping.append("后期口播  "+str(row.get("text",""))+"\n")
                imagine_files["脚本/01_分段与回填说明.txt"]="\n".join(mapping).encode("utf8")
                imagine_files["脚本/02_全片脚本.txt"]=text.encode("utf8")
                imagine_files["脚本/03_口播字幕.srt"]=files["subtitles.srt"]
            files["canvas.json"]=json.dumps(canvas,ensure_ascii=False,indent=2).encode("utf8")
        else:
            files["Grok/制作顺序.txt"]=("\n".join(["每段上传一张 JPG 到 Imagine，再粘贴同目录的 prompt.txt。",*timeline])).encode("utf8")
    packet_id = digest(["folder-v2",text,images,board,takes,pure,include_photos] if takes else ["folder-agent-v1",text,images,board])[:32]
    root = store.root / "grok-web" / packet_id
    root.mkdir(parents=True, exist_ok=True)
    files["storyboard.txt"] = text.encode("utf8")
    # Keep an immutable staging copy for previews, distinct from the editable library.
    with _STAGE_LOCK:
        for name, raw in files.items():
            if "/" in name and name not in ("comfy/workflow.json","comfy/workflow_api.json"):
                continue
            target = root / Path(name).name
            if target.is_file() and target.read_bytes() == raw:
                continue
            tmp = root/(uuid.uuid4().hex+".part")
            try:
                tmp.write_bytes(raw)
                tmp.replace(target)
            finally:
                tmp.unlink(missing_ok=True)
    saved = save_package(store, imagine_files or files, data)
    if refill:
        index_refill(store, saved, data, refill)
    return dict(id=packet_id, files=list(files), takeCount=len(takes), path="/api/grok/web/files/"+packet_id+"/",
                **saved)


def local_file(store, packet_id, name):
    if not re.fullmatch('[a-f0-9]{32}',packet_id) or not re.fullmatch(
            r'(?:[A-Za-z0-9_-]{1,48}\.jpg|storyboard\.txt|canvas\.(?:json|png)|workflow(?:_api)?\.json|subtitles\.srt)',name):
        raise ValueError("文件名无效")
    path = store.root / "grok-web" / packet_id / name
    if not path.resolve().is_relative_to((store.root/"grok-web").resolve()) or not path.is_file():
        raise ValueError("网页交接文件不存在，请重新准备")
    return path


def locate_composer(page):
    # Only operate on the visible public composer. No internal endpoints or cookie access.
    if urlsplit(page.url).scheme != "https" or urlsplit(page.url).netloc != "grok.com":
        raise ValueError("请在工作台专用窗口完成 Grok 登录，再重新填入")
    page.locator('textarea:visible,[contenteditable="true"]:visible').first.wait_for(timeout=16000)
    if page.get_by_text(re.compile(r"^(?:Log in|Sign in|登录|登入|登陆)$", re.I),exact=True).first.is_visible():
        raise ValueError("请先在工作台专用 Edge 窗口登录 Grok，再点「填入 Grok 网页」。未上传素材。")
    ready = page.locator('a[href*="/c/"],button[aria-label*="account" i],button[aria-label*="user menu" i],button[data-testid="account-menu-button"],button[aria-label*="账号"],button[aria-label*="profile" i],button[aria-label*="账户"],button[aria-label*="个人资料"],button[aria-label*="用户菜单"]')
    if not ready.count():
        raise ValueError("未能确认专用窗口的 Grok 登录状态，未上传。请检查账号或使用本地文件。")
    editor = page.locator('textarea[aria-label*="Grok" i]:visible,textarea[placeholder]:visible,'
                          '[contenteditable="true"].tiptap:visible,[contenteditable="true"][role="textbox"]:visible,[contenteditable="true"].ProseMirror:visible')
    if editor.count()!=1:
        raise ValueError("未能唯一定位 Grok 编辑区，请使用本地文件和复制指令")
    box = editor.first
    current = box.input_value() if box.evaluate("e=>e.tagName")== "TEXTAREA" else box.inner_text()
    if current.strip():
        raise ValueError("检测到已有草稿，已保留。请先处理草稿再重试")
    return box


def fill_composer(page, text, images):
    editor = locate_composer(page)
    if images:
        picker = page.locator('input[type=file][multiple]')
        if picker.count()!=1:
            raise ValueError("无法唯一定位附件入口，请下载交接包并手动上传")
    editor.fill(text,timeout=8000)
    def normalize(value):
        return re.sub(r"\s+","",value)
    readback = editor.input_value() if editor.evaluate("e=>e.tagName")=="TEXTAREA" else editor.inner_text()
    if normalize(readback)!=normalize(text):
        raise ValueError("文字未完整写入，请检查网页草稿")
    if images:
        if urlsplit(page.url).netloc!="grok.com":
            raise ValueError("网页已跳转，停止上传")
        before = page.locator('img[src^="blob:"],img[src^="data:image"],[aria-label*="remove" i],'
                              '[aria-label*="移除"],[aria-label*="删除附件"]').count()
        picker.set_input_files([str(f) for f in images],timeout=18000)
        page.wait_for_timeout(1600)
        after = page.locator('img[src^="blob:"],img[src^="data:image"],[aria-label*="remove" i],'
                             '[aria-label*="移除"],[aria-label*="删除附件"]').count()
        if after-before < len(images):
            return "文字已填入，已选择 "+str(len(images))+" 份附件。请在 Grok 核对附件是否上传完成，未点击发送。"
    return "已在 Grok 编辑区核对文字和附件预览。请检查草稿后自行发送。"


class GrokWeb:
    """The studio's own persistent Edge window. Only actions explicitly requested in the UI run."""
    def __init__(self,store):
        from concurrent.futures import ThreadPoolExecutor
        self.store=store
        self.worker=ThreadPoolExecutor(max_workers=1,thread_name_prefix="grok-web")
        self.runtime=None
        self.browser=None
        self.lock=threading.Lock()
        self.hidden=False
        self.active_pages={}

    def cancel_tracking(self, job):
        if job['kind']=='grok_photos':
            key='PHOTO-'+job['payload']['id']
        elif job['payload'].get('provider')=='grok-web':
            key='video-'+job['payload']['items'][0]['videoId']
        else:
            return
        def release():
            page=self.active_pages.pop(key,None)
            if page and not page.is_closed():
                page.close()
        self.worker.submit(release)

    def login(self):
        """Sign-in belongs to the user in an ordinary dedicated Edge window."""
        return self.run_browser(lambda web:web._login())

    def _login(self):
        import subprocess
        from browser.edge_launch import EDGE
        if self.browser and self.hidden and any(not p.is_closed() for p in self.active_pages.values()):
            raise ValueError('已有 Grok 任务正在后台运行，请等取回原回复后再登录。')
        if self.browser and self.hidden:
            self.browser.close()
            self.browser=None
        if self.browser and self.browser.pages:
            return self._perform(None)
        profile=self.store.root/'grok-web-profile'
        profile.mkdir(parents=True,exist_ok=True)
        if not EDGE.exists():
            return self._perform(None)
        subprocess.Popen([str(EDGE),'--user-data-dir='+str(profile),'--no-first-run',
                          '--no-default-browser-check','--new-window',URL],close_fds=True)
        return '已请求打开工作台专用 Edge。请在窗口登录 Grok，成功后关掉该专用窗口，再点自动反解。'

    def session(self, visible=False):
        """Access the studio profile on its one Playwright thread only."""
        from playwright.sync_api import sync_playwright
        if not self.runtime:
            self.runtime=sync_playwright().start()
        if self.browser and self.hidden and visible:
            if any(not page.is_closed() for page in self.active_pages.values()):
                raise ValueError('后台还有 Grok 任务，请等原回复完成后再打开专用窗口。')
            self.browser.close()
            self.browser=None
            self.active_pages.clear()
        if self.browser:
            try:
                if self.browser.pages:
                    self.browser.pages[0].wait_for_timeout(1)
            except Exception:
                self.browser=None
        if not self.browser or not self.browser.pages:
            self.hidden=not visible
            self.browser=self.runtime.chromium.launch_persistent_context(
                self.store.root/"grok-web-profile", channel="msedge",
                headless=self.hidden, no_viewport=visible)
            self.active_pages.clear()
        return self.browser

    def background_page(self):
        context=self.session()
        if self.hidden:
            return context.new_page()
        # A user can keep the login window open. Never activate the working tab.
        from pipeline.reverse_tab import open_background_tab
        return open_background_tab(context)

    def run_browser(self, operation, *args):
        future=self.worker.submit(operation,self,*args)
        try:
            return future.result(timeout=130)
        except TimeoutError:
            future.cancel()
            raise

    def open(self, packet_id=None):
        if not self.lock.acquire(blocking=False):
            raise ValueError("已有网页操作正在进行，请等待完成")
        future=self.worker.submit(self._perform,packet_id)
        future.add_done_callback(lambda _:self.lock.release())
        return future.result(timeout=85)

    def _perform(self,packet_id):
        from playwright.sync_api import Error
        try:
            page=self.session(visible=True).new_page()
            page.goto(URL,wait_until="domcontentloaded",timeout=35000)
            page.bring_to_front()
            if not packet_id:
                try:
                    locate_composer(page)
                except ValueError as exc:
                    return str(exc)
                return "已识别 Grok 编辑区和已登录网页。请核对右侧交接指令。"
            path=local_file(self.store,packet_id,"storyboard.txt")
            images=sorted(path.parent.glob("*.jpg"))
            if (path.parent/"canvas.json").exists():
                images.append(path.parent/"canvas.json")
            return fill_composer(page,path.read_text("utf8"),images)
        except Error as exc:
            if "ERR_CONNECTION_RESET" in str(exc):
                raise ValueError("专用 Edge 与 Grok 的连接已重置，未能填入。可使用本地文件，在已登录的 Grok 对话中上传。") from None
            if "closed" in str(exc).lower():
                self.browser=None
            raise ValueError("Grok 网页未就绪或编辑区已变化，请检查专用窗口。可用「复制指令」和商品图手动导入。") from None
