// 2026-12-02 owner: "the app is supposed to be easiest" - Job-Room opens inside the app and a green
// JobTrack fill button on the page fills the form: no bookmark, no copy and paste. App only
// (the website build has a stub with the same exports).
import { InAppBrowser, ToolBarType } from '@capgo/inappbrowser'
import { AppLauncher } from '@capacitor/app-launcher'
import { fillJobRoom, type FillPayload } from './jobroom_fill'

export const inAppFill = true

export async function openJobRoomFill(d: FillPayload, msg: { btn: string; ok: string; fix: string; noForm: string; loading: string; slow: string; agovBack: string }, onClosed: () => void): Promise<void> {
  let lastUrl = 'https://www.job-room.ch/'
  const code = `(function(){if(document.getElementById('jt-fill-btn'))return;
var b=document.createElement('button');b.id='jt-fill-btn';b.type='button';b.textContent=${JSON.stringify(msg.btn)};
b.style.cssText='position:fixed;right:12px;bottom:96px;z-index:2147483647;background:#00ff41;color:#03020a;font:700 17px -apple-system,sans-serif;padding:14px 18px;border:0;border-radius:28px;box-shadow:0 2px 10px rgba(0,0,0,.5)';
b.onclick=async function(){if(!document.querySelector('[id*="company.name"]')){var q=document.getElementById('jt-fill-msg')||document.createElement('div');q.id='jt-fill-msg';q.style.cssText='position:fixed;left:12px;right:12px;bottom:160px;z-index:2147483647;background:#03020a;color:#ffb000;font:600 16px -apple-system,sans-serif;padding:14px;border:2px solid #ffb000;border-radius:12px';q.textContent=${JSON.stringify(msg.noForm)};q.onclick=function(){q.remove()};document.body.appendChild(q);return}var old=document.getElementById('jt-fill-msg');if(old)old.remove();var fill=${fillJobRoom.toString()};var m=await fill(${JSON.stringify(d)});
var n=document.getElementById('jt-fill-msg')||document.createElement('div');n.id='jt-fill-msg';
n.style.cssText='position:fixed;left:12px;right:12px;bottom:160px;z-index:2147483647;background:#03020a;color:#fff;font:600 16px -apple-system,sans-serif;padding:14px;border:2px solid #ffb000;border-radius:12px';
n.textContent=m.length?${JSON.stringify(msg.fix)}.replace('{f}',m.join(', ')):${JSON.stringify(msg.ok)};n.onclick=function(){n.remove()};document.body.appendChild(n);};
document.body.appendChild(b);})();`
  // 2026-12-02 owner: AGOV login - "Go to AGOV access app" did nothing inside the app (the built-in browser keeps the link
  // to itself). Links to the AGOV app, or any non-web link, are handed to iOS, which opens the AGOV access app with the request.
  const hand = `(function(){if(window.__jtHand)return;window.__jtHand=1;var note=function(){[].forEach.call(document.querySelectorAll('a[href],button'),function(x){if(x.__jtN||!/AGOV access/i.test(x.textContent||''))return;x.__jtN=1;var p=document.createElement('p');p.textContent=${JSON.stringify(msg.agovBack)};p.style.cssText='margin:10px 0;padding:10px 12px;background:#03020a;color:#00ff41;font:600 15px -apple-system,sans-serif;border-radius:10px';x.insertAdjacentElement('afterend',p)})};note();setInterval(note,700);document.addEventListener('click',function(e){
var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.href||'';
var ext=!/^https?:/i.test(h)||(/agov/i.test(a.hostname)&&a.hostname!==location.hostname)||/AGOV access/i.test(a.textContent||'');
if(!ext)return;e.preventDefault();e.stopPropagation();window.mobileApp&&window.mobileApp.postMessage({detail:{open:h}});},true);})();`
  // 2026-12-02 owner: AGOV login showed a blank white page for ~20 s - users leave. A dark cover with a moving dot and a
  // countdown goes up when a page outside Job-Room starts, and comes off once the page shows text or has loaded; at 0 it says what to do.
  const cover = `(function(){if(document.getElementById('jt-load'))return;var c=document.createElement('div');c.id='jt-load';
c.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#03020a;color:#fff;display:flex;flex-direction:column;align-items:flex-start;justify-content:flex-start;padding:70px 20px;font:600 17px -apple-system,sans-serif';
var top=document.createElement('div');top.style.cssText='font:700 40px -apple-system,sans-serif;color:#00ff41';var n=30;top.textContent=n;
var dot=document.createElement('div');dot.style.cssText='width:16px;height:16px;border-radius:50%;background:#00ff41;margin:14px 0;transition:transform .5s';
var t=document.createElement('div');t.textContent=${JSON.stringify(msg.loading)};c.append(top,dot,t);(document.body||document.documentElement).appendChild(c);
var k=0;var iv=setInterval(function(){if(!document.getElementById('jt-load')){clearInterval(iv);return}k++;var b=document.body;if(b&&k>1&&(b.innerText||'').replace(c.innerText,'').trim().length>30){c.remove();clearInterval(iv);return}dot.style.transform='translateX('+((k%2)*120)+'px)';
if(k%2===0&&n>0){n--;top.textContent=n}if(n===0){top.textContent='0';t.textContent=${JSON.stringify(msg.slow)};t.style.color='#ffb000';clearInterval(iv)}},500);})();`
  const uncover = `(function(){var c=document.getElementById('jt-load');if(c)c.remove()})();`
  const run = () => { void InAppBrowser.executeScript({ code: hand }).catch(() => {}); if (/job-room\.ch/.test(lastUrl)) void InAppBrowser.executeScript({ code }).catch(() => {}) }
  const h1 = await InAppBrowser.addListener('browserPageLoaded', () => { void InAppBrowser.executeScript({ code: uncover }).catch(() => {}); run() })
  const h2 = await InAppBrowser.addListener('urlChangeEvent', e => { lastUrl = e.url || ''; if (!/job-room\.ch/.test(lastUrl)) void InAppBrowser.executeScript({ code: cover }).catch(() => {}); setTimeout(run, 800) })
  const h4 = await InAppBrowser.addListener('messageFromWebview', (e: any) => { const u = e?.detail?.open; if (typeof u === 'string' && u) void AppLauncher.openUrl({ url: u }).catch(() => {}) })
  const h3 = await InAppBrowser.addListener('closeEvent', () => { void h1.remove(); void h2.remove(); void h3.remove(); void h4.remove(); onClosed() })
  await InAppBrowser.openWebView({ url: 'https://www.job-room.ch/dashboard/job-seeker', title: 'Job-Room', toolbarType: ToolBarType.NAVIGATION, preventDeeplink: false,
    // iOS opens these as Universal Links in the AGOV access app (host match, www ignored); if iOS can't, the page loads here as before
    authorizedAppLinks: ['https://agov.ch', 'https://me.agov.ch', 'https://login.agov.ch', 'https://access.agov.ch', 'https://app.agov.ch', 'https://agov.admin.ch', 'https://eiam.admin.ch'] })
}
