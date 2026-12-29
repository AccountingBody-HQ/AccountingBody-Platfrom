// WB-3c: (1) the Get Help page's heading names both kinds of help on both brands; (2) a registration made on the
// Freelancing Pathways page is a registration of interest: every message after the form (the page, the two e-mails,
// the team notice, the page the e-mail link opens) has words of its own, and the admin sends it no approval or
// decision e-mail. A job seeker's words are unchanged. Nothing is sent here: the e-mails are built and read.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { FREELANCING_NO_EMAIL_NOTE, FREELANCING_PATHWAY, freelancingLinkState, isFreelancingPathway, storedPathway, verifyLandingPath, verifyLinkFor } from '@/lib/freelancing-pathway'
import { freelancingConfirmedEmailHtml, freelancingConfirmedMail, freelancingTeamMail, freelancingTeamNotice, freelancingVerifyEmailHtml, freelancingVerifyMail } from '@/lib/freelancing-emails'
import { getAdminPath } from '@/lib/middleware-logic'

const read = (f: string) => readFileSync(f, 'utf8')
const AB = { platformName: 'Accounting Body', brandColor: '#0C1A3D', baseUrl: 'https://accountingbody.com' }
const ET = { platformName: 'EthioTax', brandColor: '#1A4731', baseUrl: 'https://ethiotax.com' }
// What a job seeker is told, and what no registration of interest may be told.
const JOB_SEEKER_WORDS = /candidate|recruitment|review|working days|suitable role|\brole\b|\bmatch|profile|employer|approved|guarantee[ds]? (?!work or income)/i
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('WB-3c the Get Help heading', () => {
  it('names both kinds of help on both brands', () => {
    const page = read('app/get-help/page.tsx')
    expect(page.split('Find a professional,<br />or use our own services\n')).toHaveLength(3)
    expect(page).not.toContain('Find the right professional')
  })
})

describe('WB-3c the pathway rules', () => {
  it('keeps only the one known value', () => {
    expect(FREELANCING_PATHWAY).toBe('freelancing-pathways')
    expect(storedPathway('freelancing-pathways')).toBe('freelancing-pathways')
    for (const v of [undefined, null, '', 'direct', 'Freelancing-Pathways', '<b>x</b>', 7, {}, ['freelancing-pathways']]) {
      expect(storedPathway(v)).toBe('direct')
      expect(isFreelancingPathway(v)).toBe(false)
    }
    expect(isFreelancingPathway('freelancing-pathways')).toBe(true)
  })
  it('the link and its landing follow the form', () => {
    expect(verifyLinkFor('https://ethiotax.com', 'abc', false)).toBe('https://ethiotax.com/api/recruitment/verify-email?token=abc')
    expect(verifyLinkFor('https://ethiotax.com', 'abc', true)).toBe('https://ethiotax.com/api/recruitment/verify-email?token=abc&from=freelancing-pathways')
    expect((['true', 'already', 'invalid', 'error'] as const).map(v => verifyLandingPath(false, v))).toEqual(['/jobs/find-work?verified=true', '/jobs/find-work?verified=already', '/jobs/find-work?verified=invalid', '/jobs/find-work?verified=error'])
    expect((['true', 'already', 'invalid', 'error'] as const).map(v => verifyLandingPath(true, v))).toEqual(['/freelancing-pathways?verified=true#register', '/freelancing-pathways?verified=already#register', '/freelancing-pathways?verified=invalid#register', '/freelancing-pathways?verified=error#register'])
    expect(['?verified=true', '?verified=already', '?verified=invalid', '?verified=error', '', '?verified=yes', '?x=true'].map(freelancingLinkState)).toEqual(['confirmed', 'already', 'invalid', 'linkRetry', 'idle', 'idle', 'idle'])
  })
})

describe('WB-3c the e-mails of a Freelancing Pathways registration', () => {
  it.each([AB, ET])('$platformName: the first e-mail says what the page says and carries the link', (b) => {
    const html = freelancingVerifyEmailHtml(b, `<b>O'Neil</b>`, `${b.baseUrl}/api/recruitment/verify-email?token=t1&from=freelancing-pathways`)
    const t = text(html)
    expect(t).toContain(`${b.platformName} — Freelancing Pathways`)
    expect(t).toContain('Thank you for registering your interest in freelancing, &lt;b&gt;O&#39;Neil&lt;/b&gt;.')
    expect(t).toContain('Please confirm your email address: click the button below, then press the button on the page that opens. Your registration of interest is complete only once you do. We read every registration and may contact you. Registering your interest does not guarantee work or income.')
    expect(html).toContain(`<a href="${b.baseUrl}/api/recruitment/verify-email?token=t1&from=freelancing-pathways"`)
    expect(t).toContain(`${b.platformName} &mdash; Freelancing Pathways. ${b.baseUrl.replace('https://', '')}`)
    expect(t).not.toMatch(JOB_SEEKER_WORDS)
    expect(html).not.toContain('<b>O')
    expect(html).not.toContain(getAdminPath())
    expect(html).toContain(b.brandColor)
  })
  it.each([AB, ET])('$platformName: the second e-mail promises nothing and points to the network form', (b) => {
    const html = freelancingConfirmedEmailHtml(b, `<b>O'Neil</b>`)
    const t = text(html)
    expect(t).toContain('Thank you, &lt;b&gt;O&#39;Neil&lt;/b&gt;. Your email address has been confirmed.')
    expect(t).toContain('Your registration of interest is complete. We read every registration and may contact you.')
    expect(t).toContain('Registering your interest does not guarantee work or income. We use your details only to read your registration and to contact you about freelancing and our network.')
    expect(t).toContain('When you are ready to take on customers You can apply to join our network. We introduce customers who ask us for help to independent members; you agree the work and your fee with each customer directly. Membership is free and brings no promise of introductions.')
    expect(html).toContain(`<a href="${b.baseUrl}/firms-freelancers/join"`)
    expect(t).not.toMatch(JOB_SEEKER_WORDS)
    expect(html).not.toContain(getAdminPath())
  })
  it('the three messages go from the site\'s own sender, the first two to the person and the third to the team', () => {
    const one = freelancingVerifyMail(ET, 'a@example.com', 'Ada', 'https://ethiotax.com/x')
    const two = freelancingConfirmedMail(AB, 'a@example.com', 'Ada')
    expect([one.from, one.to, one.subject]).toEqual(['EthioTax <noreply@accountingbody.com>', 'a@example.com', 'Confirm your email address — EthioTax'])
    expect([two.from, two.to, two.subject]).toEqual(['Accounting Body <noreply@accountingbody.com>', 'a@example.com', 'Registration confirmed — Accounting Body'])
    expect(one.html).toBe(freelancingVerifyEmailHtml(ET, 'Ada', 'https://ethiotax.com/x'))
    expect(two.html).toBe(freelancingConfirmedEmailHtml(AB, 'Ada'))
    const d = { platform: 'ab', full_name: 'Ada Smith', email: 'a@example.com', phone: null, location_city: 'London', location_country: null, linkedin_url: null, professional_role: 'Accountant', qualification: 'ACCA', years_experience: '5', employment_status: 'Employed', biography: 'x', created_at: '2026-05-01T00:00:00Z' }
    const three = freelancingTeamMail(AB, d)
    expect([three.from, three.to, three.subject]).toEqual(['Accounting Body <noreply@accountingbody.com>', 'info@accountingbody.com', '[AB] New Freelancing Pathways registration — Ada Smith — Accountant'])
    expect(three.html).toBe(freelancingTeamNotice(AB, d).html)
  })
  it('the team notice names the registration, shows only what the form asks for and carries the admin link', () => {
    const d = { platform: 'et', full_name: `<b>O'Neil</b> Smith`, email: 'a@example.com', phone: null, location_city: 'Addis Ababa', location_country: 'Ethiopia', linkedin_url: null, professional_role: 'Accountant\n', qualification: 'ACCA', years_experience: '5', employment_status: 'Employed full-time', biography: 'My statement.', created_at: '2026-05-01T00:00:00Z' }
    const n = freelancingTeamNotice(ET, d)
    expect(n.subject).toBe(`[ET] New Freelancing Pathways registration — <b>O'Neil</b> Smith — Accountant`)
    const t = text(n.html)
    expect(t).toContain('New Freelancing Pathways registration, email confirmed.')
    for (const row of ['Full Name', 'Email', 'Phone', 'Location', 'LinkedIn', 'Professional Role', 'Qualification', 'Experience', 'Current Situation', 'Platform', 'Submitted', 'Statement']) expect(t, row).toContain(row)
    for (const gone of ['Salary Expectation', 'Role Types Sought', 'Jurisdictions', 'Languages', 'candidate', 'recruitment']) expect(t, gone).not.toContain(gone)
    expect(n.html).toContain(`<a href="https://accountingbody.com/${getAdminPath()}/candidates"`)
    expect(n.html).not.toContain('<b>O')
  })
})

describe('WB-3c the routes, the form and the admin', () => {
  const apply = read('app/api/recruitment/job-seeker-apply/route.ts')
  const verify = read('app/api/recruitment/verify-email/route.ts')
  it('the registration route keeps only the known pathway and chooses the e-mail by it', () => {
    expect(apply).toContain('        pathway:            storedPathway(body.pathway),\n')
    expect(apply).not.toContain("body.pathway ?? 'direct'")
    expect(apply).toContain('const verifyUrl = verifyLinkFor(baseUrl, token, freelancing)')
    expect(apply).toContain('? freelancingVerifyMail({ platformName, brandColor, baseUrl }, body.email.trim(), firstName, verifyUrl)')
    expect(apply).toContain('const sendResult = await resend.emails.send(freelancingMail ?? {\n')
    expect(apply.split('emails.send(')).toHaveLength(2)
  })
  it('a job seeker keeps today\'s words in both routes', () => {
    for (const t of [' Candidate Registration</p>', 'Thank you for registering, ${escapeHtml(firstName)}.', 'Once verified, your profile will be reviewed by our team within 5 working days. We will be in touch only when a suitable role becomes available.']) expect(apply, t).toContain(t)
    for (const t of ['Your profile is now with our team for review. We aim to complete all reviews within 5 working days.', 'New candidate verified and pending review.', '<td style="padding:10px 12px;color:#64748b;font-weight:600;">Salary Expectation</td>']) expect(verify, t).toContain(t)
  })
  it('the link route lands on the form the registration was made on, in every outcome', () => {
    expect(verify.split('verifyLandingPath(').length - 1).toBe(13) // LK1: the page and its button
    expect(verify).not.toContain('"/jobs/find-work?verified=')
    expect(verify).toContain('const freelancing = isFreelancingPathway(data.pathway)')
    expect(verify).toContain('const freelancingMail = freelancing ? freelancingConfirmedMail(brand, data.email, firstName) : null')
    expect(verify).toContain('const freelancingNotice = freelancing ? freelancingTeamMail(brand, data) : null')
    expect(verify).toContain('const candidateResult = await resend.emails.send(freelancingMail ?? {\n')
    expect(verify).toContain('const teamResult = await resend.emails.send(freelancingNotice ?? {\n')
    expect(verify.split('emails.send(')).toHaveLength(3)
  })
  it('the form shows its own messages and posts the pathway by name', () => {
    const fp = read('app/freelancing-pathways/FreelancingPathwaysClient.tsx')
    for (const t of ['>Check Your Email</h2>', 'Thank you. We have sent a link to your email address. Please open it and press the button on the page to confirm your email. Your registration of interest is complete only once you do.</p>',
      '>Email Confirmed</h2>', 'Your email address has been confirmed and your registration of interest is complete. We read every registration and may contact you. Registering your interest does not guarantee work or income.</p>',
      '>Already Confirmed</h2>', 'Your email address has already been confirmed. Your registration of interest is complete.</p>', '>Invalid Link</h2>', '<a href="/freelancing-pathways#register"', '>register your interest again</a>',
      '{LINK_RETRY_HEADING}', '{VERIFY_LINK_RETRY_TEXT}', '      pathway:           FREELANCING_PATHWAY,\n', 'return freelancingLinkState(window.location.search)',
      '. I understand you will use my details to read my registration and to contact me about freelancing and your network.\n']) expect(fp, t).toContain(t)
    for (const old of ['Interest Registered', 'not complete until you do', 'share my profile with an employer', 'with our team for review', 'suitable role']) expect(fp, old).not.toContain(old)
    expect(fp).toContain('<section id="register"')
  })
  it('the admin sends no approval or decision e-mail for it, and says so', () => {
    const admin = getAdminPath()
    const route = read(`app/api/${admin}/notify-candidate/route.ts`)
    const gate = route.indexOf('if (isFreelancingPathway(pathway)) return NextResponse.json({ success: true, emailed: false })')
    expect(gate).toBeGreaterThan(0)
    expect(gate).toBeLessThan(route.indexOf('getServerSupabase("admin")'))
    expect(gate).toBeLessThan(route.indexOf('emails.send('))
    expect(route).toContain('const firstName = escapeHtml((name ?? "").split(" ")[0])')
    const buttons = read(`components/${admin}/CandidateActions.tsx`)
    expect(buttons.indexOf('if (isFreelancingPathway(pathway)) {')).toBeLessThan(buttons.indexOf("'/notify-candidate'") > 0 ? buttons.indexOf("'/notify-candidate'") : buttons.indexOf('/notify-candidate'))
    expect(buttons).toContain("setToast({ msg: '✓ Status updated. ' + FREELANCING_NO_EMAIL_NOTE, ok: true })")
    expect(FREELANCING_NO_EMAIL_NOTE).toBe('No e-mail is sent for a Freelancing Pathways registration.')
    expect(read(`app/${admin}/candidates/page.tsx`)).toContain('platform={c.platform} pathway={c.pathway} />')
  })
  it('the Privacy Policy names the registration and how long it is kept', () => {
    const policy = read('app/privacy-policy/page.tsx')
    expect(policy).toContain("'Freelancing Pathways: your contact details, experience and your statement, so we can read your registration of interest and contact you about freelancing and our network. Please do not include health, religion or other sensitive details.',")
    expect(policy).toContain("'Job seeker profiles and Freelancing Pathways registrations: 24 months after your last update.',")
  })
})
