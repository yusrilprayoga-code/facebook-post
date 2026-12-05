// Fonts the templates can use. The files live in public/fonts (OFL licensed) and are loaded
// by the browser (app/assets/css/fonts.css) and by the server/tests (@napi-rs/canvas GlobalFonts).
// To add a family: drop the TTF files in public/fonts, add an entry here and an @font-face block in fonts.css.

export interface FontFamilyDef {
  family: string
  label: string
  weights: Record<number, string> // weight -> file in public/fonts
  note?: string
}

export const FONT_FAMILIES: FontFamilyDef[] = [
  {
    family: 'Montserrat',
    label: 'Montserrat',
    note: 'font utama neotivee',
    weights: {
      400: 'Montserrat-Regular.ttf',
      500: 'Montserrat-Medium.ttf',
      600: 'Montserrat-SemiBold.ttf',
      700: 'Montserrat-Bold.ttf',
      800: 'Montserrat-ExtraBold.ttf',
      900: 'Montserrat-Black.ttf',
    },
  },
  {
    family: 'Poppins',
    label: 'Poppins',
    weights: {
      400: 'Poppins-Regular.ttf',
      500: 'Poppins-Medium.ttf',
      600: 'Poppins-SemiBold.ttf',
      700: 'Poppins-Bold.ttf',
      800: 'Poppins-ExtraBold.ttf',
      900: 'Poppins-Black.ttf',
    },
  },
  { family: 'Anton', label: 'Anton', note: 'padat, tinggi', weights: { 400: 'Anton-Regular.ttf' } },
  { family: 'Bebas Neue', label: 'Bebas Neue', note: 'kapital semua', weights: { 400: 'BebasNeue-Regular.ttf' } },
]

export const DEFAULT_FONT = 'Montserrat'

export const WEIGHT_NAMES: Record<number, string> = {
  400: 'Regular',
  500: 'Medium',
  600: 'SemiBold',
  700: 'Bold',
  800: 'ExtraBold',
  900: 'Black',
}

export function fontDef(family: string): FontFamilyDef {
  return FONT_FAMILIES.find(f => f.family === family) ?? (FONT_FAMILIES[0] as FontFamilyDef)
}

export function fontWeights(family: string): number[] {
  return Object.keys(fontDef(family).weights).map(Number).sort((a, b) => a - b)
}

/** The closest weight the family actually has (Anton only has 400, for example). */
export function nearestWeight(family: string, weight: number): number {
  const ws = fontWeights(family)
  let best = ws[0] ?? 400
  for (const w of ws) if (Math.abs(w - weight) < Math.abs(best - weight)) best = w
  return best
}

type FontNamer = (family: string, weight: number) => { family: string; weight: number }
let namer: FontNamer = (family, weight) => ({ family, weight })

/**
 * The server registers every weight as its own family ("Montserrat W800"): Skia otherwise matches an
 * installed system Montserrat by name and ignores the weight. The browser keeps the plain names.
 */
export function setFontNamer(fn: FontNamer): void {
  namer = fn
}

/** A CSS/canvas font shorthand. */
export function fontString(family: string, weight: number, size: number): string {
  const fam = fontDef(family).family
  const n = namer(fam, nearestWeight(fam, weight))
  return `${n.weight} ${Math.round(size * 100) / 100}px "${n.family}"`
}

/** Display faces with no lower case look best in capitals. */
export function prefersUppercase(family: string): boolean {
  return family === 'Bebas Neue'
}
