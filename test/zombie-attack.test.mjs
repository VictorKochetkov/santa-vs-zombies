import { test } from "node:test";
import assert from "node:assert/strict";
import { Defense } from "../src/defense.ts";
import { attacks, strikePose } from "../src/zombie-attack.ts";
import { zombieProfession, zombieVariation } from "../src/zombie-variation.ts";

// Exercise the zombie attack clock independently of the player’s automatic shove.
const tickHorde = (game, dt) => game.advanceHorde(dt, {x:0,z:0}, [game]);
function encounter(style) {
  const game = new Defense(()=>true,()=>.42,()=>false);
  game.start();
  const kind = style === "hockey" ? "brute" : style === "cyclePass" ? "runner" : style;
  let id = 1;
  while ((zombieProfession(kind,zombieVariation(id,game.crowdSeed),7) === "hockeyPlayer") !== (style === "hockey")) id++;
  const zombie = {id,kind,spawnWave:7,x:0,z:-.75,speed:0,facing:0,health:3,flash:0};
  if (style === "cyclePass") zombie.ride = "cyclist";
  game.zombies.push(zombie);
  tickHorde(game,1/60);
  return {game,zombie};
}

for (const style of Object.keys(attacks)) {
  test(style + " telegraphs, strikes once at full extension and recovers", () => {
    const {game,zombie} = encounter(style);
    assert.equal(zombie.attack.style,style);
    const timing = attacks[style];
    tickHorde(game,timing.windup);
    assert.equal(game.health,96);
    assert.equal(strikePose(zombie.attack).windup,1);
    tickHorde(game,timing.impact-timing.windup-.001);
    assert.equal(game.health,96);
    tickHorde(game,.00101);
    assert.equal(game.health,80);
    assert.ok(strikePose(zombie.attack).strike>.999);
    game.hurt=0;
    tickHorde(game,timing.repeat);
    assert.equal(game.health,80);
    assert.equal(zombie.attack,undefined);
    tickHorde(game,1/60);
    assert.equal(zombie.attack.age,0);
  });
}

test("leaving reach or circling behind the committed swing avoids damage", () => {
  for (const z of [3,-1.2]) {
    const {game,zombie} = encounter("walker");
    game.player.z=z;
    for(let i=0;i<35;i++) tickHorde(game,1/60);
    assert.equal(game.health,96);
    assert.ok(zombie.attack.age>attacks.walker.impact);
  }
});
