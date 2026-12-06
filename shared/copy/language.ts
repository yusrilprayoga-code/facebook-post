// Which language a description is written in, roughly: by its script (Japanese, Korean, Chinese, Thai, Arabic,
// Cyrillic…) and, for Latin text, by its small everyday words. Enough to know that a description sent from
// another page is not in the language the page writes in, so the studio can translate it; the AI then names the
// language exactly. Hashtags, mentions, links and numbers don't count.
import type { CopyLang } from '../types'

export interface Language {
  code: string // 'id', 'en', 'ja'…; 'und' when there is too little to tell
  name: string // in Indonesian: Inggris, Jepang…
}

const UNKNOWN: Language = { code: 'und', name: '' }

const SCRIPTS: Array<{ code: string; name: string; re: RegExp }> = [
  { code: 'ja', name: 'Jepang', re: /[぀-ヿㇰ-ㇿ]/u }, // kana: Japanese writes Han too
  { code: 'ko', name: 'Korea', re: /[가-힯ᄀ-ᇿ㄰-㆏]/u },
  { code: 'zh', name: 'Mandarin', re: /\p{Script=Han}/u },
  { code: 'th', name: 'Thai', re: /\p{Script=Thai}/u },
  { code: 'ar', name: 'Arab', re: /\p{Script=Arabic}/u },
  { code: 'ru', name: 'Rusia', re: /\p{Script=Cyrillic}/u },
  { code: 'hi', name: 'Hindi', re: /\p{Script=Devanagari}/u },
  { code: 'he', name: 'Ibrani', re: /\p{Script=Hebrew}/u },
  { code: 'el', name: 'Yunani', re: /\p{Script=Greek}/u },
]

// everyday words that give a language away; Malay reads as Indonesian (the studio writes both the same way)
const WORDS: Array<{ code: string; name: string; words: Set<string> }> = [
  {
    code: 'id',
    name: 'Indonesia',
    words: new Set(('yang dan di ke dari ini itu dengan untuk pada adalah akan tidak nggak gak sudah udah karena saat hanya bisa juga ada '
      + 'oleh para sang si kini langsung biar agar supaya seekor sebuah seorang jadi lagi sedang masih belum banyak orang tahun kita '
      + 'kamu mereka dia saya tapi atau kalau jika bikin banget ternyata setelah warga sampai dalam lebih telah dapat menjadi tersebut '
      + 'namun hingga tak pun aku kami beliau sangat begitu yaitu antara bagi selama sejak tanpa ia').split(' ')),
  },
  {
    code: 'en',
    name: 'Inggris',
    words: new Set(('the a an of and to is are was were with for this that these those his her their its it in on at from by just like '
      + 'who whose when after before into over about has have had be been will can you your we our they he she what why how not but '
      + 'or than out all would could should there here which them been being only also very').split(' ')),
  },
  { code: 'es', name: 'Spanyol', words: new Set('el la los las de que y en un una por para con es del al se su como más pero sus le ya muy esta este fue son'.split(' ')) },
  { code: 'pt', name: 'Portugis', words: new Set('o os as de que e em um uma para com não do da dos das no na é se mais foi são ao pela pelo mas também'.split(' ')) },
  { code: 'fr', name: 'Prancis', words: new Set('le la les des du de et est un une pour avec que qui dans sur pas au aux ce cette il elle sont mais plus été'.split(' ')) },
  { code: 'de', name: 'Jerman', words: new Set('der die das und ist nicht mit von zu den ein eine auf für im dem sich auch es sie wir ich war sind wird'.split(' ')) },
  { code: 'it', name: 'Italia', words: new Set('il lo la gli le di e che un una per con non del della è sono nel nella al alla anche ma più questo questa'.split(' ')) },
  { code: 'nl', name: 'Belanda', words: new Set('de het een en van is dat niet met op voor zijn er maar ook als bij nog wordt'.split(' ')) },
  { code: 'tl', name: 'Tagalog', words: new Set('ang ng sa mga na ay ko mo siya hindi ito niya kami sila para pero lang din rin naman'.split(' ')) },
  { code: 'tr', name: 'Turki', words: new Set('bir ve bu da de için ile çok ne ama gibi daha olan var değil kadar sonra'.split(' ')) },
]

// letters only Vietnamese uses
const VIETNAMESE = /[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹđ]/giu

/** The text without what says nothing about its language: links, @names, #tags, numbers, emoji. */
function bare(text: string): string {
  return text
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/[@#][\p{L}\p{N}_.]+/gu, ' ')
    .replace(/[\p{N}\p{Extended_Pictographic}]/gu, ' ')
}

export function detectLanguage(text: string): Language {
  const t = bare(text)
  const letters = [...t].filter(ch => /\p{L}/u.test(ch))
  if (letters.length < 8) return UNKNOWN
  const latin = letters.filter(ch => /\p{Script=Latin}/u.test(ch)).length
  // another script for a good part of the letters: that script's language
  if (letters.length - latin >= letters.length * 0.3) {
    for (const s of SCRIPTS) {
      const n = letters.filter(ch => s.re.test(ch)).length
      if (n >= 2 && (s.code !== 'zh' || n >= 4)) return { code: s.code, name: s.name }
    }
    return { code: 'xx', name: '' }
  }
  if ((t.match(VIETNAMESE) ?? []).length >= 3) return { code: 'vi', name: 'Vietnam' }
  const words = t.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean)
  const scores = WORDS.map(l => ({ l, n: words.filter(w => l.words.has(w)).length })).sort((a, b) => b.n - a.n)
  const [first, second] = scores
  if (!first || first.n < 2) return UNKNOWN
  // a close call with Indonesian reads as Indonesian (better no translation than a needless one); between two
  // other languages it is foreign either way, and the AI names it exactly
  if (second && second.n > 0 && first.n < second.n * 1.4 && (first.l.code === 'id' || second.l.code === 'id')) return { code: 'id', name: 'Indonesia' }
  return { code: first.l.code, name: first.l.name }
}

/** A description in another language than the page writes in (and long enough to tell). */
export function needsTranslation(text: string, target: CopyLang): Language | null {
  const l = detectLanguage(text)
  return l.code !== 'und' && l.code !== target ? l : null
}
