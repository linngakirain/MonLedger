const MAX_EDGE = 1600
const JPEG_QUALITY = 0.7

export class ReceiptInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReceiptInputError'
  }
}

function extensionOf(file: File) {
  const name = file.name.toLowerCase()
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot + 1) : ''
}

function isHeic(file: File) {
  const type = file.type.toLowerCase()
  if (type === 'image/heic' || type === 'image/heif') {
    return true
  }
  const ext = extensionOf(file)
  return ext === 'heic' || ext === 'heif'
}

function isPdf(file: File) {
  return file.type === 'application/pdf' || extensionOf(file) === 'pdf'
}

function isRasterImage(file: File) {
  const type = file.type.toLowerCase()
  if (
    type === 'image/jpeg' ||
    type === 'image/jpg' ||
    type === 'image/png' ||
    type === 'image/webp'
  ) {
    return true
  }
  const ext = extensionOf(file)
  return ext === 'jpg' || ext === 'jpeg' || ext === 'png' || ext === 'webp'
}

function canvasToJpegBase64(canvas: HTMLCanvasElement) {
  const data = canvas.toDataURL('image/jpeg', JPEG_QUALITY)
  return data.slice(data.indexOf(',') + 1)
}

function drawScaled(
  source: CanvasImageSource,
  width: number,
  height: number,
) {
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')
  if (context == null) {
    throw new ReceiptInputError('This image could not be prepared.')
  }
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvasToJpegBase64(canvas)
}

function bitmapToJpeg(fileOrBlob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob)
    const image = new Image()
    image.onload = () => {
      try {
        resolve(drawScaled(image, image.width, image.height))
      } catch (error) {
        reject(error)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new ReceiptInputError('This image could not be opened.'))
    }
    image.src = url
  })
}

async function heicToJpeg(file: File) {
  const heic2any = (await import('heic2any')).default
  let converted: Blob | Blob[]
  try {
    converted = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: JPEG_QUALITY,
    })
  } catch {
    throw new ReceiptInputError(
      'This HEIC photo could not be opened. Try exporting as JPEG.',
    )
  }
  const blob = Array.isArray(converted) ? converted[0] : converted
  if (blob == null) {
    throw new ReceiptInputError(
      'This HEIC photo could not be opened. Try exporting as JPEG.',
    )
  }
  return bitmapToJpeg(blob)
}

async function pdfToJpeg(file: File) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'

  let pdf
  try {
    const data = new Uint8Array(await file.arrayBuffer())
    pdf = await pdfjs.getDocument({ data }).promise
  } catch {
    throw new ReceiptInputError('This PDF could not be opened.')
  }

  try {
    if (pdf.numPages < 1) {
      throw new ReceiptInputError('This PDF has no pages to scan.')
    }
    const page = await pdf.getPage(1)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(2, MAX_EDGE / Math.max(base.width, base.height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const context = canvas.getContext('2d')
    if (context == null) {
      throw new ReceiptInputError('This PDF could not be prepared.')
    }
    await page.render({
      canvasContext: context,
      canvas,
      viewport,
    }).promise
    return canvasToJpegBase64(canvas)
  } catch (error) {
    if (error instanceof ReceiptInputError) {
      throw error
    }
    throw new ReceiptInputError('This PDF could not be prepared.')
  } finally {
    await pdf.cleanup()
  }
}

/** Convert a receipt photo or PDF (first page) to JPEG base64 for the API. */
export async function receiptToJpeg(file: File) {
  if (isPdf(file)) {
    return pdfToJpeg(file)
  }
  if (isHeic(file)) {
    return heicToJpeg(file)
  }
  if (isRasterImage(file)) {
    return bitmapToJpeg(file)
  }
  throw new ReceiptInputError(
    'Use a JPEG, PNG, WebP, HEIC photo, or a PDF.',
  )
}
