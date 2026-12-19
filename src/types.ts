export type Place = { id:string; name:string; lat:number; lng:number }
export type Coordinates = { lat:number; lng:number; at:number }
export type Kind = 'shared' | 'private'
export type Departure = {
  id:string; from:Place; to:Place; filled:number; capacity:number
  leavesAt:number; stand:string; plate:string
}
export type Ride = {
  departure?:Departure
  id:string
  from:Place
  to:Place
  kind:Kind
  seats:number
  fare:number
  km:number
  minutes:number
  status:'requested'|'accepted'|'started'|'completed'|'cancelled'
  createdAt:number
  acceptedAt:number|null
  startedAt:number|null
  completedAt:number|null
  cancelledAt:number|null
  tip:number
  riderName:string
  driver:{name:string; plate:string; location:Coordinates|null}|null
}
export type State = {
  home:string
  office:string
  offset:number
  departures:Departure[]
  storage:'local'|'postgres'|'preview'
  name:string
  points:number
  completedCount:number
  ride:Ride|null
  history:Ride[]
  driver:{
    approved:boolean
    departure:Departure|null
    name:string
    plate:string
    online:boolean
    location:Coordinates|null
    requests:Ride[]
    rides:Ride[]
    history:Ride[]
    completedCount:number
    earnings:number
  }
}
export type Act = (action:string,payload?:Record<string,unknown>)=>Promise<boolean>
