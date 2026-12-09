// components/layout/NavigationWrapper.tsx
// Server component — reads x-et-platform header and passes correct nav links to client Navigation
import { headers } from 'next/headers'
import { getMenuSubjectLinks } from '@/lib/menu-subjects'
import { Navigation } from './Navigation'
import { ETICPA_STUDY_LINKS, ICAEW_STUDY_LINKS, ET_GET_HELP_LINKS, ET_COMPANY_LINKS } from './nav-data'
import { ETLanguageProvider } from './ETLanguageContext'
import { ETTranslateLoader } from './ETTranslateLoader'

export async function NavigationWrapper() {
  const headersList = await headers()
  const isEthioTax = headersList.get('x-et-platform') === 'ethiotax'
  const studyQualificationLinks = isEthioTax ? ETICPA_STUDY_LINKS : ICAEW_STUDY_LINKS
  const etGetHelpLinks = isEthioTax ? ET_GET_HELP_LINKS : undefined
  const etCompanyLinks = isEthioTax ? ET_COMPANY_LINKS : undefined
  // S-1e (D442, D443): Study › By Subject follows the subjects list (never throws).
  const studySubjectLinks = await getMenuSubjectLinks()

  const nav = (
    <Navigation
      studyQualificationLinks={studyQualificationLinks}
      studySubjectLinks={studySubjectLinks}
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
