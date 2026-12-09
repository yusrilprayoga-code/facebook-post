// "Kirim ke Studio": a bookmark (bookmarklet) that runs in the user's own browser tab, where they are logged in
// to Facebook. It takes the biggest photo on screen, the post text and the post link, and opens the studio's
// /kirim page with them in the URL hash. The post text is the selection, the feed post's message, or, in the
// photo viewer, the description beside the photo (comments and buttons left out); a cut-off description is opened
// with its own "Lihat selengkapnya" first, so the studio gets all of it (and can translate it). The studio then downloads the photo from the address the browser showed.
// The hash is the parameter string encoded once more: on the first load Nuxt's router decodes the hash and
// writes it back with encodeURI, which turns %26 into "&" and would split a Facebook photo address in pieces.
// Facebook does not give its pages to a server that is not logged in, so this is the way in for Facebook posts.

/**
 * The bookmark's code. Written as a plain string (not a function compiled with the app) so nothing the bundler
 * adds can end up in it. Every statement ends with ";" or "}" so the line breaks can be folded away.
 * __STUDIO__ and __KEY__ are replaced with the studio origin and this browser's studio key.
 */
const SOURCE = String.raw`
void (function () {
  var STUDIO = __STUDIO__, KEY = __KEY__;
  var w = window, d = w.document, L = w.location;
  function notice(text) {
    var host = d.body || d.documentElement, box = d.createElement('div');
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.textContent = text;
    box.style.position = 'fixed'; box.style.top = '16px'; box.style.right = '16px'; box.style.zIndex = '2147483647';
    box.style.maxWidth = 'min(420px, calc(100vw - 32px))'; box.style.padding = '14px 18px';
    box.style.border = '1px solid #625d50'; box.style.borderLeft = '4px solid #ffc800'; box.style.borderRadius = '6px';
    box.style.background = '#171713'; box.style.color = '#f4efdf'; box.style.boxShadow = '0 8px 28px rgba(0,0,0,.4)';
    box.style.font = '500 14px/1.5 system-ui,sans-serif'; box.style.whiteSpace = 'normal';
    host.appendChild(box);
    w.setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 8000);
  }
  if (L.origin === STUDIO) { notice('Klik tombol ini saat membuka postingan Facebook, bukan di Studio.'); return; }
  var host = L.hostname.replace(/^(www|m|web)\./, '');
  var fb = /(^|\.)facebook\.com$/.test(host);
  var POST = /\/(posts|photos?|permalink|videos|reel|share|status|p)\/|\/photo(\.php)?\?|\/permalink\.php|[?&](story_fbid|fbid)=/;
  var single = POST.test(L.pathname + L.search);
  var best = null, area = 0, imgs = d.querySelectorAll('img');
  for (var i = 0; i < imgs.length; i++) {
    var im = imgs[i], src = im.currentSrc || im.src || '';
    if (!/^https?:/i.test(src) || (im.naturalWidth || 0) < 200 || (im.naturalHeight || 0) < 120) continue;
    var r = im.getBoundingClientRect();
    var vw = Math.min(r.right, w.innerWidth) - Math.max(r.left, 0);
    var vh = Math.min(r.bottom, w.innerHeight) - Math.max(r.top, 0);
    if (vw < 60 || vh < 60) continue;
    var cs = w.getComputedStyle(im);
    if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) < 0.1) continue;
    if (vw * vh > area) { area = vw * vh; best = im; }
  }
  if (!best) { notice('Tidak ada foto besar yang terlihat di layar. Buka postingannya atau klik fotonya sampai tampil besar, lalu klik tombol ini lagi.'); return; }
  var box = best.closest('article,[role="article"],[aria-posinset]') || (single ? best.closest('[role="dialog"],[role="main"]') || d.body : null);
  function meta(k) { var e = d.querySelector('meta[property="' + k + '"],meta[name="' + k + '"]'); return e ? (e.getAttribute('content') || '').trim() : ''; }
  function said(e) { return e ? String(e.innerText || e.textContent || '').trim() : ''; }
  function all(r, s) { return r && r.querySelectorAll ? r.querySelectorAll(s) : []; }
  function shown(e) { var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < w.innerHeight; }
  var UI = /^(suka|komentari|bagikan|kirim|ikuti|balas|like|comment|share|send|follow|reply|lihat selengkapnya|see more|semua reaksi|all reactions|tulis komentar|write a comment|paling relevan|most relevant|lihat terjemahan|see translation)\b/i;
  var MORE = /^(…\s*)?(lihat selengkapnya|see more|selengkapnya)$/i;
  function chromeOf(e) { return e.closest('[role="button"],button,a,[role="link"],h1,h2,h3,h4,nav,header,footer,form,[role="navigation"],[role="banner"],[role="toolbar"],[contenteditable="true"],textarea,input'); }
  function commentOf(e) { var a = e.closest('[role="article"]'); return !!a && /^(komentar|comment|balasan|reply)/i.test(a.getAttribute('aria-label') || ''); }
  function captionNear(root, img) {
    var ir = img.getBoundingClientRect(), ns = all(root, 'div[dir="auto"],span[dir="auto"]'), pick = null, top = 0;
    for (var i = 0; i < ns.length; i++) {
      var n = ns[i];
      if (!shown(n) || chromeOf(n) || commentOf(n) || n.closest('li')) continue;
      var up = n.parentElement ? n.parentElement.closest('div[dir="auto"],span[dir="auto"]') : null;
      if (up && root.contains(up)) continue;
      var tx = said(n);
      if (tx.length < 20 || UI.test(tx)) continue;
      var r = n.getBoundingClientRect();
      var beside = r.left >= ir.right - 40 || r.right <= ir.left + 40 || r.top >= ir.bottom - 40 || r.bottom <= ir.top + 40;
      var sc = Math.min(tx.length, 1200) * (beside ? 1.3 : 1) - i * 0.2;
      if (sc > top) { top = sc; pick = n; }
    }
    if (!pick) return '';
    var parts = [said(pick)], s = pick.previousElementSibling;
    while (s && s.matches('div[dir="auto"]') && !chromeOf(s)) { parts.unshift(said(s)); s = s.previousElementSibling; }
    s = pick.nextElementSibling;
    while (s && s.matches('div[dir="auto"]') && !chromeOf(s)) { parts.push(said(s)); s = s.nextElementSibling; }
    return parts.join('\n');
  }
  function expanders(root) {
    var out = [], es = all(root, '[role="button"],div,span');
    for (var i = 0; i < es.length && out.length < 3; i++) {
      var e = es[i], tx = String(e.textContent || '').trim();
      if (tx.length > 30 || !MORE.test(tx) || !shown(e)) continue;
      var b = e.closest('[role="button"]') || e;
      if (out.indexOf(b) < 0 && !commentOf(b)) out.push(b);
    }
    return out;
  }
  var picked = String(w.getSelection ? w.getSelection() : '').trim();
  var scope = single ? d.body : box;
  function readText() {
    var text = picked;
    if (!text && box) text = said(box.querySelector('[data-ad-rendering-role="story_message"],[data-ad-comet-preview="message"],[data-ad-preview="message"]'));
    if (!text && fb && box && box !== d.body) text = captionNear(box, best);
    if (!text && fb && scope) text = captionNear(scope, best);
    if (!text && !fb) {
      var t = meta('og:title') || d.title || '', ds = meta('og:description') || meta('description');
      text = t && ds && ds.indexOf(t) < 0 ? t.replace(/[.!?:]*$/, '.') + ' ' + ds : ds || t;
    }
    return text.replace(/\s*(…|\.\.\.)?\s*(See more|Lihat selengkapnya)\s*$/i, '').trim().slice(0, 4000);
  }
  var author = '';
  if (fb && box && box !== d.body) {
    var hs = box.querySelectorAll('h2,h3,h4');
    for (var j = 0; j < hs.length && !author; j++) {
      var nm = said(hs[j].querySelector('a') || hs[j]).split('\n')[0].replace(/\s*·.*$/, '').trim();
      if (nm.length > 1 && nm.length <= 80) author = nm;
    }
  }
  function postLink(e) { return !!e && POST.test(e.href || '') && String(e.hostname || '').replace(/^(www|m|web)\./, '') === host; }
  var link = single ? L.href : '';
  if (!single) {
    var a = best.closest('a[href]');
    if (!postLink(a)) {
      a = null;
      var as = box ? box.querySelectorAll('a[href]') : [];
      for (var k = 0; k < as.length && !a; k++) if (postLink(as[k])) a = as[k];
    }
    link = a ? a.href : fb ? '' : L.href;
  }
  function clean(u) {
    try {
      var x = new URL(u, L.href), q = new URLSearchParams();
      x.searchParams.forEach(function (v, n) { if (/^(fbid|story_fbid|id|set|v)$/.test(n) || (!fb && !/^(utm_|fbclid|gclid|igsh|mibextid|__)/.test(n))) q.append(n, v); });
      x.search = q.toString(); x.hash = '';
      return x.href;
    } catch (e) { return ''; }
  }
  var u = link && clean(link), alt = (best.getAttribute('alt') || '').trim();
  function address() {
    var p = new URLSearchParams(), text = readText();
    p.set('img', best.currentSrc || best.src);
    if (u) p.set('url', u);
    if (text) p.set('text', text);
    if (alt) p.set('alt', alt.slice(0, 600));
    if (author) p.set('author', author);
    p.set('site', fb ? 'Facebook' : meta('og:site_name') || host);
    p.set('key', KEY);
    return STUDIO + '/kirim?t=' + Date.now() + '#' + encodeURIComponent(p.toString());
  }
  var BLOCKED = 'Browser memblokir tab baru. Izinkan pop-up untuk situs ini, lalu klik tombolnya lagi.';
  var more = fb && !picked ? expanders(scope) : [];
  if (!more.length) { if (!w.open(address(), 'neotivee-studio')) notice(BLOCKED); return; }
  var win = w.open('', 'neotivee-studio');
  if (!win) { notice(BLOCKED); return; }
  try { win.document.title = 'Mengirim ke Studio'; win.document.body.innerHTML = '<p style="font:15px sans-serif;padding:24px">Mengirim ke Studio…</p>'; } catch (e) {}
  for (var m = 0; m < more.length; m++) { try { more[m].click(); } catch (e) {} }
  w.setTimeout(function () { win.location.href = address(); }, 700);
})();
`

/** The bookmark's JavaScript, for a studio at `origin` (e.g. http://localhost:3000). */
export function bookmarkletCode(origin: string, key: string): string {
  return SOURCE.trim()
    .replace(/\s*\n\s*/g, ' ')
    .replace('__STUDIO__', () => JSON.stringify(origin.replace(/\/+$/, '')))
    .replace('__KEY__', () => JSON.stringify(key))
}

/** What goes in the bookmark's URL field. */
export function bookmarkletHref(origin: string, key: string): string {
  return `javascript:${encodeURIComponent(bookmarkletCode(origin, key))}`
}

/** What the bookmark sends: the photo address the browser showed, plus whatever it found around it. */
export interface KirimPayload {
  imageUrl: string
  url?: string // the post link (without tracking parameters)
  text?: string // the post text, or the text the user selected
  alt?: string // the photo's alt text (Facebook writes what the picture says in it)
  author?: string // page / account name, when found
  site?: string
  key?: string // the studio key the bookmark was made with
}

/** Read /kirim#<encoded img=…&url=…&text=…> back. Null when there is no usable photo address. */
export function readKirimHash(hash: string): KirimPayload | null {
  let raw: string
  try {
    raw = decodeURIComponent(hash.replace(/^#/, ''))
  } catch {
    return null
  }
  const p = new URLSearchParams(raw)
  const imageUrl = (p.get('img') ?? '').trim()
  if (!/^https?:\/\/\S+$/i.test(imageUrl) || imageUrl.length > 4000) return null
  const s = (k: string, max: number) => (p.get(k) ?? '').trim().slice(0, max) || undefined
  return {
    imageUrl,
    url: s('url', 2000),
    text: s('text', 4000),
    alt: s('alt', 600),
    author: s('author', 80),
    site: s('site', 80),
    key: s('key', 64),
  }
}

// "May be an image of cat and text that says 'SADAR KAMERA…'" / "Mungkin berupa gambar teks yang menyatakan '…'"
const ALT_TEXT = /(?:text that says|teks yang (?:menyatakan|bertuliskan|berbunyi)|bertuliskan)\s*['"‘“]([\s\S]+)['"’”]\s*\.?\s*$/i

/** The words Facebook read off the picture, from its alt text; '' when it names none. */
export function textFromAlt(alt: string | undefined): string {
  const m = alt?.match(ALT_TEXT)
  return m ? (m[1] ?? '').replace(/\s+/g, ' ').trim() : ''
}

export function isFacebookUrl(raw: string): boolean {
  try {
    const h = new URL(raw.trim()).hostname.toLowerCase()
    return /(^|\.)facebook\.com$/.test(h) || h === 'fb.com' || h === 'fb.me' || h === 'fb.watch'
  } catch {
    return false
  }
}
