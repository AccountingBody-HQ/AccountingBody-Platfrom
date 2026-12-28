// Every sentence of the News desk (release D1c): its server's answers and its screen. Each says what happened, what was not
// done and what to do next. The desk is seen by a signed-in admin only.
const SAME = ' Nothing was changed.'
export const DESK_WORDING = {
  somethingWrong: 'Something went wrong. Nothing was saved. Please try again.',
  title: 'News desk',
  intro: 'Write a news item from official sources, have its facts checked, sign it and publish it on the News pages. Nothing asks the platform’s AI by itself: each button that does shows its most first.',
  // ── 1. The item ──
  briefTitle: '1. What happened, and the sources',
  briefHelp: 'Say what happened in your own words, then paste each source’s own text. At least one source is official: the company itself, a regulator, a government, a court, a stock exchange or a standard-setter.',
  kind: 'What is it?',
  kinds: { 'news-brief': 'A brief (150 to 400 words)', 'news-analysis': 'An analysis (600 to 1,200 words)' },
  event: 'What happened, in one or two sentences', day: 'The day it happened', audience: 'Who it is written for', subject: 'Subject',
  audienceStart: 'Accountants, and people who run a small business.',
  sourceN: (n: number) => `Source ${n}`,
  sourceKind: 'Whose text is it?', official: 'Official', press: 'The press', sourceTitle: 'Its title', publisher: 'Who published it', address: 'Its address (https)', passage: 'Its text (the part that matters, up to 4,000 characters)',
  addSource: 'Add a source', removeSource: (n: number) => `Take source ${n} away`,
  briefWrong: 'The item cannot be written yet:',
  badAddress: (n: number) => `Source ${n} needs its full address, beginning with https://`,
  // ── 2. The text ──
  textTitle: '2. The text',
  makePrompt: 'Show the prompt', promptHelp: 'Copy it into an AI of your own; that costs nothing on this platform. Then paste its whole answer below.',
  copy: 'Copy the prompt', copied: 'Copied.', copyFailed: 'It could not be copied. Select the text and copy it by hand.',
  generate: 'Generate here', generateCost: (most: string) => `“Generate here” asks the platform’s AI once and costs up to ${most}.`,
  answer: 'The AI’s whole answer', check: 'Check the answer', pasteFirst: 'Paste the AI’s whole answer first.',
  refused: 'The text is not ready. What must change:', shown: 'Look at these before you save:', ready: 'The text passed its checks.',
  save: 'Save as a draft', saved: 'Saved as a draft. Next, have its facts checked.', taken: 'An item with this title’s address is there already. Give this one another title.',
  aiNoKey: 'The platform’s AI is not set up here: its key is missing. Nothing was asked and nothing was spent.', aiFailed: 'The AI gave no answer that could be used, or did not answer in time. The provider may still have charged for the request. Nothing was saved.',
  aiCut: 'The AI ran out of room before the end of its answer. The request was paid for. What it wrote stands in the box; it is not whole.',
  replaceAnswer: 'The answer in the box is replaced by the new one. Go on?',
  // ── The list ──
  listTitle: 'Items', none: 'No item yet.', open: 'Open', newOne: 'Write a new item',
  state: { draft: 'Draft', published: 'On the site', withdrawn: 'Withdrawn' },
  checkedYes: 'facts checked', checkedNo: 'facts not checked for this text',
  notFound: 'That item is not there.' + SAME, changed: 'This item changed after you opened it. Open it again.' + SAME,
  // ── 3. Its words ──
  editTitle: 'Its words', editHelp: 'Change a sentence here. The whole item goes through its checks again, and its facts must then be checked again.',
  editTitleOf: 'Title', editSummary: 'Summary', editSave: 'Save the changes', edited: 'The changes are saved.', nothingNew: 'Nothing was changed: the words are the same.',
  // ── 4. The facts ──
  factsTitle: '3. The facts', factsHelp: 'A second AI reads every sentence against the passages it cites. You read what it found.',
  factsPrompt: 'Show the check’s prompt', factsGenerate: 'Check the facts here', factsCost: (most: string) => `“Check the facts here” asks the checking AI once and costs up to ${most}.`,
  factsAnswer: 'The checking AI’s whole answer', factsSave: 'Read the check', factsRefused: 'The check could not be read. Nothing was kept. What is wrong with it:', factsSaved: 'The check is kept.',
  factsCounts: (yes: number, no: number, open: number) => `${yes} sentences borne out by their sources, ${no} not borne out, ${open} for you to look at.`,
  factsBad: 'Not borne out: change or take out each of these before the item can be published.', factsLook: 'For you to look at:', factsOld: 'The text changed after this check. Have the facts checked again.',
  why: { 'not-supported': 'the source does not say it', 'calculation-wrong': 'the sum is wrong', 'no-source': 'it cites no source', missed: 'the check left it out', 'no-fact': 'the check saw no fact in it', calculation: 'only its sum was checked' },
  proposedHelp: 'These are the words you propose. Have them checked before they go on the site: the check is of the new text, and is kept with the correction.', proposedRead: 'Read this check', proposedGood: 'The check found nothing wrong in the new words. You can publish the correction.',
  // ── 5. Publish ──
  publishTitle: '4. Sign and publish', signer: 'Your name (kept with the item, never shown)', interest: 'Do you, or the company, hold an interest in this story (for example shares of a company in it)?',
  interestNone: 'No interest', interestHeld: 'Yes: this is shown under the item', interestText: 'The interest, in one sentence',
  publish: 'Publish the item', publishAsk: (name: string) => `Publish this item as ${name}? You confirm that you have read the item and its check, that each person named in it is needed, and that you answer for it.`, notYet: 'Not yet',
  published: 'The item is on the site.', needsCheck: 'Its facts must be checked for this text first.' + SAME, needsMending: 'The check found sentences their sources do not bear out. Mend them first.' + SAME,
  needsName: 'Give your name.' + SAME, needsInterest: 'Say whether an interest is held.' + SAME,
  // ── 6. After ──
  afterTitle: 'It is on the site', afterHelp: 'To correct it: change its words here, have the new words checked below, and say what was wrong. The correction is shown with the item and stays.',
  reason: 'What was wrong, for the readers', needsReason: 'Say what was wrong, in a sentence of 10 to 500 characters.' + SAME, correct: 'Publish the correction', correctAsk: 'Publish this correction? It is shown above the item, with today’s date, and cannot be taken away.', corrected: 'The correction is on the site.',
  withdraw: 'Withdraw the item', withdrawAsk: 'Withdraw this item? Its text goes from the site; its title and your reason stay at its address.', withdrawn: 'The item was withdrawn. Its title and the reason stay.',
  remove: 'Delete the draft', removeAsk: 'Delete this draft for good? Its text, its sources and its check go with it.', removed: 'The draft was deleted.', keep: 'Keep it',
  fullList: 'This item has fifty corrections, the most it can hold. It can only be withdrawn.' + SAME,
  refusedByRule: 'This change is not allowed: a published item changes only with a checked and signed correction, and a withdrawn one not at all.' + SAME,
} as const
