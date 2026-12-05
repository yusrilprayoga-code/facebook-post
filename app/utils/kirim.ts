// The "Kirim ke Studio" bookmark carries a key only this browser's studio knows. /kirim imports straight
// away only when the key matches, so a page some other site opens (localhost:3000/kirim#img=…) asks first.
const STORE = 'neotivee-kirim-key'

export function kirimKey(): string {
  try {
    let k = localStorage.getItem(STORE)
    if (!k || !/^[0-9a-f]{24}$/.test(k)) {
      k = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(STORE, k)
    }
    return k
  } catch {
    return '' // no storage: every send asks first
  }
}
