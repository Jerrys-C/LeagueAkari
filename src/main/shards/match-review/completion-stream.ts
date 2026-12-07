export interface CompletionStreamProgress {
  /** 推理模型输出的思考内容长度（DeepSeek、通义千问等通过 reasoning_content 返回） */
  reasoningChars: number
  contentChars: number
}

export interface CompletionStreamResult {
  content: string
  finishReason: string | null
}

export class CompletionStreamError extends Error {}

interface CompletionChunk {
  error?: { message?: string } | string
  choices?: {
    delta?: {
      content?: string | null
      reasoning_content?: string | null
      reasoning?: string | null
    }
    message?: { content?: string | null }
    finish_reason?: string | null
  }[]
}

function errorMessageOf(chunk: CompletionChunk) {
  if (!chunk.error) {
    return null
  }

  return typeof chunk.error === 'string' ? chunk.error : (chunk.error.message ?? 'Unknown error')
}

/**
 * 读取 Chat Completions 的响应。流式响应按 SSE 逐段累积；
 * 不支持流式的兼容实现会直接返回完整 JSON，同样能正确解析
 */
export async function readCompletionStream(
  chunks: AsyncIterable<Buffer | string>,
  onProgress?: (progress: CompletionStreamProgress) => void
): Promise<CompletionStreamResult> {
  const progress: CompletionStreamProgress = { reasoningChars: 0, contentChars: 0 }
  let content = ''
  let finishReason: string | null = null
  let buffer = ''
  let raw = ''
  let isEventStream = false
  let done = false

  const handleData = (data: string) => {
    if (data === '[DONE]') {
      done = true
      return
    }

    let chunk: CompletionChunk

    try {
      chunk = JSON.parse(data)
    } catch {
      return
    }

    const errorMessage = errorMessageOf(chunk)

    if (errorMessage) {
      throw new CompletionStreamError(errorMessage)
    }

    const choice = chunk.choices?.[0]
    const delta = choice?.delta
    const text = delta?.content ?? ''
    const reasoning = delta?.reasoning_content ?? delta?.reasoning ?? ''

    content += text
    progress.contentChars += text.length
    progress.reasoningChars += reasoning.length
    finishReason = choice?.finish_reason ?? finishReason

    if (text || reasoning) {
      onProgress?.(progress)
    }
  }

  for await (const piece of chunks) {
    const text = typeof piece === 'string' ? piece : piece.toString('utf8')

    raw += isEventStream ? '' : text
    buffer += text

    let newline = buffer.indexOf('\n')

    while (newline !== -1 && !done) {
      const line = buffer.slice(0, newline).trim()
      buffer = buffer.slice(newline + 1)
      newline = buffer.indexOf('\n')

      if (line.startsWith('data:')) {
        isEventStream = true
        raw = ''
        handleData(line.slice(5).trim())
      }
    }

    if (done) {
      break
    }
  }

  const rest = buffer.trim()

  if (isEventStream) {
    if (rest.startsWith('data:') && !done) {
      handleData(rest.slice(5).trim())
    }

    return { content, finishReason }
  }

  // 非流式响应：整个响应体就是一个 JSON
  let response: CompletionChunk

  try {
    response = JSON.parse(raw)
  } catch {
    throw new CompletionStreamError('The response is neither an event stream nor JSON')
  }

  const errorMessage = errorMessageOf(response)

  if (errorMessage) {
    throw new CompletionStreamError(errorMessage)
  }

  const choice = response.choices?.[0]
  const message = choice?.message?.content ?? ''

  onProgress?.({ reasoningChars: 0, contentChars: message.length })

  return { content: message, finishReason: choice?.finish_reason ?? null }
}

/**
 * 读出错误响应的响应体。流式请求出错时响应体也是流，需要读完才能拿到错误信息
 */
export async function readErrorBody(chunks: AsyncIterable<Buffer | string>) {
  let text = ''

  for await (const piece of chunks) {
    text += typeof piece === 'string' ? piece : piece.toString('utf8')

    if (text.length > 64 * 1024) {
      break
    }
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    return { error: text.trim().slice(0, 500) }
  }
}
