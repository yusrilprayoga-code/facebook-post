import { describe, expect, it, vi } from 'vitest'
import { downloadImageFrom, readFacebookPhoto, SourceError } from '../server/utils/source'
import { bookmarkletCode, bookmarkletHref, isFacebookUrl, readKirimHash, textFromAlt } from '../shared/bookmarklet'

const STUDIO = 'http://localhost:3000'
const KEY = 'a1b2c3d4e5f6a1b2c3d4e5f6'

// A stand-in for a browser page with just what the bookmark touches: images (size, place on screen,
// natural size), the post box around them, the photo link, the post text, the page name, meta tags.
type Rect = [left: number, top: number, width: number, height: number]
interface FakeImg {
  src: string
  rect: Rect
  natural: [number, number]
  alt?: string
  anchor?: URL | null
  box?: ReturnType<typeof postBox> | null
}

function postBox(o: { text?: string; author?: string; links?: string[] }) {
  const heading = { innerText: `${o.author ?? ''} · Ikuti`, querySelector: (s: string) => (s === 'a' && o.author ? { innerText: o.author } : null) }
  return {
    querySelector: (s: string) => (s.includes('story_message') && o.text !== undefined ? { innerText: o.text } : null),
    querySelectorAll: (s: string) => (s === 'a[href]' ? (o.links ?? []).map(href => new URL(href)) : s === 'h2,h3,h4' && o.author ? [heading] : []),
  }
}

function fakeWindow(o: { href: string; imgs: FakeImg[]; selection?: string; meta?: Record<string, string>; title?: string; main?: object; blocked?: boolean }) {
  const main = o.main ?? null
  const notifications: string[] = []
  const imgs = o.imgs.map(i => ({
    currentSrc: i.src,
    src: i.src,
    naturalWidth: i.natural[0],
    naturalHeight: i.natural[1],
    getBoundingClientRect: () => ({ left: i.rect[0], top: i.rect[1], right: i.rect[0] + i.rect[2], bottom: i.rect[1] + i.rect[3] }),
    getAttribute: (n: string) => (n === 'alt' ? (i.alt ?? null) : null),
    closest: (s: string) => (s === 'a[href]' ? (i.anchor ?? null) : s.includes('aria-posinset') ? (i.box ?? null) : s.includes('role="main"') ? main : null),
  }))
  const document = {
    title: o.title ?? '',
    body: {
      body: true,
      appendChild: (element: { textContent: string }) => {
        notifications.push(element.textContent)
        return element
      },
    },
    createElement: () => ({ style: {} as Record<string, string>, textContent: '', setAttribute: vi.fn() }),
    querySelectorAll: (s: string) => (s === 'img' ? imgs : []),
    querySelector: (s: string) => {
      const key = Object.keys(o.meta ?? {}).find(k => s.startsWith(`meta[property="${k}"]`))
      return key ? { getAttribute: () => o.meta![key] } : null
    },
  }
  return {
    document,
    location: new URL(o.href),
    innerWidth: 1280,
    innerHeight: 800,
    getComputedStyle: () => ({ visibility: 'visible', display: 'block', opacity: '1' }),
    getSelection: () => o.selection ?? '',
    setTimeout: vi.fn(),
    open: vi.fn(() => (o.blocked ? null : {})),
    notifications,
  }
}

/** Run the bookmark on a fake page; returns what it would open in the studio (or null) and its notices. */
function click(win: ReturnType<typeof fakeWindow>) {
  new Function('window', bookmarkletCode(STUDIO, KEY))(win)
  const call = win.open.mock.calls[0] as unknown as [string, string] | undefined
  if (!call) return { sent: null, target: '', notifications: win.notifications }
  const [url, target] = call
  expect(url.startsWith(`${STUDIO}/kirim?t=`)).toBe(true)
  return { sent: readKirimHash(new URL(url).hash), target, notifications: win.notifications }
}

describe('Kirim ke Studio bookmark', () => {
  it('is one line of JavaScript behind a javascript: link', () => {
    const code = bookmarkletCode(`${STUDIO}/`, KEY)
    expect(code).not.toContain('\n')
    expect(code).not.toMatch(/\.alert\s*\(/)
    expect(code).toContain(`STUDIO = "${STUDIO}"`)
    expect(() => new Function(code)).not.toThrow()
    const href = bookmarkletHref(STUDIO, KEY)
    expect(href.startsWith('javascript:')).toBe(true)
    expect(decodeURIComponent(href.slice('javascript:'.length))).toBe(bookmarkletCode(STUDIO, KEY))
  })

  it('on the feed: sends the biggest photo on screen, its post text, page name and clean photo link', () => {
    const postA = postBox({ text: 'Post lain', author: 'Halaman Lain' })
    const postB = postBox({ text: 'Sadar kamera, kucing oren ini langsung pasang pose\n… Lihat selengkapnya', author: 'neotivee', links: ['https://www.facebook.com/neotivee', 'https://www.facebook.com/photo/?fbid=1'] })
    const win = fakeWindow({
      href: 'https://www.facebook.com/',
      imgs: [
        { src: 'https://static.xx.fbcdn.net/logo.png', rect: [10, 10, 40, 40], natural: [40, 40] },
        // half scrolled away: 600×200 on screen
        { src: 'https://scontent.xx.fbcdn.net/a.jpg', rect: [300, -300, 600, 500], natural: [1080, 900], box: postA, anchor: new URL('https://www.facebook.com/photo/?fbid=111') },
        { src: 'https://scontent.xx.fbcdn.net/b.jpg', rect: [300, 230, 560, 520], natural: [1080, 1350], box: postB, alt: 'May be an image of cat', anchor: new URL('https://www.facebook.com/photo/?fbid=222&set=a.9&__cft__[0]=AZx&__tn__=EH-R') },
        // bigger, but below the screen
        { src: 'https://scontent.xx.fbcdn.net/c.jpg', rect: [300, 1400, 900, 900], natural: [1080, 1080], box: postA },
      ],
    })
    const { sent, target, notifications } = click(win)
    expect(notifications).toEqual([])
    expect(target).toBe('neotivee-studio')
    expect(sent).toEqual({
      imageUrl: 'https://scontent.xx.fbcdn.net/b.jpg',
      url: 'https://www.facebook.com/photo/?fbid=222&set=a.9',
      text: 'Sadar kamera, kucing oren ini langsung pasang pose',
      alt: 'May be an image of cat',
      author: 'neotivee',
      site: 'Facebook',
      key: KEY,
    })
  })

  it('without a photo link on the feed it sends no link (the feed address would mark every post a duplicate)', () => {
    const box = postBox({ text: 'Teks', links: ['https://www.facebook.com/neotivee', 'https://www.facebook.com/#', 'https://l.facebook.com/l.php?u=https%3A%2F%2Fx.com%2Fp%2F1'] })
    const win = fakeWindow({ href: 'https://www.facebook.com/?sk=h_chr', imgs: [{ src: 'https://scontent.xx.fbcdn.net/b.jpg', rect: [0, 0, 500, 500], natural: [800, 800], box }] })
    expect(click(win).sent?.url).toBeUndefined()
  })

  it('selected text wins over the post text', () => {
    const box = postBox({ text: 'Caption panjang' })
    const win = fakeWindow({ href: 'https://www.facebook.com/', selection: '  Bagian yang dipilih  ', imgs: [{ src: 'https://scontent.xx.fbcdn.net/b.jpg', rect: [0, 0, 500, 500], natural: [800, 800], box }] })
    expect(click(win).sent?.text).toBe('Bagian yang dipilih')
  })

  it('on a post page: the page address is the link, without tracking parameters', () => {
    const main = postBox({ text: 'Teks postingan', author: 'neotivee' })
    const win = fakeWindow({
      href: 'https://www.facebook.com/neotivee/posts/pfbid0xyz?__cft__[0]=AZ&__tn__=%2CO%2CP-R&rdid=abc',
      main,
      imgs: [{ src: 'https://scontent.xx.fbcdn.net/b.jpg', rect: [100, 80, 700, 600], natural: [1080, 1350] }],
    })
    const { sent } = click(win)
    expect(sent?.url).toBe('https://www.facebook.com/neotivee/posts/pfbid0xyz')
    expect(sent?.text).toBe('Teks postingan')
    expect(sent?.author).toBe('neotivee')
  })

  it('on other sites: page title + summary as text, site name, link without utm_ parameters', () => {
    const win = fakeWindow({
      href: 'https://news.example.com/2026/12/kucing?utm_source=fb&id=7#atas',
      meta: { 'og:title': 'Kucing Oren Pasang Pose!', 'og:description': 'Seekor kucing di Bandung viral.', 'og:site_name': 'Example News' },
      // the article box holds share buttons: links to other sites are never the post link
      imgs: [{ src: 'https://cdn.example.com/kucing.jpg', rect: [0, 100, 800, 450], natural: [1600, 900], box: postBox({ links: ['https://t.me/share/url?url=x', 'https://www.facebook.com/sharer/sharer.php?u=x'] }) }],
    })
    const { sent } = click(win)
    expect(sent?.url).toBe('https://news.example.com/2026/12/kucing?id=7')
    expect(sent?.text).toBe('Kucing Oren Pasang Pose. Seekor kucing di Bandung viral.')
    expect(sent?.site).toBe('Example News')
    expect(sent?.author).toBeUndefined()
  })

  it('says so when there is no big photo on screen, when clicked in the studio, or when pop-ups are blocked', () => {
    const none = fakeWindow({ href: 'https://www.facebook.com/', imgs: [{ src: 'https://scontent.xx.fbcdn.net/s.jpg', rect: [0, 0, 120, 120], natural: [120, 120] }] })
    const r1 = click(none)
    expect(r1.sent).toBeNull()
    expect(r1.notifications[0]).toMatch(/Tidak ada foto besar/)

    const studio = fakeWindow({ href: `${STUDIO}/post/abc`, imgs: [{ src: `${STUDIO}/api/media/x`, rect: [0, 0, 600, 600], natural: [1080, 1350] }] })
    const r2 = click(studio)
    expect(r2.sent).toBeNull()
    expect(r2.notifications[0]).toMatch(/bukan di Studio/)

    const blocked = fakeWindow({ href: 'https://www.facebook.com/', blocked: true, imgs: [{ src: 'https://scontent.xx.fbcdn.net/b.jpg', rect: [0, 0, 500, 500], natural: [800, 800] }] })
    new Function('window', bookmarkletCode(STUDIO, KEY))(blocked)
    expect(blocked.notifications[0]).toMatch(/pop-up/)
  })
})

describe('what /kirim receives', () => {
  it('reads the hash back, also after the router rewrote it, and refuses addresses that are not http(s)', () => {
    const want = {
      imageUrl: 'https://scontent.xx.fbcdn.net/v/b.jpg?stp=dst-jpg_p526x296&_nc_cat=1&oh=00_AbC%2Bx&oe=6A1B',
      url: 'https://www.facebook.com/photo/?fbid=2&set=a.9',
      text: 'Baris satu\nbaris + dua & tiga = 100% #kucing 🐱',
      alt: undefined,
      author: undefined,
      site: undefined,
      key: KEY,
    }
    const p = new URLSearchParams({ img: want.imageUrl, url: want.url, text: want.text, key: KEY })
    const hash = `#${encodeURIComponent(p.toString())}` // what the bookmark opens
    expect(readKirimHash(hash)).toEqual(want)
    // Nuxt's first navigation: the hash is decoded, then written back with encodeURI
    expect(readKirimHash(encodeURI(decodeURIComponent(hash)))).toEqual(want)
    // the old, single-encoded form is what broke: "&" inside the photo address splits it
    expect(readKirimHash(encodeURI(decodeURIComponent(`#${p}`)))?.imageUrl).not.toBe(want.imageUrl)
    expect(readKirimHash(`#${encodeURIComponent('img=javascript%3Aalert(1)')}`)).toBeNull()
    expect(readKirimHash('#%E0%A4%A')).toBeNull()
    expect(readKirimHash('')).toBeNull()
  })

  it('takes the words Facebook read off the picture from its alt text', () => {
    expect(textFromAlt('May be an image of cat and text that says \'SADAR KAMERA, KUCING ORENG INI LANGSUNG PASANG POSE\'')).toBe('SADAR KAMERA, KUCING ORENG INI LANGSUNG PASANG POSE')
    expect(textFromAlt('Mungkin berupa gambar kucing dan teks yang menyatakan "Sadar kamera,\nlangsung pose".')).toBe('Sadar kamera, langsung pose')
    expect(textFromAlt('May be an image of text that says \'DON\'T STOP\'')).toBe('DON\'T STOP')
    expect(textFromAlt('May be an image of 2 people')).toBe('')
    expect(textFromAlt(undefined)).toBe('')
  })

  it('knows Facebook links', () => {
    expect(isFacebookUrl('https://m.facebook.com/story.php?story_fbid=1')).toBe(true)
    expect(isFacebookUrl(' https://www.facebook.com/share/p/1AbC/ ')).toBe(true)
    expect(isFacebookUrl('https://fb.watch/abc/')).toBe(true)
    expect(isFacebookUrl('https://notfacebook.com/')).toBe(false)
    expect(isFacebookUrl('bukan link')).toBe(false)
  })
})

describe('server side', () => {
  it('finds the photo in a public Facebook photo page\'s data', () => {
    const html = '<script>{"actor":{"profile_picture":{"image":{"uri":"https:\\/\\/scontent.xx.fbcdn.net\\/p.jpg","width":960,"height":960}}},'
      + '"currMedia":{"__typename":"Photo","owner":{"image":{"uri":"https:\\/\\/scontent.xx.fbcdn.net\\/small.jpg","width":40,"height":40}},'
      + '"image":{"uri":"https:\\/\\/scontent.fcgk3-3.fna.fbcdn.net\\/v\\/t1.6435-9\\/a_n.jpg?stp=dst-jpg&_nc_cat=1","width":926,"height":667}}}</script>'
    expect(readFacebookPhoto(html)).toEqual(['https://scontent.fcgk3-3.fna.fbcdn.net/v/t1.6435-9/a_n.jpg?stp=dst-jpg&_nc_cat=1'])
    expect(readFacebookPhoto('<html>login</html>')).toEqual([])
    expect(readFacebookPhoto('"currMedia":{"image":{"uri":"https:\\/\\/evil.example\\/x.jpg","width":900,"height":900}}')).toEqual([])
  })

  it('downloads only from public http(s) addresses', async () => {
    for (const bad of ['http://127.0.0.1/x.png', 'http://localhost:3000/api/media/x', 'file:///C:/x.png', 'http://192.168.1.5/x.jpg', 'bukan alamat']) {
      await expect(downloadImageFrom(bad)).rejects.toBeInstanceOf(SourceError)
    }
  })
})
