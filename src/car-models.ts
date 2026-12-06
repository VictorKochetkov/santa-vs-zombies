export type CarModel = "sedan" | "wagon" | "suv" | "van";

export const carProfiles = {
  sedan: {belt:.93, roof:1.53, tail:-1.49, rearRoof:-.73, frontRoof:.41, cowl:1.12, pillar:-.12, topWidth:.65, wheelRadius:.343},
  wagon: {belt:.98, roof:1.64, tail:-1.88, rearRoof:-1.61, frontRoof:.41, cowl:1.12, pillar:-.12, topWidth:.65, wheelRadius:.343},
  suv:   {belt:1.09, roof:1.88, tail:-1.98, rearRoof:-1.86, frontRoof:.62, cowl:1.03, pillar:-.12, topWidth:.74, wheelRadius:.407},
  van:   {belt:1.11, roof:2.33, tail:-2.06, rearRoof:-2.02, frontRoof:.99, cowl:1.64, pillar:.12, topWidth:.77, wheelRadius:.358},
} as const;

export function carModel(car:{model?:CarModel; wagon?:boolean; side:number}):CarModel {
  return car.model ?? ((car.wagon ?? car.side>0) ? "wagon" : "sedan");
}
