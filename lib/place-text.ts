// TB1: what a visitor types into the place filter of the job list means itself and nothing else. The database reads % and _ as
// "any signs", and the data service reads * the same way; typed by a visitor they are plain signs. No database code here.

/** The typed place for use between two % of a pattern. `*` has no escape at the data service and stands in no place's name: it is left out. */
export const placeText = (typed: string): string => typed.replace(/\*/g, ' ').replace(/ {2,}/g, ' ').trim().replace(/[\\%_]/g, sign => '\\' + sign)
