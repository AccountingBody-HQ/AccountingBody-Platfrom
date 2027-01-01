import { describe, expect, it } from 'vitest'
import { parseReviewerNotes } from '@/lib/content-engine'
import { REGISTRY_INVALID } from '@/lib/question-registry'
import { ETICPA_MODULE_OPTIONS, LAYOUT_NAMES, LEVEL_OPTIONS, NO_MODULE_LABEL, OWNER_OPTIONS, SUBJECT_OPTIONS, TYPE_OPTIONS, VIDEO_LENGTH_OPTIONS, VIDEO_VOICE_OPTIONS, WORDING } from './wording'
import { FILM_LAYOUTS } from '@/lib/content-engine/blueprints/film-script'
import { SCRIPT_LAYOUTS, VIDEO_LENGTH_IDS } from '@/lib/content-engine'
import { VIDEO_VOICE_IDS } from './video'

// The owner's approved texts (D379, D370, D384), copied here character for character; with them the adviser's own
// texts of the hub, which the owner sees after the release and has not approved one by one (D1037): toolsLabel,
// the two questions (leaveUnsaved, leaveStay, leaveGo, replaceUnsaved, replaceGo) and MH4's tabHolds, tabMessage,
// checkDropped and checkDroppedKept.
const PINNED: Record<string, string> = {
  menuLabel: 'Content Studio',
  // MH2 (the owner's yes of 26 Dec 2026, D1070): the menu line and the intro name courses.
  menuSub: 'Plan, make and check content and courses',
  pageTitle: 'Content Studio',
  tabCourses: 'Courses',
  tabNewsDesk: 'News desk',
  toolsLabel: 'Content Studio tools',
  leaveUnsaved: 'Leave this page? Anything here that you have not saved or published will be lost.',
  leaveStay: 'Stay on this page',
  leaveGo: 'Leave',
  replaceUnsaved: 'Open something else here? Anything on this page that you have not saved will be lost.',
  tabHolds: 'holds unsaved work',
  tabMessage: 'has a message',
  checkDropped: 'The choices changed, so the result made from the old ones was taken away.',
  checkDroppedKept: 'The choices changed, so the result made from the old ones was taken away. Your text in the paste box is kept: check it again.',
  replaceGo: 'Discard and continue',
  // D384 changed the intro when the notes tab came, E4b-2 when the explainer tab came (approved by picture)
  // MV-1 (D427, approved by picture): the intro names the video lessons too
  pageIntro: 'Make practice questions, study notes, guides, question explainers, video lessons and courses. Every output is checked before it is used.',
  tabPlan: 'Plan',
  tabMake: 'Make practice questions',
  planTitle: 'What to make next',
  // TD5: the shelf: work the adviser finished, ready for the owner to read.
  shelfTitle: 'Ready for you to read', shelfHelp: 'Your adviser wrote these and they passed the checks. Read one, then publish it or send it back with a line. Nobody else sees them until you publish.', shelfNone: 'Nothing is waiting for you here.',
  shelfUnread: 'The work that is ready for you could not be read just now.', shelfAgain: 'Try again',
  shelfRead: 'Read it', shelfClose: 'Close', shelfOpening: 'Opening it and checking it again…', shelfAgainst: 'It cannot be published as it stands. Send it back with a line.', shelfBack: 'Send it back', shelfBackLabel: 'What should be different? One or two lines.', shelfBackGo: 'Send it back now', shelfBackDone: 'It went back with your line. Your adviser reads it and writes it again.',
  shelfNotClosed: 'It is published. Its line here could not be closed just now: open it here again later and choose "It is on the site already".',
  // CW1
  shelfOnSite: 'It is on the site already: take it off this list',
  // CW2
  shelfOnSiteAsk: 'Only if you have seen it on the site. Its text here goes, and nothing on the site changes.', shelfOnSiteSure: 'Yes, I have seen it there: take it off', shelfSetFirst: 'A set of questions for this same note waits in this list too. Publish that set first, or send it back: it was written from the note as it stands today.',
  shelfNotReady: 'The Studio\'s check found something, so it was not laid on the shelf.', shelfNoTitle: 'The title is missing or too long.', shelfThere: 'A piece of work of this kind and title is waiting already.', shelfFull: 'Thirty pieces of work are waiting already.', shelfGone: 'This piece of work is no longer waiting. Load the page again.', shelfLineNeeded: 'Say in a line what should be different (3 to 500 characters).',
  waitingTitle: 'Courses, news and videos: the next step of each', waitingHelp: 'What is in the making now. Nothing here goes out by itself.', waitingNone: 'Nothing is in the making.', waitingOpen: 'Open',
  emptySubjectsTitle: 'Empty mock-exam subjects',
  emptySubjectsHelp: 'These subjects have no practice questions yet. Each needs 50 questions before its mock exam opens.',
  makeQuestions: 'Make questions',
  showMore: 'Show 10 more',
  planFailed: 'Could not read the plan. Please try again.',
  noteBoxTitle: 'Study note',
  sourceBoxTitle: 'Study note or course lesson',
  noteHelp: "Type the study note's ID (AB-ART-…), its address, or a few words of its title. The questions are written from this note and linked to it.",
  findNote: 'Find note',
  notFound: 'No published study note has that ID.',
  count10: '10 questions',
  count20: '20 questions (two steps)',
  // D397 (shown to the owner by picture)
  count25: '25 questions (three steps)',
  levelLabel: 'Level',
  levelHelp: 'Sets the depth. It is never named in the questions.',
  validAsAtLabel: 'Valid as at',
  validAsAtHelp: 'Tax rules change. The questions are written as at this date.',
  copyPrompt: 'Copy prompt',
  copyHelp: 'Free. Paste it into any AI (Claude, ChatGPT, Gemini…), then paste the output below.',
  generateHere: 'Generate here',
  aiFailed: 'The AI gave no answer that could be used, or did not answer in time. Nothing was saved. The provider may still have charged for the request. Please try again.',
  aiCutOff: 'The AI ran out of room before the end of its answer, so none of it was used and nothing was saved. This request was paid for, and another try is paid for too. You can also use another AI.',
  aiNoKey: 'The platform’s AI is not set up on this site: its key is missing. Nothing was asked and nothing was spent, and trying again will not help.',
  // D398 (the owner's own wording): "output" replaces "answer" for what the AI writes
  pasteLabel: "Paste the AI's output here",
  checkAnswer: 'Check the output',
  ready: 'Ready to publish',
  notReady: 'Not ready: fix the problems below, then check again.',
  notCheckedTitle: 'Not checked',
  secondOpinion: 'Ask for a second opinion',
  checkerNothing: 'The checker found nothing to change.',
  previewTitle: 'Preview',
  correctAnswer: 'Correct answer',
  publish: 'Publish',
  // The notes tab (D384, approved by picture)
  tabNotes: 'Make notes and guides',
  whatToMake: 'What to make',
  typeLabel: 'Type',
  topicLabel: 'Topic',
  topicHelp: 'What the note is about, in a few words.',
  subjectLabel: 'Subject',
  subjectHelp: 'Sets where the note appears on the study pages.',
  noteLevelHelp: 'Sets the depth. It is never named in the note.',
  moduleLabel: 'ETICPA module (optional)',
  moduleNone: 'None',
  // LE-1 (D566): an added qualification follows its own market (QF-4c jurisdictionOf).
  moduleHelp: 'For ETICPA levels: the module the note belongs to. ETICPA notes follow Ethiopian rules; a qualification added in Admin › Subjects follows its own market (US CPA: US GAAP); all others follow UK and IFRS rules.',
  sourceLabel: 'Based on a study note (optional)',
  sourceHelp: "Type a study note's ID, its address, or a few words of its title, then Find. Leave it empty to write from the topic.",
  titleLabel: 'Title',
  whereLabel: 'Where it goes',
  previewPage: 'Preview the page',
  openPage: 'Open the page',
}

const NEW: Record<string, string> = {
  // C6, D2: films from published texts (the adviser's own words, D1037).
  videoFrom: 'What do you want to make?',
  filmKindLabel: 'Which film',
  filmTopicLabel: 'What the documentary is about',
  filmTopicHelp: 'One sentence, best as a question. Example: why a company can make a profit and still run out of cash.',
  filmTextsLabel: 'The texts it is made from',
  filmRoundLabel: 'The news items it tells', filmRoundHelp: 'Choose two to eight. Every one of them is told, the weightiest first.',
  filmTextsHelp: 'The film may tell only what these texts say. Choose up to eight: study notes, news items, or both. Together they need about 1,300 words.',
  filmNoteLabel: 'Add a study note',
  filmNoteHelp: 'Its ID (AB-ART-…), its address, or a few words of its title.',
  filmAdd: 'Add',
  filmNewsLabel: 'Add a news item',
  filmNewsPick: 'Choose a news item',
  filmNewsOne: 'The news item',
  filmNewsNone: 'No news item is published on Accounting Body yet. The News desk makes them.',
  filmNewsLoading: 'Reading the news items…',
  filmChosen: 'Chosen',
  filmRemoveShort: 'Take off',
  filmAlready: 'This text is chosen already.',
  filmFull: 'Eight texts are the most.',
  filmNotRead: 'The texts could not be read just now. Nothing was lost: try again.',
  tryAgain: 'Try again', promptNotRead: 'The prompt could not be made just now. Nothing was lost.', countLabel: 'How many questions', notesModeLabel: 'New note or upgrade', sourcePressFind: 'Press Find and choose the note, or clear the box to write from the topic.',
  socialBoxLabel: 'Study note or practice set', socialLinkedInCopied: 'Copied. LinkedIn opens in a new tab: paste it there.', socialNoText: 'There is no text to post.',
  socialPostUnsure: 'Facebook gave no answer, so it is not known whether this was posted. Your text is still here. Look at the Facebook page before you press Post again.',
  socialPostedPerhaps: 'Nothing was posted now: this same text was sent to Facebook within the last day and no answer came. Look at the Facebook page. If the post is not there, change a word and post it again.',
  socialRecordDown: 'Our own record of posts did not answer, so nothing was posted. Try again in a moment.',
  socialPostedAlready: 'Nothing was posted: this same text was posted already within the last day. Change it if you want to post again.',
  socialNoKey: 'Facebook is not connected to this site: its key is missing. Nothing was posted, and trying again will not help.',
  socialNotFound: 'Nothing published has that ID. A post would lead to a page that visitors cannot open.', socialNotRead: 'That note or set could not be read just now. Nothing was made. Try again.',
  filmNeedsAnalysis: 'An analysis film is made from a news analysis. Choose one, or make the short news film.',
  filmTextsUnfit: 'A film cannot be made from these texts as they are. Try other texts, or fewer of them.',
  filmQuestionLabel: 'The question of the film',
  filmOurReading: 'Our reading',
  filmSource: 'Source',
  filmReady: 'Ready: choose a voice and give it to the video maker below.',
  filmEnd: 'The site adds the end card.',
  filmOrdered: 'The video maker has it. A news film takes about ten minutes. A documentary in one of the warmest voices takes a few hours. It then stands under “Your videos”.',
  validAsAtNeeded: "Please enter the 'Valid as at' date.",
  pasteFirst: "Paste the AI's output first.",
  notPublishable: 'The output passed the checks but could not be made ready to publish.',
  reviewNoJson: 'The second opinion has no JSON.',
  reviewBadShape: 'The second opinion is not in the expected shape.',
  noteWhere: 'Where:',
  noteProblem: 'Problem:',
  noteSuggestion: 'Suggestion:',
  copied: 'Copied',
  copyFailed: 'Could not copy. Select the text and copy it.',
  finding: 'Finding…',
  checking: 'Checking…',
  publishing: 'Publishing…',
  somethingWrong: 'Something went wrong. Nothing was saved. Please try again.',
  publishUnsure: 'No answer came, so it is not known whether this was published. Your work is still here. Look for it on the Articles or Questions page before you press Publish again.',
  stepGenerateReview: 'Asking for a second opinion…',
  // E3 (shown to the owner with the E3a brief)
  topicNeeded: 'Please type a topic of 3 to 120 characters.',
  titleTaken: 'A note with this title already exists. Change the title in the output, then check again.',
  // E3b (shown to the owner at the E3b checkpoint)
  guideSubjectHelp: 'A guide is always written for its own subject.',
  noteDateHelp: 'Tax rules change. The note is written as at this date.',
  writingNote: 'Writing the note…',
  hidePreview: 'Hide the preview',
  // D395 (shown to the owner by picture)
  ownerLabel: 'Canonical owner',
  ownerChoose: 'Choose the owner',
  ownerHelp: "The site Google treats as this page's home. Both sites still show it.",
  ownerNeeded: 'Choose the canonical owner before you publish.',
  // E4b-1 (D401; shown to the owner with the E4b-1 pictures)
  questionNotFound: 'No published practice question has that ID.',
  explainerNotSuitable: 'This question cannot be explained here: it needs four options and a correct answer.',
  explainerNoNote: 'This question cannot be explained yet: its practice set has no published study note.',
  explainerExists: 'This question already has an explainer.',
  explainerTitleTaken: 'Another explainer in this set has this title. Change the title in the output, then check again.',
  // E4b-2 (D401; shown to the owner by picture)
  tabExplain: 'Explain a question',
  setBoxTitle: 'Practice set',
  setHelp: "Type the practice set's ID (AB-QZ-…), its address, or a few words of its title.",
  findSet: 'Find set',
  setNotFound: 'No published practice set matches that.',
  questionsTitle: 'Questions in this set',
  questionsHelp: 'Choose a question to explain. Each question can have one explainer, on its own page.',
  explained: 'Explained',
  openExplainer: 'Open its page',
  notSuitable: 'Cannot be explained (needs four options)',
  explainThis: 'Explain',
  explainerLevelHelp: 'Sets the depth. It is never named in the explainer.',
  explainerDateHelp: 'Tax rules change. The explainer is written as at this date.',
  writingExplainer: 'Writing the explainer…',
  pageQuestionLabel: 'The question',
  pageCorrectMark: '✓ correct answer',
  // D410 (shown to the owner by picture)
  notesModeNew: 'Make a new note',
  notesModeUpgrade: 'Upgrade an existing note',
  upgradeHelp: "Type the study note's ID (AB-ART-…), its address, or a few words of its title. It is rewritten in the new format from its own text. Its title, address and practice set stay the same.",
  titleKept: 'Title (kept)',
  upgradeWriting: 'Rewriting the note…',
  publishUpgrade: 'Publish the upgrade',
  upgradeChanged: 'This note changed while you were working. Nothing was changed. Find the note again, then check the output again.',
  // E5-1 (D414): Social posting, moved from the old Studio page with its texts unchanged
  tabSocial: 'Social posting',
  socialHelp: 'Enter an Article ID or Question Set ID to generate and publish a post. Not sure of the ID? Type a few words of the title and press Find.',
  socialIdPlaceholder: 'AB-ART-02017, AB-QZ-00181 or title words',
  socialIdInvalid: 'Enter a valid Article ID (AB-ART-XXXXX) or Question Set ID (AB-QZ-XXXXX)',
  socialIdHint: 'Article IDs start with AB-ART- · Question Set IDs start with AB-QZ-',
  socialFacebookMark: 'f',
  socialFacebookTitle: 'Facebook — Accounting Body',
  socialArticlePost: 'Article post',
  socialQuestionsPost: 'Practice Questions post',
  socialIncludeLink: 'Include link in post',
  socialIncludeLinkHelp: 'Turn off if Facebook is suppressing your post. Post without link, then add the URL in the first comment.',
  socialGenerate: 'Generate Post',
  socialGenerating: 'Generating…',
  socialPost: 'Post to Facebook',
  socialPosting: 'Posting…',
  socialRegenerate: 'Regenerate',
  socialLinkReminder: 'Remember to add the article link as the first comment on this post.',
  socialViewOnFacebook: 'View on Facebook',
  socialPostAnother: 'Post another',
  socialLinkedInMark: 'in',
  socialLinkedInTitle: 'LinkedIn',
  socialLinkedInBadge: 'Company page needed',
  socialLinkedInHelp: 'Create a LinkedIn Company Page to enable direct posting. Until then, copy the caption and post manually.',
  socialCopyLinkedIn: 'Copy caption + Open LinkedIn',
  socialLinkedInWait: 'Generate a post first — the caption will be available here.',
  // D417: the one shortening step
  shortening: 'The answer was too long. Asking the AI once to shorten it…',
  shortened: "The AI's first answer was too long, so the site asked it once to shorten it. This is the shortened answer.",
  shortenFailed: 'The AI could not shorten the answer. The first answer is shown below; you can generate again.',
  nothingToShorten: 'Only an answer whose one problem is its length can be shortened.',
  // ET-1 (shown to the owner by picture)
  eticpaGapsTitle: 'ETICPA modules with no study notes yet',
  eticpaGapsHelp: 'Make a note opens the notes tab with the level, module and subject filled in. You still choose the home site (EthioTax for Ethiopia-specific content).',
  makeNoteHere: 'Make a note',
  eticpaCpaWaits: 'CPA: waits for the full CPA syllabus.',
  // MV-1 (D427, approved by picture)
  tabVideo: 'Video and podcast',
  videoHelp: "Type a study note's ID (AB-ART-…), its address, or a few words of its title; or the address or the title of a lesson of a published course. Everything is written from this one text only: a lesson (its sound is a podcast too), a short for phones, or a podcast episode of two voices.",
  videoEthioTaxParked: 'Videos for EthioTax notes are not made yet. Choose an Accounting Body note.',
  videoLengthLabel: 'What to make',
  videoLengthHelp: 'A lesson video in three lengths, a short that shows its spoken words, or a conversation for the podcast, with no picture.',
  videoLevelHelp: 'Sets the depth. It is never named in the lesson.',
  videoDateHelp: 'Tax rules change. The script is written as at this date.',
  writingScript: 'Writing the script…',
  scriptReady: 'Ready: choose a voice and take the file for the video maker below.',
  videoTitleLabel: 'Video and episode title',
  thumbnailLabel: 'Thumbnail text',
  descriptionLabel: 'Description',
  tagsLabel: 'Tags',
  showScript: 'Show the script',
  hideScript: 'Hide the script',
  narrationLabel: 'Narration',
  endCardNote: 'The site adds the same end card to every video: accountingbody.com · Free study notes and practice questions on this topic.',
  endCardUpright: 'The site adds the same end card to every short: accountingbody.com · The full study note is free.',
  endCardEpisode: 'The site adds the same closing words to every episode: where the text comes from, and accountingbody.com.',
  episodePart: 'Conversation',
  host: 'Host',
  guest: 'Guest',
  voiceHelpEpisode: 'The host’s voice. The guest gets another one by itself.',
  makerTitle: 'Make the video',
  makerHelp: 'This one file holds all that the video maker needs: the script, the voice and the texts to paste. The maker records the voice, listens to every line, draws and checks every scene (an episode has none), and writes the captions and the texts by itself.',
  makerFile: 'Download the file for the video maker', makerSaved: 'Your browser is saving the file: look in your downloads before you leave this page.',
  orderNow: 'Make it now', ordering: 'Sending it to the video maker…', ordered: 'The video maker has it. A lesson takes about ten minutes, a short or an episode less; it then stands under “Your videos”.',
  lineTitle: 'Your videos', lineHelp: 'What the video maker made, the newest first. Watch each one, or listen to it, once from start to end before it goes anywhere.',
  lineRefresh: 'Look again', lineNone: 'Nothing has been made yet.',
  lineGood: 'Finished, every check met', lineStopped: 'Stopped: see why below', lineReplaced: 'Replaced: a newer one of the same name was made', lineChecks: 'What was checked', lineTexts: 'Copy the texts to paste', lineTextsDone: 'Copied. Paste them when you upload it.',
  lineNotReached: 'The video maker could not be reached just now. Nothing was lost: try again, or download the file.', lineKeyRefused: 'The video maker did not accept the site’s key: it may have run out, or one of its rights is missing. The file can still be downloaded.',
  // YL1
  findKindLesson: 'Lesson of a course',
  lessonNotFound: 'This lesson was not found, or its course is not published. Only a lesson that visitors can open can become a video.',
  noteChanged: 'The text on our site was changed after this video was made. Watch the video beside the text: does it still say the same? Nothing was changed.',
  onNoteStill: 'It is still right: show it',
  toYoutube: 'Upload to YouTube (private)',
  uploadOrdered: 'Ordered. In a few minutes the video stands on YouTube, where only you can see it. Press “Look again” then.',
  uploadMaybe: 'It is not known whether the upload was ordered. Press “Look again” in a few minutes before you press this again.',
  uploadNoPlaylist: 'This film would go up without a playlist: its lesson, or its course, is not published yet, or is gone. The site cannot put it into one later. Publish the course first, or upload it now and add it to the course’s playlist yourself in YouTube Studio. Nothing was ordered.', uploadAnyway: 'Upload it without a playlist',
  uploadPlaceUnread: 'The course or subject of this video could not be read just now, so its playlist is not known. Nothing was uploaded. Try again.',
  uploadThere: 'This video is on YouTube already. Nothing was uploaded.', uploadReplaced: 'A newer video of the same name was made. Press “Look again” and upload that one. Nothing was uploaded.', uploadMaking: 'This script is being made again just now. Wait for the new video and upload that one. Nothing was uploaded.', onNoteNewer: 'A newer video of the same name was made meanwhile, and this one is the older. Nothing was changed. If you still want this one on the page, press the button again.',
  uploadWaits: 'The upload of this video was ordered less than half an hour ago. Press “Look again”; order it again only if it is not there by then.', uploadNoVideo: 'This is no video, so it cannot go to YouTube.',
  uploadNotOrdered: 'The upload could not be ordered just now. Nothing was uploaded. Try again.',
  uploadFirst: 'This video is not on YouTube yet. Upload it first.',
  onYoutube: 'On YouTube',
  openYoutube: 'Open it on YouTube',
  opensNewTab: ' (opens in a new tab)',
  studioHelp: 'Watch it there once. When it is right, make it public in YouTube Studio.', studioHelpPage: 'The site then shows it on its page by itself within about an hour; the button here does it at once.',
  youtubeSilent: 'YouTube did not answer just now. Nothing was changed. Try again.',
  stillPrivate: 'This video is still private on YouTube. Make it public there first. Nothing was changed.', stillUnlisted: 'This video is “Unlisted” on YouTube: only people with its link know it. Make it public there first. Nothing was changed.',
  onNoteYes: 'Yes, show it', onNoteOlder: ' A newer video of the same name stands in this list: this one is the older.', lookYourself: 'YouTube did not say whether this video is public or only “Unlisted”. Open it on YouTube and look. Nothing was changed.', lookedYes: 'I looked: it is public',
  noNote: 'This video belongs to no single study note, so it cannot be put on a page here.',
  secondCopy: 'Keep a second copy',
  copying: 'Copying. A long film can take a few minutes.',
  copyDone: 'The second copy is kept in our own store.',
  copyKept: 'Second copy kept', copyPart: 'Only a part of the second copy is kept: press “Keep a second copy” for the rest, or take it off.', dropCopy: 'Take the second copy off', dropAsk: 'Take the second copy of this video off our own store? The video maker keeps its own.', dropYes: 'Yes, take it off', dropping: 'Taking it off…', dropDone: 'The second copy is taken off. Somebody who opened it may still see it for up to an hour.', dropFailed: 'Our store did not take the whole copy off. Press again.',
  copyNoFile: 'The video maker did not give the file whole. Press again: what is already copied stays.',
  copyNotKept: 'Our store did not take the file. Press again: what is already copied stays.',
  storeOff: 'Our own store is not connected yet.',
  storeUnread: 'Our own store could not be read just now. Nothing was copied. Try again.', storeNotRead: 'Our own store could not be read just now, so nothing is said here of the second copies. Press “Look again”.',
  noVideo: 'This video could not be found, or it is not finished. Press “Look again”.',
  videosOlder: 'Show older ones',
  videoWorking: 'Working…',
  lineAlready: 'This script is being made already, or waits its turn. Press “Look again” in a few minutes.', lineNoName: 'an order without a name',
  lineBusy: 'Ten orders are waiting or being made. Order this one when the first of them is ready.', lineNotOrdered: 'The video maker did not take the script. Nothing was lost: try again, or download the file.', lineMaybeOrdered: 'The video maker took too long to answer and may have the script already. Press “Look again” before you order it a second time.', lineNoFile: 'That file is not there any more. Press “Look again”.',
  productionTitle: 'Or: the production prompt',
  productionHelp: 'Paste it into a new Claude chat that has a workspace. Claude makes the video, the captions, the thumbnail and the upload pack for YouTube and the podcast.',
  voiceLabel: 'Voice',
  voiceHelp: 'British for every lesson; American only for American exams such as the US CPA.',
  filmVoiceHelp: 'A documentary takes one of the two warmest voices. They need about 16 minutes for each minute of film, all in the background.',
  copyProduction: 'Copy production prompt',
  listenFirst: 'Before you publish, listen to the whole of it once: a program compares the words, only a person hears how they sound.',
  videoNothingSaved: 'Nothing is saved on the site. The script stays here until you leave the Content Studio or reload the page.',
  // P-1: the Plan tab's search and layout
  planSearchLabel: 'Search the plan',
  planSearchPlaceholder: 'Study note title or ID (AB-ART-…)',
  planSearchButton: 'Search',
  planSearchClear: 'Clear search',
  planSearchHelp: 'Searches every study note without a practice set, not only the ones shown below.',
  planNoResults: 'No study note without a practice set matches this search. Notes that already have a practice set are not in the plan.',
  // P-2 (D434): the one search in every Content Studio box that asks for an ID
  findButton: 'Find',
  findChoose: 'More than one matches. Choose one:',
  findChooseButton: 'Choose',
  findNone: 'Nothing published matches that. Try other words, or the ID.',
  findMore: 'Only the first 10 are shown. Add a word to narrow the search.',
  findKindSet: 'Practice set',
  // ML1 (FINDINGS NZZZZZZZA): the adviser's texts, released under D1037.
  replaceMade: 'Throw this result away? The AI made it here and it is not published. It cannot be got back, and making a new one costs again.',
  replaceMadeGo: 'Throw it away and continue',
  resultStale: 'This result was made for other choices than the ones now chosen, so it cannot be published or copied out. Put the choices back as they were, or press “Generate here” to make a new one.',
  tabBoth: 'holds unsaved work and has a message',
}

const PINNED_FUNCTIONS = [
  'otherTitle', 'found', 'generateHelp', 'stepProgress', 'score', 'problems',
  'warnings', 'checkerNotes', 'publishTitle', 'published', 'where', 'notePublished',
]
const OPTION_LISTS = ['shelfKind', 'waitingUnread', 'waitingKind', 'filmVoiceOptions', 'videoFromOptions', 'filmKindOptions', 'filmKindHelp', 'filmNewsKind', 'lineFile', 'lineOther', 'levelOptions', 'typeOptions', 'subjectOptions', 'moduleOptions', 'ownerOptions', 'videoLengthOptions', 'videoVoiceOptions']
const NEW_FUNCTIONS = ['lineLost', 'onNote', 'onNoteAsk', 'onNoteDone', 'storeNearlyFull', 'storeUsed', 'filmRemove', 'filmTextGone', 'filmTooLittle', 'lineOpen', 'linePlayer', 'replacePart', 'shelfScore', 'shelfMade', 'shelfPublished', 'shelfOffList', 'shelfNext', 'questionLabel', 'setHome', 'setFound', 'explaining', 'explainerWhere', 'explainerHome', 'explainerPublished', 'upgradeHome', 'upgraded', 'socialPosted', 'socialPostRefused', 'generateHelpShorten', 'scriptSummary', 'sceneHeading',
  'planResultsTitle', 'showingOf', 'queue1Title', 'subjectQuestions', 'subjectNotes', 'findChosen',
  // QF-4c (D525): under the level, for a qualification added in the Subjects list.
  'noteLevelTagged',
  // MW3: beside a failed step of a set made in steps.
  'stepsKept',
  // MW4: an answer that was paid for is kept until its check is made.
  'answerKept', 'checkNotMade', 'basisChanged', 'answerKeptShorten', 'letGo', 'letGoAsk', 'letGoKeep', 'opinionKept', 'opinionNotRead', 'textMoved',
  // MW7: an unread second opinion goes only after a question.
  'replaceOpinion',
  // MW9: a set of an earlier text can be read, not published; a set and its unread opinion are named together.
  'earlierSetKept', 'textMovedRefused', 'replaceMadeOpinion', 'opinionGoesToo']

describe('the Content Studio wording', () => {
  it('holds every approved text, and every text of the hub written by the adviser, exactly', () => {
    for (const [key, text] of Object.entries(PINNED)) expect([key, WORDING[key as keyof typeof WORDING]]).toEqual([key, text])
  })

  it('builds the approved texts with their values', () => {
    expect(WORDING.otherTitle(1835)).toBe('Other study notes without a practice set (1835)')
    expect(WORDING.found('T', 'S', 'Accounting Body')).toBe('Found: T · S · Accounting Body')
    expect(WORDING.generateHelp('$0.42')).toBe('The site asks the AI for you. Estimated cost: up to $0.42.')
    expect(WORDING.stepProgress(1, 2)).toBe('Step 1 of 2: writing questions…')
    expect(WORDING.score(93)).toBe('Quality score: 93/100')
    expect(WORDING.problems(2)).toBe('Problems (2)')
    expect(WORDING.warnings(1)).toBe('Warnings (1)')
    expect(WORDING.checkerNotes(3)).toBe('Checker notes (3)')
    expect(WORDING.publishTitle('T')).toBe('Title: T — Practice Questions')
    expect(WORDING.published('AB-QZ-00183', 20, 'ethiotax.com')).toBe('Published: AB-QZ-00183 · 20 questions. It is on both sites. Its home is ethiotax.com.')
    expect(WORDING.setHome('ethiotax.com')).toBe('Home: ethiotax.com, the same as its study note.')
    expect(NO_MODULE_LABEL).toBe('Accounting Body')
    expect(WORDING.where('Financial Accounting')).toBe('Study › Financial Accounting · both sites')
    expect(WORDING.notePublished('AB-ART-02018', 'ethiotax.com')).toBe('Published: AB-ART-02018. It is on both sites. Its home is ethiotax.com.')
  })

  it('has the eleven types, ten subjects and the ETICPA modules of the notes tab', () => {
    expect(TYPE_OPTIONS.map(o => o.label)).toEqual([
      'Study note', 'Article', 'Exam technique guide', 'Subject overview', 'Accounting guide', 'Management accounting guide',
      'Tax guide', 'Audit and assurance guide', 'Financial management guide', 'Ethics and professional standards guide',
      'Business law and regulation guide',
    ])
    expect(SUBJECT_OPTIONS.map(o => o.label)).toEqual([
      'Financial Accounting', 'Management Accounting', 'Financial Management', 'Audit and Assurance', 'Taxation',
      'Business Management', 'Economics', 'Financial Market', 'Ethics and Professional Standards', 'Business Law and Regulation',
    ])
    expect(ETICPA_MODULE_OPTIONS.map(o => o.label)).toEqual([
      'Level 1 · Introduction to Accounting', 'Level 1 · Cost Accounting', 'Level 1 · Business Skills', 'Level 1 · Ethiopian Business Law',
      'Level 2 · Financial Accounting', 'Level 2 · Management Accounting', 'Level 2 · Assurance, Controls & Ethics',
      'Level 2 · Ethiopian Taxation', 'Level 2 · Ethiopian Public Sector Accounting',
    ])
    expect([WORDING.typeOptions, WORDING.subjectOptions, WORDING.moduleOptions]).toEqual([TYPE_OPTIONS, SUBJECT_OPTIONS, ETICPA_MODULE_OPTIONS])
  })

  it('offers the two canonical owners in order, with nothing preselected (D395)', () => {
    expect(OWNER_OPTIONS.map(o => [o.id, o.label])).toEqual([
      ['accountingbody', 'AccountingBody · global content'], ['ethiotax', 'EthioTax · Ethiopia-specific content'],
    ])
    expect(WORDING.ownerOptions).toBe(OWNER_OPTIONS)
  })

  it('has the six level options in order', () => {
    expect(LEVEL_OPTIONS.map(o => [o.id, o.label])).toEqual([
      ['acca', 'ACCA level'], ['cima', 'CIMA level'], ['icaew', 'ICAEW level'], ['aat', 'AAT level'],
      ['eticpa-cpa', 'ETICPA CPA'], ['eticpa-atq', 'ETICPA ATQ'],
    ])
    expect(WORDING.levelOptions).toBe(LEVEL_OPTIONS)
  })

  it('holds exactly the new texts, and nothing else', () => {
    for (const [key, text] of Object.entries(NEW)) expect([key, WORDING[key as keyof typeof WORDING]]).toEqual([key, text])
    expect(WORDING.questionLabel(4)).toBe('Question 4')
    expect([WORDING.shelfScore(96), WORDING.shelfMade('1 January'), WORDING.shelfPublished('T'), WORDING.shelfOffList('T'), WORDING.shelfNext('T')]).toEqual(['score 96', 'laid here 1 January', 'Published: T.', 'Taken off the list: T.', 'Read the next one: T'])
    expect(WORDING.shelfKind).toEqual({ questions: 'Practice questions', document: 'Study note or guide', explainer: 'Question explainer', upgrade: 'Better version of a note' })
    expect(WORDING.setFound('Accruals practice questions', 'ethiotax.com')).toBe('Found: Accruals practice questions · Home: ethiotax.com')
    expect(WORDING.explaining(7)).toBe('Explaining question 7')
    expect(WORDING.upgradeHome('ethiotax.com')).toBe('Home: ethiotax.com (unchanged).')
    expect(WORDING.upgraded('AB-ART-00042')).toBe('Upgraded: AB-ART-00042. Its address is unchanged and the old version is saved.')
    expect(WORDING.socialPosted('123_456')).toBe('Posted successfully — ID: 123_456')
    expect(WORDING.socialPosted(null)).toBe('Posted successfully')
    expect([WORDING.socialPostRefused(''), WORDING.socialPostRefused('Why')]).toEqual(['Facebook did not take the post. Nothing was posted.', 'Facebook did not take the post: Why. Nothing was posted.'])
    expect(WORDING.generateHelpShorten('$0.21', '$0.38')).toBe('The site asks the AI for you. Estimated cost: up to $0.21. If the answer is too long, the site asks the AI once more to shorten it: up to $0.38 more.')
    expect(WORDING.explainerWhere('Accruals')).toBe('Practice Questions › Accruals › Question explained · both sites')
    expect(WORDING.explainerHome('accountingbody.com')).toBe('Home: accountingbody.com, the same as its practice set.')
    expect(WORDING.explainerPublished('How to record an accrual', 'ethiotax.com')).toBe('Published: How to record an accrual. It is on both sites. Its home is ethiotax.com.')
    expect(WORDING.scriptSummary(9, 4.5)).toBe('9 scenes · about 4.5 minutes with the end card')
    expect(WORDING.lineFile).toEqual({ video: 'Video', sound: 'Sound', cover: 'Cover picture', texts: 'Texts to paste', captions: 'Captions', other: 'All scenes, chapters and result' })
    expect(WORDING.lineOther).toEqual({ chapters: 'Chapters', result: 'Result of the checks', scenes: 'All scenes in one picture' })
    expect([WORDING.lineOpen(1), WORDING.lineOpen(2), WORDING.linePlayer('Accruals')]).toEqual(['One order is being made now.', '2 orders are being made or wait their turn.', 'Play: Accruals'])
    expect(WORDING.scriptSummary(3, 1)).toBe('3 scenes · about 1 minute with the end card')
    expect(WORDING.sceneHeading(2, 'Diagram')).toBe('Scene 2 · Diagram')
    expect(WORDING.stepsKept(2, 3)).toBe('The questions of steps 1 to 2 of 3 are kept on this page and are not paid for twice: press “Generate here” and only what is missing is asked for. The price above is that of the whole set.')
    expect(WORDING.stepsKept(1, 2)).toBe('The questions of step 1 of 2 are kept on this page and are not paid for twice: press “Generate here” and only what is missing is asked for. The price above is that of the whole set.')
    expect(WORDING.planResultsTitle('deferred tax', 3)).toBe('Results for "deferred tax" (3)')
    expect(WORDING.showingOf(10, 140)).toBe('Showing 10 of 140')
    expect(WORDING.queue1Title(140)).toBe('Study notes for the empty subjects, taken in turn (140)')
    expect(WORDING.subjectQuestions(0)).toBe('0 of 50 questions')
    expect(WORDING.subjectNotes(22)).toBe('22 study notes without a set')
    expect(WORDING.subjectNotes(1)).toBe('1 study note without a set')
    expect(WORDING.findChosen('AB-ART-00042', 'Accruals')).toBe('Chosen: AB-ART-00042 · Accruals')
    expect(WORDING.noteLevelTagged('US CPA')).toBe('The note is saved tagged US CPA, so it also appears on the US CPA page once that qualification is shown.')
    expect(WORDING.filmRemove('Accruals')).toBe('Take off: Accruals')
    expect([WORDING.filmTextGone('AB-ART-00042'), WORDING.filmTextGone('news:x')]).toEqual(['AB-ART-00042 is not published any more. Take it off and choose another one.', 'A chosen news item is not published any more. Take it off and choose another one.'])
    expect(WORDING.filmTooLittle(420, 1300)).toBe('The chosen texts hold 420 words; this film needs at least 1300, or it would have to be spun out. Add another text.')
    const all = [...Object.keys(PINNED), ...PINNED_FUNCTIONS, ...OPTION_LISTS, ...Object.keys(NEW), ...NEW_FUNCTIONS].sort()
    expect(Object.keys(WORDING).sort()).toEqual(all)
  })

  it('has the four lengths and the episode, three voices and a plain name for every layout of the video tab (MV-1)', () => {
    expect(VIDEO_LENGTH_OPTIONS.map(o => [o.id, o.label])).toEqual([
      ['short', 'Short · about 1 to 3 minutes'], ['standard', 'Standard · about 4 to 7 minutes'], ['deep', 'Deep dive · about 8 to 12 minutes'],
      ['upright', 'Short for phones · upright, up to 60 seconds'],
      ['episode', 'Podcast episode · two voices, about 4 to 8 minutes'],
    ])
    expect(VIDEO_LENGTH_OPTIONS.map(o => o.id)).toEqual([...VIDEO_LENGTH_IDS, 'episode'])
    expect(VIDEO_VOICE_OPTIONS.map(o => [o.id, o.label])).toEqual([
      // D1250: the voices the owner chose by ear; British first
      ['bf_isabella', 'British, woman (Isabella)'], ['bm_fable', 'British, man (Fable)'], ['af_heart', 'American, woman (Heart) · for American exams'],
    ])
    expect(VIDEO_VOICE_OPTIONS.map(o => o.id)).toEqual([...VIDEO_VOICE_IDS])
    expect([WORDING.videoLengthOptions, WORDING.videoVoiceOptions]).toEqual([VIDEO_LENGTH_OPTIONS, VIDEO_VOICE_OPTIONS])
    expect(Object.keys(LAYOUT_NAMES)).toEqual([...SCRIPT_LAYOUTS, 'act_card', 'key_figure', 'timeline', 'bar_chart', 'line_chart', 'quotation'])
    for (const layout of FILM_LAYOUTS) expect(LAYOUT_NAMES[layout]).toBeTruthy()
    expect(Object.values(LAYOUT_NAMES)).toEqual(['Title card', 'Diagram', 'Cards', 'Two columns', 'Two sides', 'Numbered steps', 'Checklist', 'Worked example', 'Quick check', 'New act', 'Large figure', 'Timeline', 'Bar chart', 'Line chart', 'Quotation'])
  })

  it('uses the same texts as the engine and the quality record', () => {
    expect(parseReviewerNotes('nothing')).toEqual({ ok: false, message: WORDING.reviewNoJson })
    expect(parseReviewerNotes('{"x": 1}')).toEqual({ ok: false, message: WORDING.reviewBadShape })
    expect(REGISTRY_INVALID).toBe('Nothing was published. The quality record of this set is not valid.')
  })
})

describe("the explainer preview uses the page's own words (E4b-2)", () => {
  it('the explainer page shows the same question label and correct-answer mark', async () => {
    const { readFileSync } = await import('node:fs')
    const page = readFileSync('app/practice-questions/[slug]/explained/[explainer]/page.tsx', 'utf8')
    expect(page).toContain(`>${WORDING.pageQuestionLabel}</p>`)
    expect(page).toContain(`>${WORDING.pageCorrectMark}</span>`)
  })
})

describe('ML1: a question asked by one tool names it', () => {
  it('says which tool loses its work and that the others keep theirs', () => {
    expect(WORDING.replacePart('Make a video')).toBe('Open something else in “Make a video”? What you have not saved or published in this tool will be lost. The other tools keep their work.')
  })
})
