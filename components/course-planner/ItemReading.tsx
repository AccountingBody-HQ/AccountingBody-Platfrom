// A test of a planned course as it is read before it is signed: its exhibit, its questions with the right answers, the
// explanations, the model answers and the marking points (stage 5, and the owner's box at the top, CW5). Plain React text.
import { ASSESSMENTS_WORDING as W } from '@/lib/course-assessments/wording'
import { optionLetter, type ItemText } from './assessments-view'

export default function ItemReading({ item }: { item: ItemText }) {
  return (
    <>
      {item.exhibit && (
        <div className="mb-4">
          <p className="text-inherit font-bold mb-1">{W.exhibit}: {item.exhibit.title}</p>
          {item.exhibit.paragraphs.map((p, i) => <p key={i} className="text-inherit mb-2 whitespace-pre-line">{p}</p>)}
        </div>
      )}
      <ol className="flex flex-col gap-4">
        {item.questions.map((q, n) => (
          <li key={n}>
            <p className="text-inherit font-bold mb-1">{W.question(n + 1)} <span className="font-normal text-slate-500">({W.marks(q.points)}; {W.tests(q.lesson, q.outcome)})</span></p>
            <p className="text-inherit mb-2 whitespace-pre-line">{q.text}</p>
            {q.options.length > 0 && (
              <ul className="mb-2">
                {q.options.map((o, i) => <li key={i} className={i === q.correct ? 'font-bold' : ''}>{optionLetter(i)}. {o}{i === q.correct ? ` (${W.correct})` : ''}</li>)}
              </ul>
            )}
            {q.explanation !== '' && <p className="text-inherit mb-2 whitespace-pre-line"><span className="font-bold">{W.explanation}: </span>{q.explanation}</p>}
            {q.modelAnswer !== '' && <p className="text-inherit mb-2 whitespace-pre-line"><span className="font-bold">{W.modelAnswer}: </span>{q.modelAnswer}</p>}
            {q.markingPoints.length > 0 && (
              <>
                <p className="text-inherit font-bold mb-1">{W.markingPoints}</p>
                <ul className="list-disc pl-5">{q.markingPoints.map((m, i) => <li key={i}>{m}</li>)}</ul>
              </>
            )}
          </li>
        ))}
      </ol>
    </>
  )
}
