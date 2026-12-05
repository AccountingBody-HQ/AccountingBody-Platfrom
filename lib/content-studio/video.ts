// The "Video and podcast" tab (MV-1, D419). A published study note becomes a
// lesson script (written by the engine, checked by the gate); the checked
// script then fills the FIXED production prompt below, which the owner pastes
// into a Claude chat with a workspace. That chat renders the MP4 and the
// upload pack. The site never renders video and stores nothing here.
import { isIsoDate } from '@/lib/content-engine/brief'
import { LEVEL_IDS, VIDEO_LENGTHS, VIDEO_LENGTH_IDS, validateBrief } from '@/lib/content-engine'
import type { Brief, LevelId, ScriptOutput, ScriptScene, VideoLength } from '@/lib/content-engine'
import { resolveArticlePath } from '@/lib/article-path'
import { eticpaOf, needsValidAsAt, subjectOf, topicOf } from './brief'
import type { StudyNote } from './note'
import { WORDING } from './wording'

type Made<T> = ({ ok: true } & T) | { ok: false; message: string }

/** The Kokoro voices offered for the pilot (D419 (6): the owner picks by ear). */
export const VIDEO_VOICE_IDS = ['bf_emma', 'bm_george', 'af_heart'] as const
export type VideoVoice = (typeof VIDEO_VOICE_IDS)[number]

export interface VideoChoices { level: LevelId; videoLength: VideoLength; validAsAt?: string }

const SITE = 'https://accountingbody.com'
/** About 150 spoken words a minute, plus the pauses of the fixed timing standard. */
const WORDS_PER_MINUTE = 150
const LEAD_IN_S = 0.7
const GAP_S = 0.45
const TAIL_S = 1.4
/** The thinking pause before the answer in the quick check (D427). */
const CHECK_PAUSE_S = 3
/** The end card the site adds: its narration and two seconds more. */
const END_CARD_S = 9

/** The fixed end card (MV-1): its text and narration are the same in every video. */
export const END_CARD = {
  site: 'accountingbody.com',
  line: 'Free study notes and practice questions on this topic',
  narration: 'That is the end of this lesson. The full study note, with free practice questions, is on accounting body dot com.',
  chapter: 'Where to learn more',
} as const

/** The honest line in every description and show notes (D419). */
export const HONEST_LINE = {
  video: 'This lesson is narrated by an AI voice. It is written from an Accounting Body study note reviewed by a qualified accountant.',
  podcast: 'This episode is narrated by an AI voice. It is written from an Accounting Body study note reviewed by a qualified accountant.',
} as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The owner's choices from a request body, or null. */
export function parseVideoChoices(body: unknown): VideoChoices | null {
  if (!isRecord(body)) return null
  const { level, videoLength, validAsAt } = body
  if (typeof level !== 'string' || !(LEVEL_IDS as readonly string[]).includes(level)) return null
  if (typeof videoLength !== 'string' || !(VIDEO_LENGTH_IDS as readonly string[]).includes(videoLength)) return null
  if (validAsAt !== undefined && typeof validAsAt !== 'string') return null
  return { level: level as LevelId, videoLength: videoLength as VideoLength, ...(validAsAt !== undefined ? { validAsAt } : {}) }
}

/** A voice id from a request body, or null. */
export function parseVoice(value: unknown): VideoVoice | null {
  return typeof value === 'string' && (VIDEO_VOICE_IDS as readonly string[]).includes(value) ? (value as VideoVoice) : null
}

/**
 * The engine's brief: a lesson script on the note's own topic, subject and
 * module, written from the note itself. EthioTax notes are parked (owner,
 * D419: EthioTax video and Amharic wait until he says so).
 */
export function videoBrief(note: StudyNote, choices: VideoChoices): Made<{ brief: Brief }> {
  if (note.home !== 'accountingbody.com') return { ok: false, message: WORDING.videoEthioTaxParked }
  const topic = topicOf(note.title)
  const eticpa = eticpaOf(note)
  const brief: Brief = {
    contentType: 'lesson-script',
    topic,
    level: choices.level,
    subject: subjectOf(note),
    jurisdiction: note.eticpaLevel && note.eticpaModule ? 'ethiopia' : 'uk-ifrs',
    ...(eticpa ? { eticpa } : {}),
    source: { contentId: note.contentId, title: topic, slug: note.slug, html: note.html },
    videoLength: choices.videoLength,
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

/** The note's page on its home site, with a tag naming where the visit came from (D423). */
export function taggedLink(note: Pick<StudyNote, 'slug' | 'category' | 'contentId'>, outlet: 'youtube' | 'podcast'): string {
  const path = resolveArticlePath({ slug: note.slug, category: note.category })
  const tag = outlet === 'youtube' ? 'utm_source=youtube&utm_medium=video' : 'utm_source=podcast&utm_medium=audio'
  return `${SITE}${path}?${tag}&utm_campaign=${encodeURIComponent(note.contentId.toLowerCase())}`
}

/** A file name from the title: lower-case words joined by hyphens. */
export function fileStemOf(title: string): string {
  const stem = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '')
  return stem || 'lesson'
}

function sceneText(scene: ScriptScene, total: number): string {
  const lines = [
    `Scene ${scene.id} of ${total} — ${scene.purpose} — layout: ${scene.layout}`,
    `  Kicker: ${scene.kicker.trim() || '(none)'}`,
    `  Heading: ${scene.heading}`,
    `  Subheading: ${scene.subheading.trim() || '(none)'}`,
    '  Elements (cue: type — title — text):',
    ...(scene.elements.length ? scene.elements.map(e => `    ${e.cue}: ${e.type} — ${e.title.trim() || '(none)'} — ${e.text.trim() || '(none)'}`) : ['    (none)']),
    '  Narration (one line per cue; line 0 with the heading):',
    ...scene.narration.map((line, k) => `    [${k}] ${line}`),
  ]
  return lines.join('\n')
}

/**
 * The production prompt: the fixed standard, filled from a checked script.
 * Every fixed line is the same in every video, so every video meets the same
 * standard (owner note §5, with the D419 changes: the sites' real brand,
 * audio first, the podcast outlet, the honest line and tagged links).
 */
export function productionPrompt(output: ScriptOutput, note: Pick<StudyNote, 'title' | 'slug' | 'category' | 'contentId'>, voice: VideoVoice, videoLength: VideoLength): string {
  const scenes = output.script.scenes
  const n = scenes.length
  const length = VIDEO_LENGTHS[videoLength]
  const stem = fileStemOf(output.title)
  const voiceLabel = WORDING.videoVoiceOptions.find(v => v.id === voice)?.label ?? voice
  const youtube = taggedLink(note, 'youtube')
  const podcast = taggedLink(note, 'podcast')
  const notePage = `${SITE}${resolveArticlePath({ slug: note.slug, category: note.category })}`

  const chapters = [...scenes.map(s => `[time] ${s.heading}`), `[time] ${END_CARD.chapter}`]

  return [
    'You are producing one professional educational video for Accounting Body (accountingbody.com), a free accounting and finance learning platform. The same video is also published as a podcast episode, and its sound alone goes to podcast apps, so the narration must work with no picture. The result must look and sound like a calm, studio-made lesson for accounting students and professionals.',
    '',
    'THE LESSON',
    `Title: ${output.title}`,
    `Written from the published study note "${note.title}": ${notePage}`,
    `Length: about ${length.minutes.min} to ${length.minutes.max} minutes. ${n} scenes, then the fixed end card.`,
    `Voice: ${voiceLabel}.`,
    '',
    'DELIVERABLES (make all four, then give me each file)',
    `1. The video: "${stem}.mp4".`,
    `2. The captions: "${stem}.srt", made from the narration lines and their real timings (the end card included).`,
    `3. The thumbnail: "${stem}-thumbnail.png", 1280x720, showing "${output.script.thumbnailText}" large in DM Serif Display, white on navy, with the logo and a gold accent line.`,
    `4. The upload pack: "${stem}-upload-pack.txt", written exactly as in UPLOAD PACK below, with only the chapter times filled in from the real render.`,
    '',
    'FIXED PRODUCTION STANDARD (do not change any of it)',
    '- Video: 1920x1080, 30 fps, H.264 (libx264), CRF 18, yuv420p, +faststart.',
    '- Draw every frame at twice the size (3840x2160) and scale it down, for clean edges. Encode each scene to its own file, join the scenes with the concat demuxer (-c copy), then add the narration track.',
    '- Audio: AAC 192 kbps, 48 kHz, loudness -14 LUFS integrated, true peak -1.5 dB.',
    `- Voice: Kokoro TTS through kokoro-onnx, with the model files from the GitHub release "model-files-v1.0" of thewh1teagle/kokoro-onnx, voice "${voice}". Record each narration line as its own clip and trim the silence. Time each scene as: ${LEAD_IN_S} s lead-in, then each line with a ${GAP_S} s gap between lines, then a ${TAIL_S} s tail. Take every animation start from the real clip lengths.`,
    '- Speak exactly the narration lines given, in order. Do not add, drop or reword anything.',
    '- No music and no sound effects.',
    '',
    'BRAND (the sites\' real look; use no other colours, fonts or logo)',
    '- Background navy #0C1A3D. Text white #FFFFFF. Accent gold #C9982A, for lines, numbers, ticks, highlights and the kicker only, never for small body text. Cards are a slightly lighter navy panel with a thin white or gold border. Off-white #F8F7F4 only for a panel with navy text.',
    '- Headings in DM Serif Display; every other text in DM Sans. Take both from the site\'s public code: github.com/AccountingBody-HQ/AccountingBody-Platfrom, folder app/_fonts (dm-serif-display-latin-400-normal.woff2 and dm-sans-latin-opsz-normal.woff2, with their licence files); convert them to TTF for drawing if you need to (fontTools). If you cannot get them, stop and tell me; never use another font.',
    '- Logo, top-left of every scene: the Accounting Body mark in white — on a 20 by 20 grid, a bar 9 wide and 20 tall on the left, and two squares 9 by 9 stacked on the right (at x 11, y 0 and y 11) — followed by "Accounting Body®" in DM Sans semibold, white. The scene counter "n / N" top-right, in DM Sans, white at 70%.',
    '- Every text must be easy to read: at least 4.5 to 1 contrast against its background.',
    '',
    'MOTION AND LAYOUT',
    '- The heading appears with narration line 0. Each element fades and slides in (ease-out, about 0.6 s) exactly when its narration line starts. Each scene ends with a 0.4 s fade. Calm, clean and professional: no flashy effects.',
    '- Draw each layout as its name says: title_card (kicker, a large heading, the subheading); definition_diagram (nodes joined by arrows); card_grid (cards in a grid); two_column_compare and pros_cons (two columns side by side); numbered_process (numbered steps joined by a line); checklist (lines with gold ticks); worked_example (steps in boxes, with the figures large and clear); quick_check (the question large in a gold-edged callout; the answer card appears with line 2).',
    `- In the quick_check scene, leave a ${CHECK_PAUSE_S} s pause after line 1, before line 2, so the listener can answer in their head; the question stays on screen during the pause.`,
    '- Show every on-screen text exactly as given, and nothing more. Do not add facts, figures or words.',
    '',
    `THE END CARD (after scene ${n}; fixed, use exactly this)`,
    `- The logo large in the centre, "${END_CARD.site}" below it in gold, and under that, in white: "${END_CARD.line}".`,
    `- Narration: "${END_CARD.narration}"`,
    '- It stays on screen for its narration plus 2 seconds.',
    '',
    'QUALITY CHECKS (do every one and report each result to me)',
    '1. Before the full render: draw the busiest frame of every scene at full size, look at it, and fix any overflow, overlap, clipping or hard-to-read text.',
    '2. After the render: take frames at several spoken moments in every scene and confirm the right element is on screen as its line is spoken. Confirm the total length, 1920x1080, 30 fps, and the loudness (-14 LUFS, within 1 LU, true peak no higher than -1.5 dB).',
    '3. Check the captions against the narration: every line present, in order, with timings inside the video.',
    '4. Check the chapters: the first at 0:00, in order, each at least 10 seconds long.',
    '5. Tell me plainly that you cannot listen to audio. Ask me to listen to the whole video once and tell you any word that is said wrongly, with its time, so that only that line is recorded again.',
    '',
    'SCENES',
    scenes.map(s => sceneText(s, n)).join('\n\n'),
    '',
    'UPLOAD PACK (write the file exactly like this; replace each [time] with the real start time, m:ss)',
    'YOUTUBE TITLE',
    output.title,
    '',
    'YOUTUBE DESCRIPTION',
    output.script.description,
    '',
    'Chapters:',
    ...chapters,
    '',
    `Read the free study note: ${youtube}`,
    '',
    HONEST_LINE.video,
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
    `Read the free study note: ${podcast}`,
    '',
    HONEST_LINE.podcast,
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
