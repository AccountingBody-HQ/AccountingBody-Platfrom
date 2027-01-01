// The "Video and podcast" tab (MV-1, D419). A published study note becomes a
// lesson script (written by the engine, checked by the gate); the checked
// script then fills the FIXED production prompt below, which the owner pastes
// into a Claude chat with a workspace. That chat renders the MP4 and the
// upload pack. The site never renders video and stores nothing here.
import { isIsoDate } from '@/lib/content-engine/brief'
import { VIDEO_LENGTHS, VIDEO_LENGTH_IDS, validateBrief } from '@/lib/content-engine'
import type { Brief, EpisodeOutput, ScriptOutput, ScriptScene, VideoLength } from '@/lib/content-engine'
import { resolveArticlePath } from '@/lib/article-path'
import type { Subject } from '@/lib/subjects-rules'
import { eticpaOf, needsValidAsAt, subjectOf, topicOf } from './brief'
import type { StudyNote } from './note'
import { isStudioLevel, jurisdictionOf, levelFieldsOf, type StudioLevel } from './qualification-levels'
import { addedSubjectName, subjectFieldsOf } from './subject-rules'
import { COVER_KIT_PY, COVER_KIT_SHA16, VIDEO_KIT_EXAMPLE, VIDEO_KIT_PY, VIDEO_KIT_SHA16 } from './video-kit'
import { WORDING } from './wording'

type Made<T> = ({ ok: true } & T) | { ok: false; message: string }

/** The voices the owner chose by ear (29 December 2026, D1250): British, and an American one for the American exams. */
export const VIDEO_VOICE_IDS = ['bf_isabella', 'bm_fable', 'af_heart'] as const
/** Two warmer voices for films only: they take about sixteen times their length to speak. */
export const FILM_VOICE_IDS = ['slow_fable', 'slow_emma', ...VIDEO_VOICE_IDS] as const
export type VideoVoice = (typeof VIDEO_VOICE_IDS)[number]
export type FilmVoice = (typeof FILM_VOICE_IDS)[number]

/** What the tab makes: a video of one of the lengths, or a podcast episode of two voices (C4). */
export type VideoKind = VideoLength | 'episode'
export interface VideoChoices { level: StudioLevel; videoLength: VideoKind; validAsAt?: string }

const SITE = 'https://accountingbody.com'
type Source = Pick<StudyNote, 'title' | 'slug' | 'category' | 'contentId' | 'lesson'>
/** The kit's calm pace (MV-1b): about 150 spoken words a minute, pauses by meaning (about 0.7 s), 0.8 s lead, 1.6 s tail. */
const WORDS_PER_MINUTE = 150
const LEAD_IN_S = 0.8
const GAP_S = 0.7
const TAIL_S = 1.6
/** The thinking pause before the answer in the quick check (D427). */
const CHECK_PAUSE_S = 3
/** The end card the site adds: its narration and two seconds more. */
const END_CARD_S = 10

/** The fixed end card (MV-1): its text and narration are the same in every video. */
export const END_CARD = {
  site: 'accountingbody.com',
  line: 'Free study notes and practice questions on this topic',
  narration: 'That is the end of this lesson. The full study note, with free practice questions, is on accounting body dot com.',
  chapter: 'Where to learn more',
} as const

/** Where a film of a course lesson comes from (YL1): a person signs each course before it is published. */
export const LESSON_LINE = {
  video: 'This video is written from a lesson of a free Accounting Body course written or reviewed by a qualified accountant.',
  episode: 'This episode is written from a lesson of a free Accounting Body course written or reviewed by a qualified accountant.',
} as const
/** Where the text comes from: the line in every description and show notes. Nothing is said of the voice (the owner, 29 December 2026: D1235), and nothing false is put in that place. */
export const HONEST_LINE = {
  video: 'This lesson is written from an Accounting Body study note written or reviewed by a qualified accountant.',
  short: 'This short is written from an Accounting Body study note written or reviewed by a qualified accountant.',
  episode: 'This episode is written from an Accounting Body study note written or reviewed by a qualified accountant.',
  podcast: 'This episode is written from an Accounting Body study note written or reviewed by a qualified accountant.',
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The owner's choices from a request body, or null. `subjects`: the admin Subjects list (QF-4c: its added qualifications are levels too). */
export function parseVideoChoices(body: unknown, subjects: readonly Subject[] = []): VideoChoices | null {
  if (!isRecord(body)) return null
  const { level, videoLength, validAsAt } = body
  if (!isStudioLevel(level, subjects)) return null
  if (typeof videoLength !== 'string' || (videoLength !== 'episode' && !(VIDEO_LENGTH_IDS as readonly string[]).includes(videoLength))) return null
  if (validAsAt !== undefined && typeof validAsAt !== 'string') return null
  return { level, videoLength: videoLength as VideoKind, ...(validAsAt !== undefined ? { validAsAt } : {}) }
}

/** A voice id from a request body, or null. */
export function parseVoice(value: unknown): VideoVoice | null {
  return typeof value === 'string' && (VIDEO_VOICE_IDS as readonly string[]).includes(value) ? (value as VideoVoice) : null
}
export const parseFilmVoice = (value: unknown): FilmVoice | null => (typeof value === 'string' && (FILM_VOICE_IDS as readonly string[]).includes(value) ? (value as FilmVoice) : null)

/**
 * The engine's brief: a lesson script on the note's own topic, subject and
 * module, written from the note itself. EthioTax notes are parked (owner,
 * D419: EthioTax video and Amharic wait until he says so).
 */
export function videoBrief(note: StudyNote, choices: VideoChoices, subjects: readonly Subject[] = []): Made<{ brief: Brief }> {
  if (note.home !== 'accountingbody.com') return { ok: false, message: WORDING.videoEthioTaxParked }
  const topic = topicOf(note.title)
  const eticpa = eticpaOf(note)
  const brief: Brief = {
    contentType: choices.videoLength === 'episode' ? 'podcast-episode' : 'lesson-script',
    topic,
    ...levelFieldsOf(choices.level, subjects),
    ...subjectFieldsOf(note.category, subjectOf(note), subjects),
    jurisdiction: jurisdictionOf(choices.level, subjects, note.eticpaLevel && note.eticpaModule ? 'ethiopia' : 'uk-ifrs'),
    ...(eticpa ? { eticpa } : {}),
    source: { contentId: note.contentId, title: topic, slug: note.slug, html: note.html },
    ...(choices.videoLength === 'episode' ? {} : { videoLength: choices.videoLength }),
  }
  if (needsValidAsAt(note)) {
    if (!isIsoDate(choices.validAsAt)) return { ok: false, message: WORDING.validAsAtNeeded }
    brief.validAsAt = choices.validAsAt
  }
  const checked = validateBrief(brief)
  if (!checked.brief) return { ok: false, message: WORDING.somethingWrong }
  return { ok: true, brief: checked.brief }
}

/** The spoken length of a script with the fixed timing standard and the end card, in seconds. */
export function spokenSeconds(scenes: ScriptScene[]): number {
  let seconds = END_CARD_S
  for (const scene of scenes) {
    const words = scene.narration.reduce((n, line) => n + line.trim().split(/\s+/).filter(Boolean).length, 0)
    seconds += LEAD_IN_S + TAIL_S + GAP_S * Math.max(0, scene.narration.length - 1) + (words / WORDS_PER_MINUTE) * 60
    if (scene.layout === 'quick_check') seconds += CHECK_PAUSE_S
  }
  return seconds
}

/** About how many minutes, to the nearest half minute (at least half a minute). */
export function aboutMinutes(scenes: ScriptScene[]): number {
  return Math.max(0.5, Math.round(spokenSeconds(scenes) / 30) / 2)
}

/** The invitation beside every film and episode: the note, or the lesson with its course. */
const readLine = (note: Source, outlet: 'youtube' | 'podcast'): string => `${note.lesson ? `Take the free course “${note.lesson.course}”` : 'Read the free study note'}: ${taggedLink(note, outlet)}`
/** The note's page on its home site, with a tag naming where the visit came from (D423). */
export function taggedLink(note: Pick<StudyNote, 'slug' | 'category' | 'contentId' | 'lesson'>, outlet: 'youtube' | 'podcast'): string {
  const path = note.lesson?.path ?? resolveArticlePath({ slug: note.slug, category: note.category })
  const tag = outlet === 'youtube' ? 'utm_source=youtube&utm_medium=video' : 'utm_source=podcast&utm_medium=audio'
  return `${SITE}${path}?${tag}&utm_campaign=${encodeURIComponent(note.contentId.toLowerCase())}`
}

/** A file name from the title: lower-case words joined by hyphens. */
export function fileStemOf(title: string): string {
  const stem = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')
  return stem || 'lesson'
}

// Pinned to a commit (MV-1c), so the fonts cannot change under a render; abkit.py setup checks them.
const RAW = 'https://raw.githubusercontent.com/AccountingBody-HQ/AccountingBody-Platfrom/9ddfa405605db0b685d9bdfe3c084de906d65800/app/_fonts'
const MODEL_RELEASE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0'

/** The subject names the study pages use, for the thumbnail's subject label (V-2). */
export const SERIES_NAMES: Record<string, string> = {
  'financial-accounting': 'Financial Accounting',
  'financial-management': 'Financial Management',
  'management-accounting': 'Management Accounting',
  'financial-market': 'Financial Market',
  'business-management': 'Business Management',
  'audit-assurance': 'Audit and Assurance',
  taxation: 'Tax',
  economics: 'Economics',
  'mock-exams': 'Mock Exams',
  cryptocurrency: 'Cryptocurrency',
  'tools-templates': 'Tools and Templates',
}

/**
 * The thumbnail's subject label for a note's category: only the study pages' own subject names (V-2b, FINDINGS NZU),
 * and (S-1d, D450) the name of a subject added in the admin Subjects list. Any other category — an exam body's
 * (acca, cima, aat, icaew, eticpa…) or one not listed — gets no label, so a thumbnail never names a professional
 * body (D373 A) or shows a made-up subject name.
 */
export function seriesOf(category: string, subjects: readonly Subject[] = []): string {
  if (Object.prototype.hasOwnProperty.call(SERIES_NAMES, category)) return SERIES_NAMES[category]
  return addedSubjectName(category, subjects)
}

/** The checked script as the kit reads it (script.json). KT1: with `ofLesson` the kit's last words invite to the course, not to a study note. */
export function kitScript(output: ScriptOutput, series = '', ofLesson = false): string {
  return JSON.stringify({
    title: output.title,
    fileStem: fileStemOf(output.title),
    thumbnailText: output.script.thumbnailText,
    series,
    ...(ofLesson ? { fromLesson: true } : {}),
    script: { scenes: output.script.scenes },
  }, null, 1)
}

/**
 * The one file the video maker works from (A3, C3): the script in the kit's own shape, the voice, and every text of the
 * upload pack, filled in here so that no person and no AI copies them. The maker adds the chapters, whose times it measures.
 */
export function makerFile(output: ScriptOutput, note: Source, voice: VideoVoice, videoLength: VideoLength, subjects: readonly Subject[] = []): { name: string; text: string } {
  const upright = videoLength === 'upright', stem = fileStemOf(output.title).slice(0, 74).replace(/-+$/, '') + (upright ? '-short' : '')
  const kit = JSON.parse(kitScript(output, seriesOf(note.category, subjects))) as Record<string, unknown>
  const pack = {
    description: output.script.description,
    tags: output.script.tags,
    youtube: { read: readLine(note, 'youtube'), honest: note.lesson ? LESSON_LINE.video : upright ? HONEST_LINE.short : HONEST_LINE.video },
    ...(upright ? {} : { podcast: { read: readLine(note, 'podcast'), honest: note.lesson ? LESSON_LINE.episode : HONEST_LINE.podcast } }),
  }
  return { name: `${stem}.json`, text: JSON.stringify({ ...kit, fileStem: stem, ...(upright ? { format: 'short' } : {}), voice, madeFrom: note.contentId, ...(note.lesson ? { fromLesson: true } : {}), pack }, null, 1) }
}

/** The guest's voice beside the chosen host: always another person, and one of the voices heard and approved. */
export const guestOf = (host: VideoVoice): VideoVoice => (host === 'bm_fable' ? 'bf_isabella' : 'bm_fable')
/** The maker's file of a podcast episode (C4): the conversation, its two voices and the show notes. */
export function episodeFile(output: EpisodeOutput, note: Source, voice: VideoVoice): { name: string; text: string } {
  const stem = fileStemOf(output.title).slice(0, 72).replace(/-+$/, '') + '-episode', { description, tags, parts } = output.episode
  return { name: `${stem}.json`, text: JSON.stringify({
    title: output.title, fileStem: stem, format: 'podcast', voices: { A: voice, B: guestOf(voice) }, names: { A: 'Host', B: 'Guest' },
    script: { parts: parts.map(p => ({ title: p.title, lines: p.lines.map(l => [l.who === 'host' ? 'A' : 'B', l.text]) })) },
    madeFrom: note.contentId, ...(note.lesson ? { fromLesson: true } : {}), pack: { description, tags, podcast: { read: readLine(note, 'podcast'), honest: note.lesson ? LESSON_LINE.episode : HONEST_LINE.episode } },
  }, null, 1) }
}

/**
 * The production prompt (MV-1b, D428): the reference method, in the brand. The
 * render chat sets up the tested kit (carried word for word, fingerprint
 * checked), writes the checked script, records the voice, draws each scene by
 * hand for its content, previews, renders and writes the upload pack. Every
 * fixed line is the same in every video.
 */
export function productionPrompt(output: ScriptOutput, note: Source, voice: VideoVoice, videoLength: VideoLength, subjects: readonly Subject[] = []): string {
  const scenes = output.script.scenes
  const n = scenes.length
  const length = VIDEO_LENGTHS[videoLength]
  const stem = fileStemOf(output.title)
  const voiceLabel = WORDING.videoVoiceOptions.find(v => v.id === voice)?.label ?? voice
  const notePage = `${SITE}${note.lesson?.path ?? resolveArticlePath({ slug: note.slug, category: note.category })}`
  const series = seriesOf(note.category, subjects)

  return [
    'You are producing one professional educational video for Accounting Body (accountingbody.com), a free accounting and finance learning platform. The same video is also a podcast episode, so its sound must work with no picture. It must look and sound like a calm, studio-made lesson by a warm, expert teacher: natural, never mechanical.',
    '',
    'THE LESSON',
    `Title: ${output.title}`,
    note.lesson ? `Written from the lesson "${note.title}" of the published course "${note.lesson.course}": ${notePage}` : `Written from the published study note "${note.title}": ${notePage}`,
    `Length: about ${length.minutes.min} to ${length.minutes.max} minutes. ${n} scenes, then the fixed end card.`,
    `Voice: ${voiceLabel} (Kokoro voice "${voice}").`,
    '',
    'HOW THIS WORKS',
    'You use the Accounting Body video kit below. It is a tested framework: it records the voice one spoken beat at a time, times every scene from the real audio (pauses chosen by meaning), reuses unchanged frames, adds the fixed end card, mixes the sound to YouTube loudness and writes the captions and chapters. You write only one file, scenes.py, drawing each scene by hand for its content. Do not change the kit, the script or any spoken or on-screen word; if something in them seems wrong, stop and tell me.',
    '',
    'STEP 1 — SET UP (in your workspace)',
    '- pip install kokoro-onnx soundfile fonttools brotli pillow numpy (add --break-system-packages if pip asks).',
    `- Download the voice model into a folder called models: ${MODEL_RELEASE}/kokoro-v1.0.onnx and ${MODEL_RELEASE}/voices-v1.0.bin`,
    `- Download the sites' own fonts into a folder called fonts, keeping their names: ${RAW}/dm-serif-display-latin-400-normal.woff2 and ${RAW}/dm-sans-latin-opsz-normal.woff2. Never use any other font; if a download fails, stop and tell me.`,
    `- Write abkit.py exactly as given at the end, then check: the first 16 characters of its SHA-256 must be ${VIDEO_KIT_SHA16}. Different → write it again; still different → stop and tell me.`,
    `- Write abcover.py exactly as given at the end, beside it; the first 16 characters of its SHA-256 must be ${COVER_KIT_SHA16}. Different → the same as above.`,
    '- python3 abkit.py setup  — it checks the four downloads against the exact files the approved lessons were made with, then makes the .ttf fonts. It must end with setup|done. If it says a file is missing or different, download that file again; still different → stop and tell me.',
    '- Write script.json exactly as given at the end.',
    '',
    'STEP 2 — RECORD THE VOICE',
    `- python3 abkit.py voice script.json ${voice}`,
    '',
    'STEP 3 — DRAW THE SCENES (scenes.py)',
    `- Start with: from abkit import *  — then one function per scene, s01 to s${String(n).padStart(2, '0')}, each def sNN(f, t), drawing that scene at time t (seconds from its start). The kit adds the logo, the web address, the fade between scenes and the end card.`,
    '- Draw each scene BY HAND for what it says, as a motion designer would, never as a generic template: a diagram for a relationship (nodes joined by arrows that draw themselves), circles for a set of ideas, a line that fills step by step for a process, two panels for a comparison, rows whose figures count up as they are spoken for a worked example, gold ticks for the recap. Use the layout name only as a starting point.',
    '- Every element appears exactly with its cue: p = ap(t, c(cue)) gives its entrance (fade and rise, 0.6 s, ease-out); nothing is on screen before it is spoken, and once it lands it stays still. Narration lines without an element add nothing new to the screen.',
    '- Use only the kit\'s helpers (card and callout among them), colours (NAVY, CARD, CARD2, TEXT, MUTED, DIM, GOLD, GOLD_SOFT) and fonts: font(weight, size) for DM Sans, font(\'Regular\', size, True) for DM Serif Display titles. Gold is for accents, lines, ticks, kickers and key figures, never for small body text. header(f, t, kicker, heading) on every scene except the title card.',
    '- Show every kicker, heading, subheading and element text exactly as written in script.json, and nothing more. Keep 120 px side margins, titles at least 56 px, body text at least 26 px, and give text room: nothing touches an edge or overlaps.',
    '- The quick-check scene shows the question large in a gold-edged panel, and the answer appears with its cue (the kit leaves a three-second pause just before it).',
    '- An example of the drawing style, from a proven lesson (do not copy it; draw for THIS lesson):',
    '=====BEGIN example-scenes.py=====',
    VIDEO_KIT_EXAMPLE.trimEnd(),
    '=====END example-scenes.py=====',
    '',
    'STEP 4 — CHECK BEFORE RENDERING',
    `- For every scene 0 to ${n}, draw its busiest frame (python3 abkit.py preview script.json <scene> <its length minus 0.6> <file>.png), look at it, and fix any overflow, overlap, clipping or hard-to-read text. Then look at the frames once more side by side: the scenes should feel varied, calm and of one family.`,
    '',
    'STEP 5 — RENDER',
    `- python3 abkit.py render script.json → ${stem}.mp4 (1920x1080, 30 fps, H.264, AAC 48 kHz, -14 LUFS), ${stem}.srt and ${stem}-chapters.txt.`,
    `- python3 abkit.py thumbnail script.json → ${stem}-thumbnail.png (1280x720; abcover.py draws the whole cover from the words "${output.script.thumbnailText}" and the subject of the film). Look at it: every word is whole and touches nothing. Do not redraw it.`,
    '',
    'STEP 6 — QUALITY CHECKS (do every one and report each result to me)',
    '1. Take frames at several spoken moments in every scene and confirm each element is on screen as its line is spoken, and not before.',
    '2. Confirm the length, 1920x1080, 30 fps, and the loudness (-14 LUFS within 0.5 LU, true peak no higher than -1.5 dB).',
    '3. Check the captions: every line present, in order, in time; and the chapters: the first at 0:00, in order, each at least 10 seconds long.',
    '4. Tell me plainly that you cannot listen to audio. Ask me to listen to the whole video once and tell you any word that is said wrongly, with its time, so that only that beat is recorded again.',
    '',
    'STEP 7 — THE UPLOAD PACK',
    `Write ${stem}-upload-pack.txt exactly like this, with the chapter lines copied from ${stem}-chapters.txt:`,
    'YOUTUBE TITLE',
    output.title,
    '',
    'YOUTUBE DESCRIPTION',
    output.script.description,
    '',
    'Chapters:',
    `<the lines of ${stem}-chapters.txt>`,
    '',
    readLine(note, 'youtube'),
    '',
    note.lesson ? LESSON_LINE.video : HONEST_LINE.video,
    '',
    'YOUTUBE TAGS',
    output.script.tags.join(', '),
    '',
    'PODCAST EPISODE TITLE',
    output.title,
    '',
    'PODCAST SHOW NOTES',
    output.script.description,
    '',
    readLine(note, 'podcast'),
    '',
    note.lesson ? LESSON_LINE.episode : HONEST_LINE.podcast,
    '',
    `DELIVERABLES: give me ${stem}.mp4, ${stem}.srt, ${stem}-thumbnail.png and ${stem}-upload-pack.txt.`,
    '',
    '=====BEGIN script.json=====',
    kitScript(output, series, note.lesson !== undefined && note.lesson !== null),
    '=====END script.json=====',
    '',
    '=====BEGIN abkit.py=====',
    VIDEO_KIT_PY.trimEnd(),
    '=====END abkit.py=====',
    '',
    '=====BEGIN abcover.py=====',
    COVER_KIT_PY.trimEnd(),
    '=====END abcover.py=====',
  ].join('\n')
}

/** What the screen shows of a checked script (data only, never HTML). */
export interface VideoPreview {
  title: string
  thumbnailText: string
  description: string
  tags: string[]
  minutes: number
  scenes: ScriptScene[]
}

export function videoPreview(output: ScriptOutput): VideoPreview {
  return {
    title: output.title,
    thumbnailText: output.script.thumbnailText,
    description: output.script.description,
    tags: output.script.tags.slice(),
    minutes: aboutMinutes(output.script.scenes),
    scenes: output.script.scenes,
  }
}

/** A conversation runs at about 160 words a minute, its short pauses and the closing words included (measured on the first episode, C4). */
const EPISODE_WORDS_PER_MINUTE = 160
/** The same view for an episode: each part stands as a scene whose lines name who speaks. */
export function episodePreview(output: EpisodeOutput): VideoPreview {
  const { description, tags, parts } = output.episode
  const words = parts.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.text.trim().split(/\s+/).length, 0), 0)
  return { title: output.title, thumbnailText: '', description, tags: tags.slice(), minutes: Math.max(0.5, Math.round((words / EPISODE_WORDS_PER_MINUTE) * 2) / 2),
    scenes: parts.map((p, i) => ({ id: i + 1, purpose: 'conversation', layout: WORDING.episodePart, kicker: '', heading: p.title, subheading: '', elements: [], narration: p.lines.map(l => `${l.who === 'host' ? WORDING.host : WORDING.guest}: ${l.text}`) })) }
}
