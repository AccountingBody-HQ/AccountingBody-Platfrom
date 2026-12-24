// lib/network-terms.ts — the two documents a member of the network accepts (A1-2; owner decision D953), WORD FOR WORD
// from the company's own document store: document 1, the Network Membership Terms, and document 2, the Introduction
// and Commission Terms. This file is WRITTEN BY A PROGRAM from those documents (ab-control
// prework/s87/area1/job2/gen/make-terms.py; store revision 8402080da648): never edit a sentence here — a change is a new
// version of the document, then this file is made again. Long paragraphs are cut into short pieces that join back to
// the exact text; lib/a12-terms.test.ts pins the fingerprint of each document. A pair of asterisks marks bold text.
// Pure and browser-safe.

export interface TermsSection {
  heading: string
  paragraphs: string[]
}

export interface TermsDocument {
  slug: 'membership-terms' | 'introduction-terms'
  title: string
  version: string
  date: string
  intro: string[]
  sections: TermsSection[]
}

/** The whole text of a document, one line per heading or paragraph: what the fingerprint is taken of. */
export function termsText(doc: TermsDocument): string {
  const lines = [doc.title, `Version ${doc.version}`, doc.date, ...doc.intro]
  for (const s of doc.sections) lines.push(s.heading, ...s.paragraphs)
  return lines.join('\n')
}

/** A paragraph as plain and bold parts (the documents mark bold with a pair of asterisks). */
export function termsParts(paragraph: string): { text: string; bold: boolean }[] {
  return paragraph.split('**').map((text, i) => ({ text, bold: i % 2 === 1 })).filter(p => p.text !== '')
}

export function termsAddress(doc: TermsDocument): string {
  return `/firms-freelancers/${doc.slug}`
}

export const MEMBERSHIP_TERMS: TermsDocument = {
  slug: 'membership-terms',
  title: 'Accounting Body Network — Membership Terms',
  version: '1.0',
  date: '22 December 2026',
  intro: [
  ],
  sections: [
    {
      heading: '1. About these terms',
      paragraphs: [
        [
          '1.1 "We", "us" and "our" mean **Accounting Body Ltd**, a company registered in England and ',
          'Wales, company number 17014642, registered office 71-75 Shelton Street, Covent Garden, London ',
          'WC2H 9JQ. We operate the Accounting Body and EthioTax websites.',
        ].join(''),
        [
          '1.2 "You" means the firm or individual accepted as a member of our network. If you are an ',
          'individual you confirm that you are 18 or over.',
        ].join(''),
        '1.3 "Customer" means a person or business that asks us for an introduction to a professional.',
        [
          '1.4 You accept these terms when you confirm your membership. The Introduction and Commission ',
          'Terms also form part of our agreement, but apply only from the moment you accept an ',
          'Introduction.',
        ].join(''),
      ],
    },
    {
      heading: '2. What the network is, and is not',
      paragraphs: [
        [
          '2.1 The network is a list of independent professionals and firms to whom we may introduce ',
          'Customers. **We introduce. We do not provide accountancy, audit, tax, legal, financial or other ',
          'professional services, and we do not supervise, review or approve yours.**',
        ].join(''),
        '2.2 Membership is free. There is no joining fee and no subscription.',
        [
          '2.3 **Membership creates no obligation to give or to take work.** We do not promise you any ',
          'Introduction, work or income. You may decline any Introduction and you remain free to take work ',
          'from any other source.',
        ].join(''),
        [
          '2.4 You are an independent business. Nothing in our agreement makes you our employee, worker, ',
          'agent, partner or joint venturer, or makes us yours. Neither of us may bind the other, or say or ',
          'suggest that it can.',
        ].join(''),
        '2.5 Membership is not a qualification, accreditation, recommendation or endorsement.',
      ],
    },
    {
      heading: '3. How you may describe your membership',
      paragraphs: [
        [
          '3.1 You may state that you are a member of the Accounting Body network or the EthioTax network, ',
          'as applicable.',
        ].join(''),
        [
          '3.2 You must not say or suggest that we provide, manage, supervise, guarantee or are responsible ',
          'for your services, that you act for us, or that your work is approved, certified or quality ',
          'assured by us.',
        ].join(''),
        [
          '3.3 You must not use our name or logo as your trading name, or on your invoices, engagement ',
          'letters, reports or advice.',
        ].join(''),
        '3.4 You will stop all use of our name within 14 days of your membership ending.',
      ],
    },
    {
      heading: '4. What you confirm to us',
      paragraphs: [
        '4.1 When you join, and each year when we ask, you confirm that:',
        '(a) the information you have given us is true, complete and up to date;',
        [
          '(b) you hold every qualification, licence, registration and practising certificate that the law ',
          'or your professional body requires for the services you offer, in each country where you offer ',
          'them;',
        ].join(''),
        [
          '(c) you hold professional indemnity insurance that is appropriate to the services you offer and ',
          'meets any requirement of your professional body;',
        ].join(''),
        '(d) you are supervised for anti-money-laundering purposes where the law requires it;',
        [
          '(e) you are not subject to any disciplinary order, sanction or investigation that restricts your ',
          'right to practise;',
        ].join(''),
        [
          '(f) your professional body and the law that applies to you allow you to pay a fee for the ',
          'introduction of clients, or you have told us in writing that they do not.',
        ].join(''),
        [
          '4.2 You will give us evidence of these matters when we reasonably ask, and will tell us within ',
          '14 days if any of them ceases to be true.',
        ].join(''),
        [
          '4.3 We may check what you tell us against public registers. Our checks are made for our own ',
          'purposes only. They are not a warranty or guarantee to you, to any Customer or to anyone else.',
        ].join(''),
        [
          '4.4 We may decline to introduce Customers to you at any time, including while any confirmation ',
          'is out of date.',
        ].join(''),
      ],
    },
    {
      heading: '5. Your services are your own',
      paragraphs: [
        [
          '5.1 If a Customer engages you, the contract is between you and the Customer alone. You will ',
          'agree the scope of work and your fee directly with the Customer, issue your own engagement ',
          'letter, and be solely responsible for your work, your advice and your compliance with the law ',
          'and your professional rules.',
        ].join(''),
        [
          '5.2 You will handle any complaint about your work under your own complaints procedure. If a ',
          'Customer complains to us about your work, we will pass the complaint to you and may tell the ',
          'Customer how to contact your professional body.',
        ].join(''),
        '5.3 You will not present yourself to any Customer as acting for us or on our behalf.',
      ],
    },
    {
      heading: '6. Personal data',
      paragraphs: [
        [
          '6.1 Each of us is an independent controller of the personal data it handles. We are not joint ',
          'controllers, and neither of us is a processor for the other.',
        ].join(''),
        [
          "6.2 When we pass you a Customer's details, you will use them only to respond to that Customer's ",
          'request and, if the Customer engages you, to act for that Customer. You will keep them secure, ',
          'comply with the data protection law that applies to you, and not use them for marketing unless ',
          'the Customer has agreed with you directly.',
        ].join(''),
        [
          '6.3 Our Privacy Policy explains how we use your own details. We do not show your contact details ',
          'on any public page without your agreement.',
        ].join(''),
      ],
    },
    {
      heading: '7. Confidentiality',
      paragraphs: [
        [
          'Each of us will keep confidential any information received from the other that is marked ',
          'confidential or is obviously confidential, and will use it only for the purposes of the network, ',
          'except where disclosure is required by law or by a regulator. This clause continues after ',
          'membership ends.',
        ].join(''),
      ],
    },
    {
      heading: '8. Ending membership',
      paragraphs: [
        '8.1 You may end your membership at any time by telling us in writing.',
        '8.2 We may suspend or end your membership at any time by telling you in writing.',
        [
          '8.3 Ending membership does not affect any commission already due, or becoming due under the ',
          'Introduction and Commission Terms in respect of an Introduction made before membership ended.',
        ].join(''),
      ],
    },
    {
      heading: '9. Liability',
      paragraphs: [
        [
          '9.1 Nothing in our agreement limits or excludes liability for death or personal injury caused by ',
          'negligence, for fraud or fraudulent misrepresentation, or for any liability that cannot lawfully ',
          'be limited or excluded.',
        ].join(''),
        [
          '9.2 Subject to clause 9.1, we are not liable to you for loss of profit, loss of business or ',
          'opportunity, or any indirect or consequential loss, and our total liability to you in connection ',
          'with the network is limited to £1,000.',
        ].join(''),
        [
          '9.3 You are responsible for your own services. If a Customer or any other person brings a claim ',
          'against us that arises from your services, or from your breach of our agreement, you will ',
          'reimburse the losses, damages and reasonable costs that we incur as a result. We will tell you ',
          'promptly of any such claim and take reasonable steps to limit the loss.',
        ].join(''),
      ],
    },
    {
      heading: '10. General',
      paragraphs: [
        [
          "10.1 We may change these terms by giving you 30 days' written notice. If you do not accept a ",
          'change you may end your membership before it takes effect.',
        ].join(''),
        [
          '10.2 These terms, the Introduction and Commission Terms and our Privacy Policy are the entire ',
          'agreement between us about the network and replace anything said or written before.',
        ].join(''),
        '10.3 Notices may be given by email to the address each of us has most recently given the other.',
        '10.4 If any part of our agreement is found to be unenforceable, the rest continues in force.',
        [
          '10.5 A person who is not a party to our agreement has no right to enforce it under the Contracts ',
          '(Rights of Third Parties) Act 1999.',
        ].join(''),
        [
          '10.6 Our agreement is governed by the law of England and Wales, and the courts of England and ',
          'Wales have exclusive jurisdiction.',
        ].join(''),
      ],
    },
  ],
}

export const INTRODUCTION_TERMS: TermsDocument = {
  slug: 'introduction-terms',
  title: 'Accounting Body Network — Introduction and Commission Terms',
  version: '1.1',
  date: '22 December 2026',
  intro: [
    [
      'These terms form part of your Membership Terms and apply each time you accept an Introduction. ',
      'Words defined in the Membership Terms have the same meaning here.',
    ].join(''),
  ],
  sections: [
    {
      heading: '1. Introductions',
      paragraphs: [
        [
          "1.1 An **Introduction** is made when, at a Customer's request and with the Customer's consent, ",
          "we send you the Customer's name, contact details and a description of what the Customer needs, ",
          'together with an Introduction Offer, and you accept it in writing.',
        ].join(''),
        [
          '1.2 The **Introduction Offer** states the commission that applies to that Introduction: the ',
          'standard commission in clause 2.5, or a different fixed fee or percentage and period if we state ',
          'one. Nothing is payable unless you accept the Introduction Offer.',
        ].join(''),
        [
          '1.3 You may decline any Introduction. If you acted for the Customer at any time in the 12 months ',
          'before the Introduction, tell us within 5 working days with evidence, and no commission will be ',
          'due.',
        ].join(''),
        [
          '1.4 We may introduce the same Customer to more than one member. We do not promise that any ',
          'Customer will engage you.',
        ].join(''),
        [
          '1.5 We have no authority to agree anything with a Customer on your behalf, and you have none to ',
          'agree anything on ours.',
        ].join(''),
      ],
    },
    {
      heading: '2. Commission',
      paragraphs: [
        [
          '2.1 If the Customer engages you after an Introduction you have accepted, you will pay us the ',
          'commission stated in the Introduction Offer.',
        ].join(''),
        '2.2 Where the commission is a fixed fee, it becomes due when the Customer first pays you.',
        [
          '2.3 Where the commission is a percentage, it is calculated on the fees you invoice to the ',
          'Customer, excluding VAT and expenses recharged at cost, for services you begin within the period ',
          'stated in the Introduction Offer, and it becomes due only on fees the Customer has actually paid ',
          'you.',
        ].join(''),
        '2.4 Commission is exclusive of VAT, which you will pay in addition where it applies.',
        [
          '2.5 **Standard commission.** Unless an Introduction Offer states something different, the ',
          'commission is **10% of your fees** (calculated as clause 2.3 provides) for services you begin ',
          'for the Customer within **12 months** of the date of the Introduction. No commission is payable ',
          'on services you begin after that period, and there is no joining fee or other charge.',
        ].join(''),
        [
          '2.6 If your professional rules do not allow commission on a particular engagement (for example, ',
          'an audit or other assurance engagement), tell us before you accept the Introduction, and clause ',
          '6 will apply to it.',
        ].join(''),
      ],
    },
    {
      heading: '3. Telling the Customer',
      paragraphs: [
        [
          '3.1 **Before the Customer engages you, you will tell the Customer in writing that you will pay ',
          'us a commission for the Introduction, and its amount or the basis on which it is calculated.** ',
          'You may use our template notice. You will keep a copy and give it to us if we ask.',
        ].join(''),
        "3.2 You will not add our commission to the Customer's bill as a separate charge.",
        [
          "3.3 You remain responsible for complying with your own professional body's rules on commissions ",
          'and referral fees, which take priority over this clause if they require more.',
        ].join(''),
      ],
    },
    {
      heading: '4. Reporting and payment',
      paragraphs: [
        '4.1 You will tell us within 14 days when an introduced Customer first engages you.',
        [
          '4.2 Where the commission is a percentage, you will send us, within 14 days of the end of each ',
          'calendar quarter, a statement of the fees paid to you by introduced Customers in that quarter.',
        ].join(''),
        '4.3 We will invoice you for commission due, and you will pay each invoice within 30 days.',
        [
          '4.4 You will keep records of the fees you receive from introduced Customers for six years. Not ',
          "more than once in any 12 months, and on 14 days' written notice, we may ask for evidence ",
          'supporting your statements, which we will keep confidential.',
        ].join(''),
        "4.5 We never receive, hold or pass on a Customer's money.",
      ],
    },
    {
      heading: '5. Fair dealing and compliance',
      paragraphs: [
        [
          '5.1 You will not arrange for an introduced Customer to be served by a connected person or ',
          'business in order to avoid commission.',
        ].join(''),
        [
          '5.2 If your membership ends, commission remains payable on Introductions accepted before it ',
          'ended.',
        ].join(''),
        [
          '5.3 Each of us will comply with the anti-bribery and anti-corruption laws that apply to it. The ',
          'commission is a disclosed fee for a genuine introduction and for nothing else.',
        ].join(''),
      ],
    },
    {
      heading: '6. Where commission may not be paid',
      paragraphs: [
        [
          '6.1 If your professional body or the law that applies to you does not allow you to pay for ',
          'introductions, or allows it only on conditions, you must tell us in writing before you accept ',
          'any Introduction.',
        ].join(''),
        [
          '6.2 In that case clauses 2 to 4 do not apply to the Introductions concerned, no commission is ',
          'payable, and we may at our discretion still introduce Customers to you.',
        ].join(''),
      ],
    },
    {
      heading: '7. Other terms',
      paragraphs: [
        [
          'Clauses 6 (personal data), 7 (confidentiality), 9 (liability) and 10 (general) of the Membership ',
          'Terms apply to these terms.',
        ].join(''),
      ],
    },
  ],
}

export const NETWORK_TERMS: readonly TermsDocument[] = [MEMBERSHIP_TERMS, INTRODUCTION_TERMS]
