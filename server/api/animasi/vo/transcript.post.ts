// POST /api/animasi/vo/transcript?post=<id>: Gemini listens to the waiting voice-over and writes what it says, in
// phrases with their times, for the creator to correct. Only on request: the sound goes to Google.
export default defineEventHandler(async (event) => {
  return transcribeDraftVo(String(getQuery(event).post ?? ''))
})
