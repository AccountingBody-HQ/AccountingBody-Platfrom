/* eslint-disable @typescript-eslint/no-explicit-any */
// components/book/BookTask.tsx
// The parts of a planned course's tests that an ordinary question does not have (BK1): the case a question is set on, a
// task of several lines, and the model answer with its marking points. Every book template draws such a question from
// here; an ordinary question is drawn by the template exactly as it always was. `sanitise` is the template's own.
import React from "react"
import { StyleSheet, Text, View } from "@react-pdf/renderer"
import { answerParts, linesOf } from "@/lib/ab-press-course"
import { htmlToBlocks } from "@/lib/html-to-blocks"

const s = StyleSheet.create({
  exhibit: { borderLeftWidth: 2, borderLeftColor: "#C9982A", paddingLeft: 10, marginTop: 10, marginBottom: 12 },
  exhibitTitle: { fontSize: 10.5, fontFamily: "BookSans-Bold", color: "#0C1A3D", marginBottom: 5 },
  exhibitText: { fontSize: 9.5, color: "#1a1a1a", lineHeight: 1.6, marginBottom: 5 },
  line: { fontSize: 10, color: "#111111", lineHeight: 1.6, marginBottom: 4 },
  label: { fontSize: 8.5, fontFamily: "BookSans-Bold", color: "#0C1A3D", marginTop: 3, marginBottom: 2 },
  answer: { fontSize: 8.5, color: "#333333", lineHeight: 1.5, marginBottom: 2 },
  row: { flexDirection: "row", marginBottom: 2 },
  heading: { fontSize: 9, fontFamily: "BookSans-Bold", color: "#C9982A", marginBottom: 4 },
  letter: { width: 18, fontSize: 9.5, fontFamily: "BookSans-Bold", color: "#0C1A3D" },
  option: { flex: 1, fontSize: 9.5, color: "#222222", lineHeight: 1.5 },
  cell: { flex: 1, fontSize: 9, color: "#1a1a1a" },
})
type Clean = (text: string) => string

/** The case, before the first question that is set on it. */
function TaskExhibit({ q, sanitise }: { q: any; sanitise: Clean }) {
  if (!q.exhibit) return null
  return (
    <View style={s.exhibit}>
      <Text style={s.exhibitTitle}>{sanitise(q.exhibit.title)}</Text>
      {htmlToBlocks(q.exhibit.html).map((b: any, i: number) => b._type === "tableBlock"
        ? [b.headers ?? [], ...(b.rows ?? []).map((r: any) => r.cells ?? [])].filter((cells: any[]) => cells.some((c) => String(c ?? "").trim() !== "")).map((cells: any[], r: number) => <View key={`${i}-${r}`} style={s.row} wrap={false}>{cells.map((c, k) => <Text key={k} style={s.cell}>{sanitise(String(c ?? ""))}</Text>)}</View>)
        : <Text key={i} style={s.exhibitText}>{b.listItem ? "-  " : ""}{sanitise((b.children ?? []).map((c: any) => c.text ?? "").join(""))}</Text>)}
    </View>
  )
}

const LETTERS = ["A", "B", "C", "D", "E"]
/** True for a question that the templates cannot draw in their ordinary way. */
export const isTask = (q: any): boolean => q.written === true || Boolean(q.exhibit)

/** A question of a planned course's test: the case before it, its heading, its lines, its options. */
export function TaskQuestion({ q, heading, sanitise }: { q: any; heading: string; sanitise: Clean }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <TaskExhibit q={q} sanitise={sanitise} />
      <Text style={s.heading} minPresenceAhead={60}>{heading}</Text>
      {linesOf(q.questionText).map((line, i) => <Text key={i} style={s.line}>{sanitise(line)}</Text>)}
      {(q.options ?? []).map((option: string, i: number) => <View key={`o${i}`} style={s.row} wrap={false}><Text style={s.letter}>{LETTERS[i]}.</Text><Text style={s.option}>{sanitise(option)}</Text></View>)}
    </View>
  )
}

const letterOf = (q: any): string => [0, 1, 2, 3].includes(q.correctIndex) && q.correctIndex < (q.options ?? []).length ? LETTERS[q.correctIndex] : "\u2013"

/** An answer of a planned course in the answers of a book: its number never stands alone at the foot of a page. */
export function TaskReply({ q, number, sanitise }: { q: any; number: number; sanitise: Clean }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.heading} minPresenceAhead={50}>{`Q${number}${q.written ? "" : `: ${letterOf(q)}`}`}</Text>
      {answerParts(q).map(([label, text], k) => (
        <React.Fragment key={k}>
          {label !== "" && <Text style={s.label} minPresenceAhead={30}>{label}</Text>}
          {linesOf(text).map((line, i) => <Text key={i} style={s.answer}>{sanitise(line)}</Text>)}
        </React.Fragment>
      ))}
    </View>
  )
}
