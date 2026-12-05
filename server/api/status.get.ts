// GET /api/status: what the studio can do right now (which AI service is connected) and where it keeps files.
import { providerLabel } from '../../shared/ai'
import type { StudioStatus } from '../../shared/api'

export default defineEventHandler(async (): Promise<StudioStatus> => {
  const cfg = aiConfig()
  const brand = await readBrand()
  const posts = await readPosts()
  const paths = studioPaths()
  const plan = planAi(brand, cfg)
  return {
    ai: {
      credentials: !!plan,
      enabled: brand.ai === 'auto',
      choice: brand.aiProvider,
      provider: plan?.provider ?? null,
      label: plan ? providerLabel(plan.provider) : '',
      model: plan?.model ?? '',
      effort: cfg.aiEffort,
      ready: { claude: providerReady('claude'), gemini: providerReady('gemini'), nvidia: providerReady('nvidia') },
      defaults: defaultModels(cfg),
    },
    paths: { data: paths.data, output: paths.output },
    counts: {
      total: posts.length,
      draft: posts.filter(p => p.status === 'draft' || p.status === 'siap').length,
      exported: posts.filter(p => p.status === 'diekspor').length,
      uploaded: posts.filter(p => p.status === 'diunggah').length,
    },
  }
})
