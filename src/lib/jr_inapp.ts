// 2026-12-02 owner: "the app is supposed to be easiest" - Job-Room opens inside the app and a green
// JobTrack fill button on the page fills the form: no bookmark, no copy and paste. App only
// (the website build has a stub with the same exports).
import { InAppBrowser, ToolBarType } from '@capgo/inappbrowser'
import { fillJobRoom, type FillPayload } from './jobroom_fill'

export const inAppFill = true

export async function openJobRoomFill(d: FillPayload, msg: { btn: string; ok: string; fix: string }, onClosed: () => void): Promise<void> {
  const code = `(function(){if(document.getElementById('jt-fill-btn'))return;
var b=document.createElement('button');b.id='jt-fill-btn';b.type='button';b.textContent=${JSON.stringify(msg.btn)};
b.style.cssText='position:fixed;right:12px;bottom:96px;z-index:2147483647;background:#00ff41;color:#03020a;font:700 17px -apple-system,sans-serif;padding:14px 18px;border:0;border-radius:28px;box-shadow:0 2px 10px rgba(0,0,0,.5)';
b.onclick=async function(){var fill=${fillJobRoom.toString()};var m=await fill(${JSON.stringify(d)});
var n=document.getElementById('jt-fill-msg')||document.createElement('div');n.id='jt-fill-msg';
n.style.cssText='position:fixed;left:12px;right:12px;bottom:160px;z-index:2147483647;background:#03020a;color:#fff;font:600 16px -apple-system,sans-serif;padding:14px;border:2px solid #ffb000;border-radius:12px';
n.textContent=m.length?${JSON.stringify(msg.fix)}.replace('{f}',m.join(', ')):${JSON.stringify(msg.ok)};n.onclick=function(){n.remove()};document.body.appendChild(n);};
document.body.appendChild(b);})();`
  const run = () => { void InAppBrowser.executeScript({ code }).catch(() => {}) }
  const h1 = await InAppBrowser.addListener('browserPageLoaded', run)
  const h2 = await InAppBrowser.addListener('urlChangeEvent', () => { setTimeout(run, 800) })
  const h3 = await InAppBrowser.addListener('closeEvent', () => { void h1.remove(); void h2.remove(); void h3.remove(); onClosed() })
  await InAppBrowser.openWebView({ url: 'https://www.job-room.ch/dashboard/job-seeker', title: 'Job-Room', toolbarType: ToolBarType.NAVIGATION })
}
