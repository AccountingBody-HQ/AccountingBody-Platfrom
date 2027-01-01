// The page preview of a checked note (E3, D383/D384): the same markup the
// published page gets from lib/content-engine/render.ts, built as React
// elements from the blocks (never as an HTML string), so it has the page's
// own look (app/globals.css). note-preview.test.ts proves the two are equal.
import { Fragment, type ReactNode } from 'react'
import { RENDER_LABELS, formatAmount, inline } from '@/lib/content-engine/render'
import type { Block } from '@/lib/content-engine/types'
import { amountColumns } from '@/lib/note-html'

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" }

// OW1: a wide table scrolls inside its own box; with a keyboard only when the box can take the focus (as the public page's lib/note-html.ts does).
const BOX = { tabIndex: 0, role: 'group', 'aria-label': 'Table' } as const

/**
 * The engine's inline text as elements: inline() escapes the text and adds
 * only <strong>/<em> pairs, always nested; they become elements and the
 * escaped text becomes plain text again (React escapes it).
 */
export function inlineNodes(text: string): ReactNode[] {
  const root: ReactNode[] = []
  const stack: { tag: 'strong' | 'em'; children: ReactNode[] }[] = []
  const here = () => (stack.length ? stack[stack.length - 1].children : root)
  let key = 0
  for (const piece of inline(text).split(/(<\/?(?:strong|em)>)/)) {
    const tag = /^<(\/?)(strong|em)>$/.exec(piece)
    if (!tag) {
      if (piece) here().push(piece.replace(/&(?:amp|lt|gt|quot|#39);/g, e => ENTITIES[e]))
    } else if (tag[1] === '') {
      stack.push({ tag: tag[2] as 'strong' | 'em', children: [] })
    } else {
      const done = stack.pop()
      if (!done) continue
      const Tag = done.tag
      here().push(<Tag key={key++}>{done.children}</Tag>)
    }
  }
  return root
}

const Label = ({ text }: { text: string }) => (text === '' ? null : <p className="ce-label">{text}</p>)
const Para = ({ text }: { text: string }) => <p>{inlineNodes(text)}</p>
const Th = ({ text, num }: { text: string; num?: boolean }) => <th scope="col" className={num ? 'ce-num' : undefined}>{inlineNodes(text)}</th>
const Td = ({ text, num }: { text: string; num?: boolean }) => <td className={num ? 'ce-num' : undefined}>{inlineNodes(text)}</td>
const amountCell = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? formatAmount(x) : '')

export function PreviewBlock({ block }: { block: Block }) {
  switch (block.type) {
    case 'heading':
      return block.level === 3 ? <h3 className="ce-heading">{inlineNodes(block.text)}</h3> : <h2 className="ce-heading">{inlineNodes(block.text)}</h2>
    case 'paragraph':
      return <p className="ce-paragraph">{inlineNodes(block.text)}</p>
    case 'definition':
      return (
        <div className="ce-definition"><Label text={RENDER_LABELS.definition} /><dl><dt>{inlineNodes(block.term)}</dt><dd>{inlineNodes(block.text)}</dd></dl></div>
      )
    case 'worked_example':
      return (
        <div className="ce-worked_example">
          <Label text={block.label ?? RENDER_LABELS.workedExample} /><p><strong>{inlineNodes(block.title)}</strong></p><Para text={block.scenario} />
          <ol>{block.steps.map((s, i) => <li key={i}>{inlineNodes(s)}</li>)}</ol>
          <Label text={RENDER_LABELS.answer} /><Para text={block.answer} />
        </div>
      )
    case 'calculation':
      return (
        <div className="ce-calculation" {...BOX}>
          <Label text={RENDER_LABELS.calculation} />
          <table>
            <caption>{inlineNodes(block.title)}</caption>
            <thead><tr><Th text="Step" /><Th text="Working" /><Th text="Result" /></tr></thead>
            <tbody>{block.steps.map((s, i) => <tr key={i}><Td text={s.label} /><Td text={s.working} /><Td text={s.result} /></tr>)}</tbody>
          </table>
        </div>
      )
    case 'journal_entry':
      return (
        <div className="ce-journal_entry" {...BOX}>
          <table>
            <caption>{inlineNodes(block.title)}</caption>
            <thead><tr><Th text="Account" /><Th text="Debit" /><Th text="Credit" /></tr></thead>
            <tbody>{block.lines.map((l, i) => <tr key={i}><Td text={l.account} /><td>{amountCell(l.debit)}</td><td>{amountCell(l.credit)}</td></tr>)}</tbody>
          </table>
          {block.narrative ? <Para text={block.narrative} /> : null}
        </div>
      )
    case 'table': {
      const right = amountColumns(block.columns.length, block.rows)
      return (
        <div className="ce-table-wrap" {...BOX}>
          <table className="ce-table">
            <caption>{inlineNodes(block.caption)}</caption>
            <thead><tr>{block.columns.map((c, i) => <Th key={i} text={c} num={right[i]} />)}</tr></thead>
            <tbody>{block.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <Td key={j} text={c} num={right[j]} />)}</tr>)}</tbody>
          </table>
        </div>
      )
    }
    case 'key_point':
      return <aside className="ce-key_point"><Label text={RENDER_LABELS.keyPoint} /><Para text={block.text} /></aside>
    case 'common_mistake':
      return <aside className="ce-common_mistake"><Label text={RENDER_LABELS.commonMistake} /><Para text={block.mistake} /><Para text={block.correction} /></aside>
    case 'exam_tip':
      return <aside className="ce-exam_tip"><Label text={RENDER_LABELS.examTip} /><Para text={block.text} /></aside>
    case 'check_understanding':
      return (
        <div className="ce-check_understanding">
          <Label text={block.label ?? RENDER_LABELS.checkUnderstanding} /><Para text={block.question} />
          <details><summary>{RENDER_LABELS.showAnswer}</summary><Para text={block.answer} /></details>
        </div>
      )
    case 'takeaway':
      return <aside className="ce-takeaway"><Label text={block.label ?? RENDER_LABELS.takeaways} /><ul>{block.points.map((p, i) => <li key={i}>{inlineNodes(p)}</li>)}</ul></aside>
    case 'list': {
      const items = block.items.map((item, i) => <li key={i}>{inlineNodes(item)}</li>)
      return block.style === 'number' ? <ol className="ce-list">{items}</ol> : <ul className="ce-list">{items}</ul>
    }
    default:
      return null
  }
}

/** The note's sections as the page shows them: each title (h2), then its blocks. */
export default function NotePreview({ sections }: { sections: { title: string; blocks: Block[] }[] }) {
  return (
    <>
      {sections.map((s, i) => (
        <Fragment key={i}>
          <h2>{s.title}</h2>
          {s.blocks.map((b, j) => <PreviewBlock key={j} block={b} />)}
        </Fragment>
      ))}
    </>
  )
}
