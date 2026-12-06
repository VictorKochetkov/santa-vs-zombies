import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { attacks, strikePose } from "../src/zombie-attack.ts";
import { zombieProfession, zombieVariation } from "../src/zombie-variation.ts";

const still = {move:{x:0,z:0},fire:false};
function encounter(style) {
  const game = new Defense(()=>true,()=>.42,()=>false);
  game.start();
  const kind = style === "hockey" ? "brute" : style === "cyclePass" ? "runner" : style;
  let id = 1;
  while ((zombieProfession(kind,zombieVariation(id,game.crowdSeed)) === "hockeyPlayer") !== (style === "hockey")) id++;
  const zombie = {id,kind,x:0,z:-.75,speed:0,facing:0,health:3,flash:0};
  if (style === "cyclePass") zombie.ride = "cyclist";
  game.zombies.push(zombie);
  game.step(1/60,still);
  return {game,zombie};
}

for (const style of Object.keys(attacks)) {
  test(style + " telegraphs, strikes once at full extension and recovers", () => {
    const {game,zombie} = encounter(style);
    assert.equal(zombie.attack.style,style);
    const timing = attacks[style];
    game.step(timing.windup,still);
    assert.equal(game.health,100);
    assert.equal(strikePose(zombie.attack).windup,1);
    game.step(timing.impact-timing.windup-.001,still);
    assert.equal(game.health,100);
    game.step(.00101,still);
    assert.equal(game.health,84);
    assert.ok(strikePose(zombie.attack).strike>.999);
    game.hurt=0;
    game.step(timing.repeat,still);
    assert.equal(game.health,84);
    assert.equal(zombie.attack,undefined);
    game.step(1/60,still);
    assert.equal(zombie.attack.age,0);
  });
}

test("leaving reach or circling behind the committed swing avoids damage", () => {
  for (const z of [3,-1.2]) {
    const {game,zombie} = encounter("walker");
    game.player.z=z;
    for(let i=0;i<35;i++) game.step(1/60,still);
    assert.equal(game.health,100);
    assert.ok(zombie.attack.age>attacks.walker.impact);
  }
});
