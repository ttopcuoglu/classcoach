/// A lesson plan uploaded as a picture costs a Claude call to read, where a
/// PDF costs only a parser. So the picture is counted like any other call,
/// before it is read, on every surface that takes a plan.

import { isPicture } from './imageText.ts'
import { checkAndLogUsage } from './usageLimit.ts'

/// Null when the file is not a picture, or when reading it is allowed (and
/// now logged). Otherwise the sentence to answer with.
export async function planPhotoDenied(userId: string, file: { originalname: string; buffer: Buffer }): Promise<string | null> {
  if (!isPicture(file.originalname, file.buffer)) return null
  return checkAndLogUsage(userId, 'plan_photo_read')
}
