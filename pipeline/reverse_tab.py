"""Use an inactive tab in the dedicated Jimeng Edge profile, without changing the foreground window."""
import time


def open_background_tab(context):
    browser = context.browser
    existing = set(context.pages)
    anchor = next(iter(existing), None)
    if not anchor:
        raise RuntimeError('请先打开独立即梦窗口并登录。')
    current = context.new_cdp_session(anchor)
    try:
        context_id = current.send('Target.getTargetInfo')['targetInfo'].get('browserContextId')
    finally:
        current.detach()
    session = browser.new_browser_cdp_session()
    target = None
    try:
        # Chromium only accepts an explicit context ID for non-default profiles.
        if context_id not in session.send('Target.getBrowserContexts')['browserContextIds']:
            context_id = None
        target = session.send('Target.createTarget', {
            'url': 'about:blank', 'background': True,
            **({'browserContextId': context_id} if context_id else {}),
        })['targetId']
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            # A page event may also be a user-created tab. Only use our own target.
            for page in context.pages:
                if page in existing or page.is_closed():
                    continue
                probe = context.new_cdp_session(page)
                try:
                    if probe.send('Target.getTargetInfo')['targetInfo']['targetId'] == target:
                        return page
                finally:
                    probe.detach()
            session.send('Target.getTargets')
            time.sleep(.05)
        raise RuntimeError('无法建立后台标签页，请在工作台复制文字版任务手动反解。')
    except Exception:
        if target:
            try:
                session.send('Target.closeTarget', {'targetId': target})
            except Exception:
                pass
        raise
    finally:
        session.detach()
