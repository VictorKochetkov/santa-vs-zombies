import { headFollowDelay, type HitZone } from "./defense.ts";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

type Limb = { hip: TransformNode; knee: TransformNode; ankle: TransformNode; shoulder: TransformNode; elbow: TransformNode };
type Particle = { position: Vector3; previous: Vector3; radius: number; inverseMass: number; floor: number };
type Link = { a: Particle; b: Particle; min: number; max: number };
const step = 1 / 60;

export function createRagdoll(root: TransformNode, torso: TransformNode, head: TransformNode,
  limbs: Limb[], travel: Vector3, impact: Vector3, hitOffset: number, ground: (x: number, z: number) => number, zone: HitZone = {part:"body"}) {
  const particles: Particle[] = [];
  const links: Link[] = [];
  const segments: { node: TransformNode; start: Particle; end: Particle; axis: Vector3; orientation: Quaternion }[] = [];

  const hinges: { a: Particle; b: Particle; offset: Vector3; limit: number }[] = [];
  function resistSwing(a: Particle, b: Particle, speed: number) {
    hinges.push({ a, b, offset: Vector3.Zero(), limit: Vector3.Distance(a.position, b.position) * speed * step });
  }

  function joint(node: TransformNode, radius: number, mass: number, kick = 0, tip = Vector3.Zero()) {
    const position = Vector3.TransformCoordinates(tip, node.computeWorldMatrix(true));
    const previous = position.subtract(travel.scale(step)).subtractInPlace(impact.scale(kick * step));
    const particle = { position, previous, radius, inverseMass: 1 / mass, floor: 0 };
    particles.push(particle);
    return particle;
  }
  function link(a: Particle, b: Particle) {
    const length = Vector3.Distance(a.position, b.position);
    links.push({ a, b, min: length, max: length });
    return length;
  }
  function segment(node: TransformNode, start: Particle, end: Particle) {
    const orientation = Quaternion.Identity();
    const scale = Vector3.One();
    node.computeWorldMatrix(true).decompose(scale, orientation, undefined, node, false);
    segments.push({ node, start, end, axis: end.position.subtract(start.position).normalize(), orientation: orientation.normalize() });
    return scale;
  }

  const headHit = zone.part === "head";
  const pelvis = joint(torso, .155, 4, headHit ? 0 : .45);
  const neck = joint(head, .11, 2, headHit ? .12 : 1.45);
  const crown = joint(head, .105, 1.3, headHit ? 3.8 : .65, new Vector3(0, .145, 0));
  pelvis.previous.y += .65 * step;
  const frame = [pelvis, neck];
  const shoulders: Particle[] = [];
  const scales = [segment(torso, pelvis, neck), segment(head, neck, crown)];
  link(neck, crown);
  resistSwing(neck, crown, headHit ? 5.2 : 2.8);
  links.push({ a: pelvis, b: crown, min: Vector3.Distance(pelvis.position, neck.position) + .05, max: Infinity });

  for (const [i, limb] of limbs.entries()) {
    const hip = joint(limb.hip, .095, 2, .38);
    const struck = "side" in zone && zone.side === (i ? 1 : -1);
    const legHit = struck && zone.part === "leg";
    const knee = joint(limb.knee, .075, 1.3, legHit ? 2.3 : 0);
    if (legHit) hip.previous.y += 1.15 * step;
    const ankle = joint(limb.ankle, .08, 1);
    const toe = joint(limb.ankle, .05, .6, 0, new Vector3(0, -.035, .14));
    const shoulderKick = zone.part === "body" ? 1.8 + (i ? 1 : -1) * hitOffset
      : struck && zone.part === "shoulder" ? 3.4 : .42;
    const shoulder = joint(limb.shoulder, .095, 2, shoulderKick);
    const elbow = joint(limb.elbow, .06, .9, .18);
    const hand = joint(limb.elbow, .045, .55, 0, new Vector3(0, -.355, .025));
    shoulders.push(shoulder);
    frame.push(shoulder, hip);
    const thighLength = link(hip, knee), shinLength = link(knee, ankle);
    link(ankle, toe);
    const armLength = link(shoulder, elbow), forearmLength = link(elbow, hand);
    links.push({ a: hip, b: ankle, min: (thighLength + shinLength) * .45, max: Infinity },
      { a: shoulder, b: hand, min: (armLength + forearmLength) * .35, max: Infinity },
      { a: knee, b: toe, min: shinLength * .85, max: shinLength + .16 },
      { a: pelvis, b: elbow, min: .18, max: Infinity },
      { a: pelvis, b: hand, min: .15, max: Infinity });
    resistSwing(hip, knee, 2.5);
    resistSwing(knee, ankle, 3.8);
    resistSwing(shoulder, elbow, 2.8);
    resistSwing(elbow, hand, 4.2);
    scales.push(segment(limb.hip, hip, knee), segment(limb.knee, knee, ankle), segment(limb.ankle, ankle, toe),
      segment(limb.shoulder, shoulder, elbow), segment(limb.elbow, elbow, hand));
  }
  // The chest and pelvis retain their volume. Elbows, knees and neck can fold on contact.
  for (let i = 0; i < frame.length; i++) {
    for (let j = 0; j < i; j++) link(frame[i], frame[j]);
  }

  const across = Vector3.Zero(), up = Vector3.Zero(), forward = Vector3.Zero();
  function chestFrame(out: Quaternion) {
    shoulders[1].position.subtractToRef(shoulders[0].position, across).normalize();
    neck.position.subtractToRef(pelvis.position, up);
    Vector3.CrossToRef(across, up, forward).normalize();
    Vector3.CrossToRef(forward, across, up).normalize();
    Quaternion.RotationQuaternionFromAxisToRef(across, up, forward, out);
    return out;
  }
  const initialInverse = chestFrame(Quaternion.Identity()).conjugateInPlace();
  const rotation = Quaternion.Identity(), swing = Quaternion.Identity();
  const direction = Vector3.Zero(), reference = Vector3.Zero();
  root.position.setAll(0);
  root.rotation.setAll(0);
  root.scaling.setAll(1);
  for (const [i, part] of segments.entries()) {
    part.node.parent = root;
    part.node.position.copyFrom(part.start.position);
    part.node.scaling.copyFrom(scales[i]);
    part.node.rotationQuaternion = part.orientation.clone();
  }
  let elapsed = 0, remainder = 0, stillTime = 0, sleeping = false;
  let touchedSnow = false;

  const startFrameInverse = Quaternion.Identity();
  function resistAirborneSwing() {
    // Resist sudden changes in limb angle relative to the moving torso. The
    // reference is renewed every step so knees and elbows can still give way.
    chestFrame(rotation);
    for (const { a, b, offset, limit } of hinges) {
      offset.applyRotationQuaternionToRef(rotation, reference);
      b.position.subtractToRef(a.position, direction).subtractInPlace(reference);
      const length = direction.length();
      if (length <= limit) continue;
      direction.scaleInPlace(.68 * (length - limit) / (length * (a.inverseMass + b.inverseMass)));
      direction.scaleAndAddToRef(a.inverseMass, a.position);
      direction.scaleAndAddToRef(-b.inverseMass, b.position);
    }
  }
  let stepsToFollow = headHit ? Math.round(headFollowDelay / step) : -1;
  function integrate() {
    if (stepsToFollow === 0) {
      impact.scaleAndAddToRef(-1.35 * step, neck.previous);
      for (const shoulder of shoulders) impact.scaleAndAddToRef(-step, shoulder.previous);
    }
    if (stepsToFollow >= 0) stepsToFollow--;
    if (!touchedSnow) {
      chestFrame(startFrameInverse).conjugateInPlace();
      for (const hinge of hinges) {
        hinge.b.position.subtractToRef(hinge.a.position, hinge.offset);
        hinge.offset.applyRotationQuaternionToRef(startFrameInverse, hinge.offset);
      }
    }
    let fastest = 0;
    for (const p of particles) {
      p.position.subtractToRef(p.previous, direction);
      fastest = Math.max(fastest, direction.lengthSquared());
      p.previous.copyFrom(p.position);
      p.position.addInPlace(direction.scaleInPlace(touchedSnow ? .94 : .994));
      p.position.y -= 9.81 * step * step;
      p.floor = ground(p.position.x, p.position.z) + p.radius;
    }
    for (let pass = 0; pass < 8; pass++) {
      for (const { a, b, min, max } of links) {
        b.position.subtractToRef(a.position, direction);
        const length = direction.length();
        if (length < .00001 || (length >= min && length <= max)) continue;
        const error = length - Math.max(min, Math.min(max, length));
        direction.scaleInPlace(error / (length * (a.inverseMass + b.inverseMass)));
        direction.scaleAndAddToRef(a.inverseMass, a.position);
        direction.scaleAndAddToRef(-b.inverseMass, b.position);
      }
      if (!touchedSnow) resistAirborneSwing();
      for (const p of particles) {
        if (pass === 7) p.floor = ground(p.position.x, p.position.z) + p.radius;
        p.position.y = Math.max(p.floor, p.position.y);
      }
    }
    for (const p of particles) {
      if (p.position.y > p.floor + .003) continue;
      p.previous.x += (p.position.x - p.previous.x) * .68;
      p.previous.z += (p.position.z - p.previous.z) * .68;
      p.previous.y = p.position.y;
    }
    if (frame.some(p => p.position.y <= p.floor + .008)) touchedSnow = true;
    stillTime = touchedSnow && fastest < (.075 * step) ** 2 ? stillTime + step : 0;
    sleeping = stillTime > .35;
  }

  return {
    pelvis: pelvis.position, neck: neck.position, get landed() { return touchedSnow; }, get sleeping() { return sleeping; },
    update(age: number) {
      if (sleeping || age <= elapsed) return;
      remainder += age - elapsed;
      elapsed = age;
      while (remainder + 1e-9 >= step && !sleeping) {
        integrate();
        remainder -= step;
      }
      chestFrame(rotation).multiplyInPlace(initialInverse);
      for (const part of segments) {
        part.axis.applyRotationQuaternionToRef(rotation, reference);
        part.end.position.subtractToRef(part.start.position, direction).normalize();
        Quaternion.FromUnitVectorsToRef(reference, direction, swing);
        swing.multiplyInPlace(rotation).multiplyToRef(part.orientation, part.node.rotationQuaternion!);
        part.node.position.copyFrom(part.start.position);
      }
    },
  };
}
