let mediabunnyModulePromise = null

async function loadMediabunny() {
  if (!mediabunnyModulePromise) {
    mediabunnyModulePromise = import('mediabunny')
  }
  return mediabunnyModulePromise
}

function defaultLogger(message) {
  console.log(`[Mediabunny] ${message}`)
}

export async function decodeFirstFrameToCanvas({ file, canvas, log = defaultLogger }) {
  if (!file) {
    throw new Error('Video file is required.')
  }
  if (!canvas) {
    throw new Error('Canvas element is required.')
  }
  if (typeof VideoDecoder === 'undefined') {
    throw new Error('WebCodecs VideoDecoder is not available in this environment.')
  }

  const { ALL_FORMATS, BlobSource, Input, VideoSampleSink } = await loadMediabunny()

  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS
  })

  let sample = null
  try {
    log(`VideoDecoder available. Loading ${file.name} (${file.size} bytes).`)
    const videoTrack = await input.getPrimaryVideoTrack()
    if (!videoTrack) {
      throw new Error('No video track was found in the selected file.')
    }

    log(`Video track codec: ${videoTrack.codec}. Initializing decode pipeline.`)
    const sink = new VideoSampleSink(videoTrack)
    const firstTimestamp = await input.getFirstTimestamp()
    sample = await sink.getSample(Math.max(0, firstTimestamp))

    if (!sample) {
      throw new Error('Could not decode the first video frame.')
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('2D canvas context is unavailable.')
    }

    canvas.width = Math.max(1, Math.round(sample.displayWidth))
    canvas.height = Math.max(1, Math.round(sample.displayHeight))
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    sample.drawWithFit(ctx, { fit: 'contain' })

    log(`Decoded first frame at ${sample.timestamp.toFixed(3)}s and rendered to canvas.`)
    return {
      width: canvas.width,
      height: canvas.height,
      codec: videoTrack.codec,
      timestamp: sample.timestamp
    }
  } finally {
    if (sample) {
      sample.close()
      log('VideoFrame resources closed.')
    }
    input.dispose()
    log('Mediabunny input disposed.')
  }
}

export async function exportClip({ file, startTimeMs, endTimeMs, log = defaultLogger }) {
  if (!file) {
    throw new Error('Video file is required for clip export.')
  }
  if (!Number.isFinite(startTimeMs) || !Number.isFinite(endTimeMs)) {
    throw new Error('Valid numeric startTimeMs and endTimeMs are required.')
  }
  if (endTimeMs <= startTimeMs) {
    throw new Error('endTimeMs must be greater than startTimeMs.')
  }

  const { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } =
    await loadMediabunny()

  const input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS
  })

  const output = new Output({
    format: new Mp4OutputFormat(),
    target: new BufferTarget()
  })
  let finalized = false

  try {
    const start = startTimeMs / 1000
    const end = endTimeMs / 1000
    log(`Starting local clip conversion (${start.toFixed(2)}s to ${end.toFixed(2)}s).`)
    const conversion = await Conversion.init({
      input,
      output,
      trim: { start, end },
      video: {
        forceTranscode: true,
        codec: 'avc'
      },
      audio: {
        forceTranscode: true
      }
    })

    conversion.onProgress = (progress) => {
      log(`Clip conversion progress: ${(progress * 100).toFixed(0)}%`)
    }
    await conversion.execute()
    await output.finalize()
    finalized = true

    const buffer = output.target.buffer
    log(`Clip conversion complete. Output bytes: ${buffer.byteLength}.`)
    return { buffer, startTimeMs, endTimeMs }
  } finally {
    if (!finalized) {
      try {
        await output.cancel()
      } catch (error) {
        log(`Clip pipeline cancel skipped: ${error?.message || error}`)
      }
    }
    input.dispose()
    log('Clip pipeline resources disposed.')
  }
}

export async function exportTestClip({ file, start = 0, duration = 5, log = defaultLogger }) {
  return exportClip({
    file,
    startTimeMs: Math.round(start * 1000),
    endTimeMs: Math.round((start + duration) * 1000),
    log
  })
}
