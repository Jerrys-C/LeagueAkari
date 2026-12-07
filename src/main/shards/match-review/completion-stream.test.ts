import { describe, expect, it } from 'vitest'

import { CompletionStreamError, readCompletionStream } from './completion-stream'

async function* chunksOf(...pieces: string[]) {
  for (const piece of pieces) {
    yield Buffer.from(piece)
  }
}

function sse(delta: Record<string, unknown>, finishReason: string | null = null) {
  return `data: ${JSON.stringify({ choices: [{ delta, finish_reason: finishReason }] })}\n\n`
}

describe('readCompletionStream', () => {
  it('accumulates content across chunks split in the middle of a line and reports progress', async () => {
    const body = [
      ': keep-alive\n\n',
      sse({ reasoning_content: 'thinking' }),
      sse({ content: '{"summary":' }),
      sse({ content: '"ok"}' }, 'stop'),
      'data: [DONE]\n\n'
    ].join('')
    const progress: number[] = []

    const result = await readCompletionStream(
      chunksOf(body.slice(0, 37), body.slice(37, 90), body.slice(90)),
      (p) => progress.push(p.reasoningChars + p.contentChars)
    )

    expect(result).toEqual({ content: '{"summary":"ok"}', finishReason: 'stop' })
    expect(progress.at(-1)).toBe('thinking'.length + '{"summary":"ok"}'.length)
  })

  it('reads a plain JSON response from providers that ignore stream', async () => {
    const body = JSON.stringify({
      choices: [{ message: { content: '{"a":1}' }, finish_reason: 'length' }]
    })

    await expect(readCompletionStream(chunksOf(body))).resolves.toEqual({
      content: '{"a":1}',
      finishReason: 'length'
    })
  })

  it('throws provider errors sent inside the stream', async () => {
    await expect(
      readCompletionStream(
        chunksOf(sse({ content: 'x' }), 'data: {"error":{"message":"overloaded"}}\n\n')
      )
    ).rejects.toThrow(new CompletionStreamError('overloaded'))
  })
})
