/* === STEDER I TRONDHEIM === */
// Fixed list of dog-friendly places. Users pick one when they add a trip.

import type { Activity } from "./types.ts"

export const ACTIVITIES: Activity[] = [
  { id: "ladestien", name: "Ladestien", description: "Flat tur langs sjøen, fin for alle hunder." },
  { id: "bymarka", name: "Bymarka (Skistua–Gråkallen)", description: "Skog og stier med god utsikt over byen." },
  { id: "estenstadmarka", name: "Estenstadmarka", description: "Rolig skogstur med mange stier." },
  { id: "oya-hundepark", name: "Øya hundepark", description: "Inngjerdet område der hunden kan løpe fritt." },
  { id: "korsvika", name: "Korsvika", description: "Strand og svaberg, populært om sommeren." },
  { id: "nidelvstien", name: "Nidelvstien", description: "Tur langs elva gjennom byen." },
]

export function getActivity(id: string): Activity | undefined {
  return ACTIVITIES.find((a) => a.id === id)
}
