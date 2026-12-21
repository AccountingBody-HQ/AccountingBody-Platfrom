// SC-5 (D722–D724): the official national sources the "find missing" prompt
// starts from, per destination. Government agencies, official national study
// portals and the official pages of major national programmes only (never a
// commercial scholarship directory). Checked on 21 Dec 2026 (119 chat):
// either found in a web search on the agency's own domain that day, or the
// official site of a listing already researched and published (SC-2).
// SC-5b (21 Dec 2026, 120 chat): every address was then opened; 23 of the 25
// answered with the expected official page. The two that the checking tool
// could not open (EduCanada, Campus China) are confirmed as the official
// addresses by other official pages and stay.
import type { ScholarshipRegion } from '@/lib/scholarships-rules'
import type { OfficialSource } from '@/lib/scholarships-review'

export const OFFICIAL_SOURCES: Record<ScholarshipRegion, readonly OfficialSource[]> = {
  europe: [
    { name: 'DAAD scholarship database (Germany)', url: 'https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/' },
    { name: 'Erasmus Mundus Catalogue (European Union)', url: 'https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en' },
    { name: 'Chevening (UK government)', url: 'https://www.chevening.org/scholarships/' },
    { name: 'Commonwealth Scholarship Commission in the UK', url: 'https://cscuk.fcdo.gov.uk/' },
    { name: 'Study UK (British Council)', url: 'https://study-uk.britishcouncil.org/' },
    { name: 'Campus France', url: 'https://www.campusfrance.org/en' },
    { name: 'Study in NL (Nuffic, Netherlands)', url: 'https://www.studyinnl.org/' },
    { name: 'Swedish Institute scholarships', url: 'https://si.se/en/apply/scholarships/' },
    { name: 'Swiss Government Excellence Scholarships', url: 'https://www.sbfi.admin.ch/en/swiss-government-excellence-scholarships' },
    { name: 'Government of Ireland International Education Scholarships', url: 'https://hea.ie/policy/internationalisation/goi-ies/' },
    { name: 'Stipendium Hungaricum (Hungary)', url: 'https://stipendiumhungaricum.hu/' },
  ],
  'united-states': [
    { name: 'EducationUSA (US Department of State)', url: 'https://educationusa.state.gov/' },
    { name: 'Fulbright Foreign Student Program', url: 'https://foreign.fulbrightonline.org/apply' },
  ],
  canada: [
    { name: 'EduCanada scholarships (Government of Canada)', url: 'https://www.educanada.ca/scholarships-bourses/' },
  ],
  australia: [
    { name: 'Study Australia scholarships (Australian Government)', url: 'https://www.studyaustralia.gov.au/en/plan-your-studies/scholarships' },
  ],
  'new-zealand': [
    { name: 'Manaaki New Zealand Scholarships (Education New Zealand)', url: 'https://www.nzscholarships.govt.nz/' },
  ],
  china: [
    { name: 'Campus China (China Scholarship Council)', url: 'https://www.campuschina.org/' },
  ],
  'hong-kong': [
    { name: 'Study in Hong Kong scholarships', url: 'https://studyinhongkong.edu.hk/en/hong-kong-education/scholarships.php' },
    { name: 'HKSAR Government Scholarship Fund (Education Bureau)', url: 'https://www.edb.gov.hk/en/edu-system/postsecondary/local-higher-edu/publicly-funded-programmes/scholarship.html' },
    { name: 'Hong Kong PhD Fellowship Scheme (Research Grants Council)', url: 'https://www.ugc.edu.hk/eng/rgc/funding_opport/hkpfs/' },
  ],
  'south-korea': [
    { name: 'Study in Korea scholarships (NIIED)', url: 'https://www.studyinkorea.go.kr/ko/plan/scholarship.do' },
    { name: 'Global Korea Scholarship (NIIED)', url: 'https://www.niied.go.kr/web/niied/contents/niiedEng/eng_gksDegree' },
  ],
  singapore: [
    { name: 'Singapore International Graduate Award (A*STAR)', url: 'https://www.a-star.edu.sg/Scholarships/for-graduate-studies/singapore-international-graduate-award-singa' },
  ],
  japan: [
    { name: 'Study in Japan scholarships (JASSO)', url: 'https://www.studyinjapan.go.jp/en/planning/scholarships/' },
    { name: 'Japan Student Services Organization (JASSO)', url: 'https://www.jasso.go.jp/en/' },
  ],
}
