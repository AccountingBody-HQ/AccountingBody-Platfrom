// The text of a social post, read from the AI's answer. The provider's current models may put a thinking block
// before the text, so the text blocks are joined (as askAi does) and nothing else is read.

export function captionOf(content: ReadonlyArray<{ type: string; text?: string }>): string {
  const text = content.map(block => (block.type === 'text' && typeof block.text === 'string' ? block.text : '')).join('').trim()
  if (text === '') throw new Error('Unexpected response type')
  return text
}
