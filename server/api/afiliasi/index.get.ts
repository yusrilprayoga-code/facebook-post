// GET /api/afiliasi: the shelf, the plan with each video's status, product suggestions from the creator's posts.
import type { AffiliateState } from '../../../shared/affiliate/types'

export default defineEventHandler((): Promise<AffiliateState> => affiliateState())
