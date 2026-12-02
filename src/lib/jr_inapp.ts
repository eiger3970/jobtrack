// 2026-12-02 owner: "the app is supposed to be easiest" - Job-Room opens inside the app and a green
// JobTrack fill button on the page fills the form: no bookmark, no copy and paste. App only
// (the website build has a stub with the same exports).
import { InAppBrowser, ToolBarType } from '@capgo/inappbrowser'
import { AppLauncher } from '@capacitor/app-launcher'
import { fillJobRoom, type FillPayload } from './jobroom_fill'

export const inAppFill = true

export async function openJobRoomFill(d: FillPayload, msg: { btn: string; ok: string; fix: string; noForm: string; noFormH: string; loading: string; slow: string; agovTick: string; agovBack: string }, onClosed: () => void): Promise<void> {
  let lastUrl = 'https://www.job-room.ch/'
  const code = `(function(){if(document.getElementById('jt-fill-btn'))return;
var b=document.createElement('button');b.id='jt-fill-btn';b.type='button';b.textContent=${JSON.stringify(msg.btn)};
b.style.cssText='position:fixed;left:50%;transform:translateX(-50%);white-space:nowrap;bottom:96px;z-index:2147483647;background:#00ff41;color:#03020a;font:700 17px -apple-system,sans-serif;padding:14px 18px;border:0;border-radius:28px;box-shadow:0 2px 10px rgba(0,0,0,.5)';
b.onclick=async function(){if(!document.querySelector('[id*="company.name"]')){var q=document.getElementById('jt-fill-msg')||document.createElement('div');q.id='jt-fill-msg';q.style.cssText='position:fixed;left:12px;right:12px;bottom:160px;z-index:2147483647;background:#03020a;color:#ffb000;font:600 16px -apple-system,sans-serif;padding:14px;border:2px solid #ffb000;border-radius:12px';q.innerHTML='<div style="color:#fff;font-weight:500"></div><div style="display:flex;align-items:center;gap:10px;font-weight:700;margin-top:8px"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffb000" stroke-width="2.2" stroke-linejoin="round"><path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18v.5" stroke-linecap="round"/></svg><span></span></div>';q.firstChild.textContent=${JSON.stringify(msg.noForm)};q.querySelector('span').textContent=${JSON.stringify(msg.noFormH)};q.onclick=function(){q.remove()};document.body.appendChild(q);return}var old=document.getElementById('jt-fill-msg');if(old)old.remove();var fill=${fillJobRoom.toString()};var m=await fill(${JSON.stringify(d)});try{document.activeElement&&document.activeElement.blur()}catch(e){}setTimeout(function(){var miss=document.querySelector('[data-jt-miss]');if(miss){miss.scrollIntoView({block:'center',behavior:'smooth'});return}var sv=Array.prototype.slice.call(document.querySelectorAll('button')).filter(function(x){return /^\\s*(Speichern|Save|Enregistrer|Salva|Registra)\\s*$/i.test(x.textContent||'')&&x.offsetParent!==null}).pop();if(sv)sv.scrollIntoView({block:'center',behavior:'smooth'});else window.scrollTo({top:document.body.scrollHeight,behavior:'smooth'})},450);
var n=document.getElementById('jt-fill-msg')||document.createElement('div');n.id='jt-fill-msg';
n.style.cssText='position:fixed;left:12px;right:12px;bottom:160px;z-index:2147483647;background:#03020a;color:#fff;font:600 16px -apple-system,sans-serif;padding:14px;border:2px solid #ffb000;border-radius:12px';
n.textContent=m.length?${JSON.stringify(msg.fix)}.replace('{f}',m.join(', ')):${JSON.stringify(msg.ok)};n.onclick=function(){n.remove()};document.body.appendChild(n);};
document.body.appendChild(b);})();`
  // 2026-12-02 owner: after the fill the keyboard stayed open over 40% and the red Save was off screen -> blur + scroll to Save
  // 2026-12-02 owner: AGOV login - "Go to AGOV access app" did nothing inside the app (the built-in browser keeps the link
  // to itself). 2026-12-02 owner: courtesy pre-warning on every AGOV page (fixed at the top, tap to hide) - come back at the
  // green tick, no OK, and how to swipe back. Links to the AGOV app, or any non-web link, are handed to iOS, which opens the AGOV access app with the request.
  const hand = `(function(){if(window.__jtHand)return;window.__jtHand=1;var note=function(){if(document.getElementById('jt-agov'))return;var onAgov=/agov|eiam\.admin/i.test(location.hostname);var x=[].find.call(document.querySelectorAll('a[href],button'),function(e){return /AGOV access/i.test(e.textContent||'')});if(!onAgov&&!x)return;
var p=document.createElement('div');p.id='jt-agov';p.style.cssText='position:fixed;left:8px;right:8px;top:8px;z-index:2147483646;display:flex;gap:12px;align-items:center;padding:10px 12px;background:#03020a;color:#fff;font:500 15px/1.35 -apple-system,sans-serif;border:2px solid #00ff41;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.5)';
p.innerHTML='<svg width="44" height="70" viewBox="0 0 56 90" fill="none" stroke="#00ff41" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><rect x="4" y="2" width="40" height="62" rx="7"/><path d="M24 52V44c0-4 2-6 6-6h8"/><path d="M35 34l4 4-4 4"/><path d="M21 80V61a3 3 0 0 1 6 0v10"/><path d="M27 70a3 3 0 0 1 6 0v3"/><path d="M33 72a3 3 0 0 1 6 0v5c0 6-4 11-10 11h-3c-4 0-6-2-8-5l-5-7a2.5 2.5 0 0 1 4-3l4 3"/></svg><div><div style="font-weight:700;color:#00ff41"></div><div style="margin-top:4px"></div></div>';
var d=p.lastChild.children;d[0].textContent=${JSON.stringify(msg.agovTick)};d[1].textContent=${JSON.stringify(msg.agovBack)};p.onclick=function(){p.remove()};(document.body||document.documentElement).appendChild(p)};note();setInterval(note,700);document.addEventListener('click',function(e){
var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var h=a.href||'';
var ext=!/^https?:/i.test(h)||(/agov/i.test(a.hostname)&&a.hostname!==location.hostname)||/AGOV access/i.test(a.textContent||'');
if(!ext)return;e.preventDefault();e.stopPropagation();window.mobileApp&&window.mobileApp.postMessage({detail:{open:h}});},true);})();`
  // 2026-12-02 owner: AGOV login showed a blank white page for ~20 s - users leave. A dark cover with a padlock in a spinning
  // ring (owner: the countdown was too quick to read) goes up when a page outside Job-Room starts, and comes off once the page shows text or has loaded; at 0 it says what to do.
  const cover = `(function(){if(document.getElementById('jt-load'))return;var c=document.createElement('div');c.id='jt-load';
c.style.cssText='position:fixed;inset:0;z-index:2147483647;background:#03020a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;padding:20px;font:600 17px -apple-system,sans-serif;text-align:center';
c.innerHTML='<style>@keyframes jtspin{to{transform:rotate(360deg)}}</style><div style="position:relative;width:120px;height:120px"><svg width="120" height="120" viewBox="0 0 120 120" style="position:absolute;inset:0;animation:jtspin 1s linear infinite"><circle cx="60" cy="60" r="54" fill="none" stroke="#1a1830" stroke-width="8"/><path d="M60 6a54 54 0 0 1 54 54" fill="none" stroke="#00ff41" stroke-width="8" stroke-linecap="round"/></svg><svg width="120" height="120" viewBox="0 0 120 120" fill="none" stroke="#00ff41" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" style="position:absolute;inset:0"><rect x="40" y="56" width="40" height="30" rx="5"/><path d="M48 56V46a12 12 0 0 1 24 0v10"/><path d="M60 68v8"/></svg></div><div id="jt-load-t" style="color:#ffb000;max-width:320px"></div>';
(document.body||document.documentElement).appendChild(c);var k=0;var iv=setInterval(function(){if(!document.getElementById('jt-load')){clearInterval(iv);return}k++;var b=document.body;if(b&&k>2&&(b.innerText||'').replace(c.innerText,'').trim().length>30){c.remove();clearInterval(iv);return}
if(k===60){document.getElementById('jt-load-t').textContent=${JSON.stringify(msg.slow)};clearInterval(iv)}},500);})();`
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
