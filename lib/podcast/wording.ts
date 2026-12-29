// What the podcast says (release C4): its public pages, its feed and the team's desk. Nothing here praises, promises or advises.
import { NOTES_AT_MOST, SOUND_MOST_MB, TRANSCRIPT_LEAST } from './episode'

/** Where the podcast can be heard beside this site; an entry is added when the owner's listing there is open. */
export const PLACES: readonly { name: string; address: string }[] = []

export const PODCAST_WORDING = {
  hub: 'Podcast',
  eyebrow: 'Podcast',
  show: 'Accounting Body',
  intro: 'Accounting and finance, explained for the ear. Each episode is written from a free study note on this site.',
  episode: 'Episode',
  published: (day: string) => `Published ${day}`,
  length: (clock: string) => `Length ${clock}`,
  player: (title: string) => `Play the episode: ${title}`,
  file: (mb: string) => `Open the sound file (MP3, ${mb} MB)`,
  playerNote: 'The sound is loaded only when you press play. It comes from our own store at Cloudflare.',
  about: 'About this episode',
  transcript: 'Transcript',
  more: 'More episodes',
  ownApp: 'Listen in your own app',
  ownAppHelp: 'Choose “Add a show by URL” (or by address) in your podcast app and paste this:',
  none: 'No episode is published here at the moment.',
} as const

export const DESK_WORDING = {
  title: 'Your podcast',
  help: 'The episodes that stand on the site and in the podcast feed, the newest first. Spotify, YouTube and other apps read the feed by themselves, usually within a few hours.',
  off: 'The podcast’s own store is not connected yet, so an episode cannot be published from here. Until then, download the sound file above.',
  none: 'No episode is published yet. Make one above, listen to it, then press “Publish as a podcast episode”.',
  feedOld: 'The feed that apps read does not hold what stands here. Press “Write the feed again”.', feedUnread: 'The feed that apps read could not be looked at just now. Press “Read again” in a few minutes.', feedAgain: 'Write the feed again', feedDone: 'The feed is written again.',
  feedNotWritten: 'Our store did not take the feed. Apps still see the feed as it was before. Try again.',
  feed: 'The address of the feed', copyFeed: 'Copy the address of the feed', copied: 'Copied.', copyFailed: 'Copying did not work. Select the address and copy it by hand.',
  newTab: '(opens in a new tab)',
  open: 'Publish as a podcast episode', close: 'Close without publishing', closeSaved: 'Close', reading: 'Reading the texts of this episode…',
  titleLabel: 'Title', titleHelp: '3 to 120 characters. The address of the episode is made from it and stays.',
  notesLabel: 'Show notes', notesHelp: `What the episode is about, its chapters, and the link to the study note. At most about ${NOTES_AT_MOST.toLocaleString('en-GB')} characters. An empty line starts a new paragraph.`,
  transcriptLabel: 'Transcript', transcriptHelp: 'Every spoken word, for people who read instead of listen. It is shown on the page of the episode.',
  publish: 'Publish the episode', ask: 'Publish this episode now? It appears on the site within a minute, and in podcast apps when they next read the feed. Listen to it whole first.', yes: 'Yes, publish it', stay: 'Not yet',
  publishing: 'Publishing. The sound file goes to our store first; this can take a minute.',
  done: (title: string) => `“${title}” is published. The site shows it within a minute.`,
  edit: 'Edit the texts', save: 'Save the texts', saved: 'The texts are saved. Apps show them when they next read the feed.',
  takeOff: 'Take this episode off', takeOffAsk: (title: string) => `Take “${title}” off the site and out of the feed? Its sound file is deleted from our store. An app may keep a copy that somebody has already downloaded. The video maker still has the file: it can be published again under another title.`, takeOffYes: 'Yes, take it off',
  takenOff: 'The episode is taken off. It leaves the site within a minute and the feed within a few minutes. Its sound file is deleted; a copy on the way may be heard for one more hour.',
  leftFile: 'The episode is taken off and leaves the site and the feed within a few minutes. But its sound file could not be deleted from our store. Press “Delete its sound file” to try again.',
  deleteFile: 'Delete its sound file', offState: 'Taken off. Its sound file still stands in our store.',
  outOfDate: 'The study note was changed after this episode was published. Listen to it again: is it still right?',
  changedAgain: 'The study note was changed again after this list was read. Press “Read again”, look at the note, and then say whether the episode is still right. Nothing was changed.',
  stillRight: 'Still right', confirmed: 'Noted: the episode still says what the note says.',
  read: 'Read again', readHelp: 'The list could not be read just now, so what stands here may be old. Press “Read again”.',
  // What the server answers
  somethingWrong: 'Something went wrong. It is not known whether anything was changed: press “Read again” before you go on.',
  badTitle: 'The title needs 3 to 120 characters, with letters in it. Nothing was published.',
  badNotes: `The show notes need 40 to about ${NOTES_AT_MOST.toLocaleString('en-GB')} characters (a curly quotation mark counts as three), and no signs < or >. Nothing was saved.`,
  badTranscript: `The transcript is missing or shorter than ${TRANSCRIPT_LEAST} characters, or holds the signs < or >. Nothing was saved.`,
  sameTitle: 'An episode with this address stands already, or stood here before. Change the title. Nothing was published.',
  noFile: 'The video maker does not have this sound file any more. Nothing was published.',
  notSound: `This is not a complete MP3 file, or it is larger than ${SOUND_MOST_MB} MB. Nothing was published.`,
  notStored: 'Our store did not take the sound file. Nothing was published. Try again. If it happens again, the password for our sound store may have expired.',
  notReached: 'The sound file was stored, but nobody can open it yet, so nothing was published. Try again in a few minutes. If it happens again, look in Cloudflare whether media.accountingbody.com is connected to the store.',
  gone: 'This episode has changed since you opened this page. Press “Read again”.',
} as const
