// Register the template fonts once at start-up, for server-side renders.
export default defineNitroPlugin(() => {
  try {
    registerFonts(studioPaths().fonts)
  } catch (err) {
    console.warn('[studio] Font template tidak bisa didaftarkan untuk render di server:', err instanceof Error ? err.message : err)
  }
})
