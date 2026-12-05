export default defineEventHandler(async (event) => postOr404(await getPost(getRouterParam(event, 'id') ?? '')))
