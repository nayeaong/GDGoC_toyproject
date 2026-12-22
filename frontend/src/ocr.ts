// 사진 → 글자. 서버로 보내지 않고 브라우저 안에서 읽는다 (tesseract.js, 처음 한 번 한글·영어 인식 데이터를 받음)

const MAX_SIDE = 2400 // 휴대폰 사진은 커서 느리므로 줄여서 읽음

async function toCanvas(file: File) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.width * scale)
  canvas.height = Math.round(img.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff' // 투명 png 는 흰 바탕으로
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return canvas
}

/** onProgress: 0~100. 취소하면 AbortError */
export async function readPhoto(file: File, onProgress: (percent: number) => void, signal: AbortSignal) {
  const canvas = await toCanvas(file)
  const { createWorker } = await import('tesseract.js')
  signal.throwIfAborted()
  const worker = await createWorker(['kor', 'eng'], undefined, {
    logger: (m) => {
      if (m.status === 'recognizing text') onProgress(Math.round(m.progress * 100))
    },
  })
  try {
    signal.throwIfAborted()
    // 중간에 취소하면 recognize 가 끝나지 않으므로 취소 신호와 같이 기다림
    const aborted = new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
    )
    const { data } = await Promise.race([worker.recognize(canvas), aborted])
    return data.text.replace(/\n{3,}/g, '\n\n').trim()
  } finally {
    await worker.terminate()
  }
}
