// The hand settles on the coat before the first transfer of weight.
export const shoveContactAt = .15;
export const retreatSteps = {
  firstLift: .29, firstPlant: .47,
  secondLift: .54, secondPlant: .77,
};
export const shoveDuration = .80;
export const shoveRelease = .28;
export const handRecoverAt = .41;

export function ramp(age: number, from: number, to: number) {
  const t = Math.max(0, Math.min(1, (age-from)/(to-from)));
  return t*t*(3-2*t);
}

export function retreatFraction(age: number) {
  // The rear boot catches the body. The second, smaller transfer brings the hips over both boots.
  return .63*ramp(age, retreatSteps.firstPlant, .65) + .37*ramp(age, .64, shoveDuration);
}
