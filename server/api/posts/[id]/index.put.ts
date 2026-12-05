// PUT /api/posts/:id: save editor changes (only the fields in validate.ts).
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id') ?? ''
  const patch = parsePatch(await readBody(event))
  return updatePost(id, p => applyPatch(p, patch))
})
