/* === FELLES TYPER === */
// Shapes of the data we use across the app

export type Sex = "female" | "male"

export interface Activity {
  id: string
  name: string
  description: string
}

export interface UserProfile {
  firstName: string
  lastName: string
  email: string
  phone?: string
}

// What the user types in the dog form
export interface DogInput {
  name: string
  breed: string
  ageYears: number
  sex: Sex
}

export interface Dog extends DogInput {
  id: string
  ownerUid: string
  ownerName: string
  photo: string | null
}

// What the user types in the trip form
export interface PlanInput {
  activityId: string
  startAt: Date
  dogNames: string[]
  note: string
}

export interface Plan extends PlanInput {
  id: string
  ownerUid: string
  ownerName: string
}

export interface Join {
  joinerUid: string
  joinerName: string
  dogName: string | null
}
