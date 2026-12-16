// "ACCA, CIMA, ICAEW and AAT" written from the admin list (QF-4a part 2,
// D525): each name kept out of page translation, joined the way the site
// writes lists. Server-safe; no hooks.
import { Fragment } from 'react'

export function QualificationNames({ names }: { names: readonly string[] }) {
  return (
    <>
      {names.map((name, i) => (
        <Fragment key={`${i}-${name}`}>
          {i === 0 ? '' : i === names.length - 1 ? ' and ' : ', '}
          <span translate="no">{name}</span>
        </Fragment>
      ))}
    </>
  )
}
