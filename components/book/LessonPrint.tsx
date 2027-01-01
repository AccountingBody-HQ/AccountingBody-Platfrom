/* eslint-disable @typescript-eslint/no-explicit-any */
// components/book/LessonPrint.tsx
// A lesson of the Course Planner as it stands in a printed book (BK1), drawn from its own checked blocks and not from its
// web page: definitions, worked examples, tables, journal entries and key points keep their form on paper. On a page a
// reader presses for an answer; in a book the answers stand together at the lesson's end. `sanitise` is the template's own.
import React from "react"
import { StyleSheet, Text, View } from "@react-pdf/renderer"
import { formatAmount, inline, RENDER_LABELS as L } from "@/lib/content-engine/render"
import type { Block } from "@/lib/content-engine/types"
import { typeset } from "@/lib/lesson-form"
import { amountColumns } from "@/lib/note-html"

const NAVY = "#0C1A3D", GOLD = "#C9982A"
const s = StyleSheet.create({
  lesson: { fontSize: 14, fontFamily: "BookSans-Bold", color: NAVY, lineHeight: 1.3, marginTop: 18, marginBottom: 10, borderLeftWidth: 3, borderLeftColor: GOLD, paddingLeft: 8 },
  h2: { fontSize: 11.5, fontFamily: "BookSans-Bold", color: NAVY, lineHeight: 1.3, marginTop: 12, marginBottom: 5 },
  h3: { fontSize: 10, fontFamily: "BookSans-Bold", color: "#444444", lineHeight: 1.3, marginTop: 8, marginBottom: 4 },
  body: { fontSize: 10, color: "#1a1a1a", lineHeight: 1.6, marginBottom: 7 },
  bold: { fontFamily: "BookSans-Bold" },
  italic: { fontStyle: "italic" },
  box: { borderLeftWidth: 2, borderLeftColor: GOLD, backgroundColor: "#F9F7F1", paddingLeft: 10, paddingRight: 8, paddingTop: 6, paddingBottom: 1, marginTop: 3, marginBottom: 9 },
  label: { fontSize: 7.5, fontFamily: "BookSans-Bold", color: "#8A6510", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 3 },
  small: { fontSize: 9.5, color: "#1a1a1a", lineHeight: 1.55, marginBottom: 5 },
  row: { flexDirection: "row", marginBottom: 4 },
  mark: { width: 16, fontSize: 9.5, lineHeight: 1.55, color: GOLD, fontFamily: "BookSans-Bold" },
  item: { flex: 1, fontSize: 9.5, lineHeight: 1.55, color: "#1a1a1a" },
  caption: { fontSize: 9, fontFamily: "BookSans-Bold", color: NAVY, lineHeight: 1.4, marginTop: 5, marginBottom: 4 },
  head: { flexDirection: "row", backgroundColor: NAVY, paddingVertical: 4, paddingHorizontal: 5 },
  headCell: { flexGrow: 1, flexBasis: 0, fontSize: 8, fontFamily: "BookSans-Bold", color: "#ffffff", lineHeight: 1.35, paddingRight: 6 },
  line: { flexDirection: "row", paddingVertical: 3.5, paddingHorizontal: 5, borderBottomWidth: 0.5, borderBottomColor: "#d9d9d9" },
  cell: { flexGrow: 1, flexBasis: 0, fontSize: 8.5, color: "#1a1a1a", lineHeight: 1.4, paddingRight: 6 },
  after: { marginBottom: 9 },
})
type Clean = (text: string) => string
/** A lesson's own cleaner (ED1): the book's letters hold the printed quotation marks, the minus and the signs of arithmetic, so none is turned back into a typed one. Only what has no shape on paper is taken out. */
const clean: Clean = (text) => text.replace(/[\u200b-\u200d\ufeff]/g, "").replace(/[\s\u00a0]+/g, " ").trim()
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&#39;": "'" }

/** The engine's text with its bold and italic words. The template's cleaner trims, so the spaces at a piece's ends are put back. */
function words(text: string, clean: Clean): React.ReactNode[] {
  let bold = 0, italic = 0
  return inline(text).split(/(<\/?(?:strong|em)>)/).flatMap((piece, i) => {
    const tag = /^<(\/?)(strong|em)>$/.exec(piece)
    if (tag) { const by = tag[1] === "" ? 1 : -1; if (tag[2] === "strong") bold += by; else italic += by; return [] }
    const plain = piece.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]), core = clean(plain)
    if (plain === "") return []
    const shown = core === "" ? " " : `${/^\s/.test(plain) ? " " : ""}${core}${/\s$/.test(plain) ? " " : ""}`
    return [bold > 0 || italic > 0 ? <Text key={i} style={bold > 0 ? s.bold : s.italic}>{shown}</Text> : shown]
  })
}

function Grid({ caption, columns, rows, right, clean }: { caption: string; columns: string[]; rows: string[][]; right: boolean[]; clean: Clean }) {
  const cell = (style: any, text: string, i: number) => <Text key={i} style={[style, right[i] ? { textAlign: "right" } : {}]}>{words(text, clean)}</Text>
  // The heading row never stands alone at the foot of a page: it is kept with the first row.
  return (
    <View style={s.after}>
      <View wrap={false}>
        {caption !== "" && <Text style={s.caption}>{words(caption, clean)}</Text>}
        <View style={s.head}>{columns.map((c, i) => cell(s.headCell, c, i))}</View>
        {rows.slice(0, 1).map((r, n) => <View key={n} style={s.line}>{columns.map((_, i) => cell(s.cell, r[i] ?? "", i))}</View>)}
      </View>
      {rows.slice(1).map((r, n) => <View key={n} style={s.line} wrap={false}>{columns.map((_, i) => cell(s.cell, r[i] ?? "", i))}</View>)}
    </View>
  )
}
const Marked = ({ items, numbers, clean }: { items: string[]; numbers: boolean; clean: Clean }) => <>{items.map((item, i) => <View key={i} style={s.row} wrap={false}><Text style={s.mark}>{numbers ? `${i + 1}.` : "\u2022"}</Text><Text style={s.item}>{words(item, clean)}</Text></View>)}</>

/** One block. `number`: the place of a question among the lesson's own, for its answer at the end. */
function Printed({ block: b, number, clean }: { block: Block; number: number; clean: Clean }) {
  const para = (text: string, style: any = s.small) => <Text style={style}>{words(text, clean)}</Text>
  const boxed = (label: string, inner: React.ReactNode, whole = true) => <View style={s.box} wrap={!whole}>{label !== "" && <Text style={s.label} minPresenceAhead={30}>{label}</Text>}{inner}</View>
  const amount = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? formatAmount(x) : "")
  switch (b.type) {
    case "heading": return <Text style={b.level === 3 ? s.h3 : s.h2} minPresenceAhead={50}>{words(b.text, clean)}</Text>
    case "paragraph": return para(b.text, s.body)
    case "definition": return boxed(L.definition, <Text style={s.small}><Text style={s.bold}>{clean(b.term)}</Text>{": "}{words(b.text, clean)}</Text>)
    case "worked_example": return boxed(b.label ?? L.workedExample, <>{para(b.title, [s.small, s.bold])}{para(b.scenario)}<Marked items={b.steps} numbers clean={clean} /><View wrap={false}><Text style={s.label}>{L.answer}</Text>{para(b.answer)}</View></>, false)
    case "calculation": return <Grid caption={b.title} columns={["Step", "Working", "Result"]} rows={b.steps.map((x) => [x.label, x.working, x.result])} right={[false, false, true]} clean={clean} />
    case "journal_entry": return <><Grid caption={b.title} columns={["Account", "Debit", "Credit"]} rows={b.lines.map((x) => [x.account, amount(x.debit), amount(x.credit)])} right={[false, true, true]} clean={clean} />{b.narrative ? para(b.narrative) : null}</>
    case "table": return <Grid caption={b.caption} columns={b.columns} rows={b.rows} right={amountColumns(b.columns.length, b.rows)} clean={clean} />
    case "key_point": return boxed(L.keyPoint, para(b.text))
    case "common_mistake": return boxed(L.commonMistake, <>{para(b.mistake)}{para(b.correction)}</>)
    case "exam_tip": return boxed(L.examTip, para(b.text))
    case "check_understanding": return boxed(b.label ?? `${L.checkUnderstanding} ${number}`, para(b.question))
    case "takeaway": return boxed(b.label ?? L.takeaways, <Marked items={b.points} numbers={false} clean={clean} />, false)
    case "list": return <View style={s.after}><Marked items={b.items} numbers={b.style === "number"} clean={clean} /></View>
    default: return null
  }
}

/** The boxes that stand on one page whole. */
const WHOLE = new Set<string>(["definition", "key_point", "common_mistake", "exam_tip", "check_understanding"])

/** ED1: the first block of a part that is kept on one page with the part's heading, so that no heading stands alone at the foot of a page. A long table, a very wordy entry or calculation, or a worked example may run on to the next page and is not among them. */
const withHeading = (b: Block | undefined): boolean => b !== undefined && (WHOLE.has(b.type) || b.type === "paragraph" || (b.type === "journal_entry" && b.lines.length <= 12 && JSON.stringify(b).length <= 2400) || (b.type === "calculation" && b.steps.length <= 12 && JSON.stringify(b).length <= 2400) || (b.type === "table" && b.rows.length <= 18 && b.rows.flat().join("").length <= 1600))

/** The answers that the lesson asks for, in order. */
export const answersOf = (sections: { blocks: Block[] }[]): string[] => sections.flatMap((x) => x.blocks).flatMap((b) => (b.type === "check_understanding" ? [b.answer] : []))

/** The whole lesson. Its parts stand side by side in the page's own flow, never inside one tall box, which the PDF maker cannot break well. */
export default function LessonPrint({ title, sections }: { title: string; sections: { id: string; title: string; blocks: Block[] }[]; sanitise: Clean }) {
  const answers = answersOf(sections)
  const opening = title !== "" && sections[0]?.blocks[0]?.type === "paragraph"
  let asked = 0
  return (
    <>
      {/* ED1: a lesson's title never stands alone at the foot of a page: it is kept with its first heading and the text under it. */}
      {title !== "" && !opening && <Text style={s.lesson} minPresenceAhead={90}>{clean(typeset(title))}</Text>}
      {sections.map((x, n) => (
        <React.Fragment key={x.id}>
          {/* A heading is kept with a box that cannot be broken; before other text it asks for a few lines of room. */}
          {n === 0 && opening
            ? <View wrap={false}><Text style={s.lesson}>{clean(typeset(title))}</Text><Text style={s.h2}>{clean(x.title)}</Text><Printed block={x.blocks[0]} number={0} clean={clean} /></View>
            : withHeading(x.blocks[0])
            ? <View wrap={false}><Text style={s.h2}>{clean(x.title)}</Text><Printed block={x.blocks[0]} number={x.blocks[0].type === "check_understanding" ? ++asked : 0} clean={clean} /></View>
            : <Text style={s.h2} minPresenceAhead={80}>{clean(x.title)}</Text>}
          {x.blocks.map((b, i) => i === 0 && withHeading(b) ? null : <Printed key={i} block={b} number={b.type === "check_understanding" ? ++asked : 0} clean={clean} />)}
        </React.Fragment>
      ))}
      {answers.length > 0 && <Text style={s.h2} minPresenceAhead={60}>Answers</Text>}
      {answers.length > 0 && <View style={s.after}><Marked items={answers} numbers clean={clean} /></View>}
    </>
  )
}

/** The same lesson as plain blocks, for the Word file and for the count of a book's pages. */
export function plainBlocks(sections: { title: string; blocks: Block[] }[]): any[] {
  const out: any[] = []
  const add = (text: string, more: object = {}) => {
    let bold = 0, italic = 0
    const children = inline(text).split(/(<\/?(?:strong|em)>)/).flatMap((piece) => {
      const tag = /^<(\/?)(strong|em)>$/.exec(piece)
      if (tag) { const by = tag[1] === "" ? 1 : -1; if (tag[2] === "strong") bold += by; else italic += by; return [] }
      return piece === "" ? [] : [{ _type: "span", text: piece.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]), marks: [...(bold > 0 ? ["strong"] : []), ...(italic > 0 ? ["em"] : [])] }]
    })
    out.push({ _type: "block", style: "normal", children, ...more })
  }
  const named = (label: string, text: string) => add(`**${label}:** ${text}`)
  const list = (items: string[], listItem: "bullet" | "number") => items.forEach((x) => add(x, { listItem }))
  const table = (caption: string, headers: string[], rows: string[][]) => { if (caption !== "") add(`**${caption}**`); out.push({ _type: "tableBlock", headers, rows: rows.map((cells) => ({ cells })) }) }
  const amount = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? formatAmount(x) : "")
  for (const x of sections) {
    add(x.title, { style: "h2" })
    for (const b of x.blocks) {
      if (b.type === "heading") add(b.text, { style: b.level === 3 ? "h3" : "h2" })
      else if (b.type === "paragraph") add(b.text)
      else if (b.type === "definition") named(b.term, b.text)
      else if (b.type === "worked_example") { add(b.label === "" ? b.title : `${L.workedExample}: ${b.title}`, { style: "h3" }); add(b.scenario); list(b.steps, "number"); named(L.answer, b.answer) }
      else if (b.type === "calculation") table(b.title, ["Step", "Working", "Result"], b.steps.map((y) => [y.label, y.working, y.result]))
      else if (b.type === "journal_entry") { table(b.title, ["Account", "Debit", "Credit"], b.lines.map((y) => [y.account, amount(y.debit), amount(y.credit)])); if (b.narrative) add(b.narrative) }
      else if (b.type === "table") table(b.caption, b.columns, b.rows)
      else if (b.type === "key_point") named(L.keyPoint, b.text)
      else if (b.type === "exam_tip") named(L.examTip, b.text)
      else if (b.type === "common_mistake") { named(L.commonMistake, b.mistake); add(b.correction) }
      else if (b.type === "check_understanding") { named(b.label ?? L.checkUnderstanding, b.question); named(L.answer, b.answer) }
      else if (b.type === "takeaway") { if (b.label !== "") named(L.takeaways, ""); list(b.points, "bullet") }
      else if (b.type === "list") list(b.items, b.style === "number" ? "number" : "bullet")
    }
  }
  return out
}
