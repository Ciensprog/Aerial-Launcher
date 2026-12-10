import { z } from 'zod'

import {
  friendSchema,
  friendsSchema,
  inviteTagEntrySchema,
  inviteTagsSchema,
} from '../lib/validations/schemas/friends'

export type Friend = z.infer<typeof friendSchema>
export type FriendRecord = z.infer<typeof friendsSchema>
export type InviteTagEntry = z.infer<typeof inviteTagEntrySchema>
export type InviteTagsRecord = z.infer<typeof inviteTagsSchema>