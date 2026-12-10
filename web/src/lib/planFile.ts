// A lesson plan can be uploaded as a file or as a picture of it: a phone
// photo or a screenshot. Every plan picker uses the same list and the same
// preparation, so a picture works the same everywhere.

/// What the plan pickers accept. image/* lets a phone offer its camera and
/// photo library; .heic/.heif are named because some browsers leave them out
/// of image/*.
export const PLAN_FILE_ACCEPT = '.pdf,.doc,.docx,.txt,.rtf,.odt,.pptx,image/*,.heic,.heif'

/// The longest side a plan picture is sent at. Plenty for the model to read
/// a dense page, and it keeps a 48-megapixel phone photo well under the
/// server's 5MB limit for a picture.
const MAX_SIDE = 2400
const JPEG_QUALITY = 0.85

const IMAGE_EXTENSION = /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i

export function isPictureFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_EXTENSION.test(file.name)
}

function isHeic(file: File): boolean {
  return /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Fall through to an <img>, which decodes more formats in some browsers
      // (Safari reads HEIC through it).
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/// A picture made ready to send: decoded, turned the right way up, shrunk to
/// MAX_SIDE and re-encoded as JPEG. That also converts HEIC where the browser
/// can read it (Safari can), and drops the photo's location data. Anything
/// that isn't a picture is returned as it is.
export async function preparePlanFile(file: File): Promise<File> {
  if (!isPictureFile(file)) return file
  let image: ImageBitmap | HTMLImageElement
  try {
    image = await decode(file)
  } catch {
    if (isHeic(file)) {
      throw new Error("This browser can't open that HEIC photo. Take a screenshot of it, or save it as a JPEG, and upload that.")
    }
    // Let the server try, and answer in its own words.
    return file
  }
  const width = image.width
  const height = image.height
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  // A transparent screenshot would turn black as a JPEG.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  if ('close' in image) image.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob) return file
  const base = file.name.replace(/\.[^.]+$/, '') || 'lesson-plan'
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg' })
}
