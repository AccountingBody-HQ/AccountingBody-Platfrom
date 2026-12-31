// FR1: the team's own pages stand in a frame of their own. proxy.ts knows the address of the team's area and writes this
// request header; app/layout.tsx reads it and leaves out the public menu, the footer, the cookie question, the visit
// counting, the ads and analytics loader and the forms' security check. The header holds no address, and whatever a
// caller sends under this name is thrown away.
export const TEAM_FRAME_HEADER = 'x-ab-team-frame'
