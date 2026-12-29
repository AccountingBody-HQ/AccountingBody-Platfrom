// The film maker's choices and request bodies (C6, D2).
import { describe, expect, it } from 'vitest'
import { FIELDS } from '@/lib/content-studio/http'
import { filmBodies, filmChoicesOf, MOST_TEXTS, newsFor, noteOf, withText, type FilmChoices } from './film-view'

const A = { id: 'AB-ART-00001', title: 'A' }, B = { id: 'news:b-c', title: 'B' }
describe('the choices of a film', () => {
  it('are whole or none', () => {
    expect(filmChoicesOf('documentary', '  Why  cash? ', [A, B], 'news:x-y', null)).toEqual({ film: 'documentary', topic: 'Why cash?', texts: ['AB-ART-00001', 'news:b-c'] })
    expect(filmChoicesOf('documentary', 'x', [A], '', '2026-04-06')).toMatchObject({ validAsAt: '2026-04-06' })
    for (const [topic, list] of [[' ', [A]], ['x', []]] as const) expect(filmChoicesOf('documentary', topic, list, 'news:x-y', null)).toBeNull()
    expect(filmChoicesOf('news-brief', 'a topic left from before', [A], 'news:b-c', '2026-04-06')).toEqual({ film: 'news-brief', topic: '', texts: ['news:b-c'] }); expect(filmChoicesOf('news-brief', 'x', [A], '', null)).toBeNull()
  })
  it('a text stands once, and eight are the most', () => {
    expect(withText([A], B)).toEqual([A, B]); expect(withText([A], { ...A, title: 'again' })).toBeNull()
    expect(withText(Array.from({ length: MOST_TEXTS }, (_, i) => ({ id: `n${i}`, title: 'x' })), A)).toBeNull(); expect(noteOf({ contentId: 'AB-ART-00001', title: 'A' })).toEqual(A)
  })
  it('an analysis film is offered analyses only', () => {
    const news = [{ id: '1', title: 'x', kind: 'brief' as const, publishedOn: '' }, { id: '2', title: 'y', kind: 'analysis' as const, publishedOn: '' }]
    expect([newsFor('news-analysis', news).length, newsFor('news-brief', news).length, newsFor('documentary', news).length]).toEqual([1, 2, 2])
  })
  it('every body holds only the fields the server takes', () => {
    const c: FilmChoices = { film: 'documentary', topic: 'x', texts: ['a'], validAsAt: '2026-04-06' }, a = { door: 'copy' as const, answer: 'x' }
    for (const [body, fields] of [[filmBodies.news(), FIELDS.newsFilm], [filmBodies.prompt(c), FIELDS.promptFilm], [filmBodies.check(c, a), FIELDS.checkFilm], [filmBodies.generate(c), FIELDS.generateFilm], [filmBodies.maker(c, 'bf_isabella', a), FIELDS.makerFilm], [filmBodies.order(c, 'bf_isabella', a), FIELDS.makerFilm]] as const) expect(Object.keys(body).sort()).toEqual([...fields].sort())
  })
})
