// components/layout/NavigationWrapper.tsx
// Server component — reads x-et-platform header and passes correct nav links to client Navigation
import { headers } from 'next/headers'
import { getMenuSubjectLinks } from '@/lib/menu-subjects'
import { Navigation } from './Navigation'
import { getShownExamBodies } from '@/lib/study-subjects'
import { brandQualifications, qualificationFeature, qualificationMenuLinks } from '@/lib/qualification-links'
import { readPublishedScholarships, scholarshipMenuLinks } from '@/lib/scholarships-public'
import { ET_GET_HELP_LINKS, ET_COMPANY_LINKS } from './nav-data'
import { ETLanguageProvider } from './ETLanguageContext'
import { ETTranslateLoader } from './ETTranslateLoader'

export async function NavigationWrapper() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const etGetHelpLinks = isEthioTax ? ET_GET_HELP_LINKS : undefined
  const etCompanyLinks = isEthioTax ? ET_COMPANY_LINKS : undefined
  // S-1e (D442, D443): Study › By Subject follows the subjects list (never throws).
  // QF-4a part 2 (D525): Study › By Qualification and the feature card follow the admin list (never throws).
  // SC-3 (D680, D686): Study › Scholarships only when the brand has listings (never throws).
  const [studySubjectLinks, examBodies, scholarships] = await Promise.all([getMenuSubjectLinks(), getShownExamBodies(), readPublishedScholarships()])
  const scholarshipLinks = scholarshipMenuLinks(scholarships.list, isEthioTax)
  const qualifications = brandQualifications(isEthioTax, examBodies)
  const studyQualificationLinks = qualificationMenuLinks(isEthioTax, qualifications)
  const studyFeature = qualificationFeature(brandQualifications(false, examBodies)) ?? undefined

  const nav = (
    <Navigation
      studyQualificationLinks={studyQualificationLinks}
      studySubjectLinks={studySubjectLinks}
      studyFeature={studyFeature}
      scholarshipLinks={scholarshipLinks}
      etGetHelpLinks={etGetHelpLinks}
      etCompanyLinks={etCompanyLinks}
    />
  )

  if (isEthioTax) {
    return (
      <ETLanguageProvider>
        <ETTranslateLoader />
        {nav}
      </ETLanguageProvider>
    )
  }

  return nav
}
