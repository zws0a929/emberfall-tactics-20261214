# emberfall-tactics-20261214

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zws0a929/emberfall-tactics-20261214/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/zws0a929/emberfall-tactics-20261214/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

**Emberfall Tactics — Hold the Ashen Ford.** A complete turn-based tactics
battle in the browser: Captain Seren Vale and four companions hold the west
bank of the River Sarn against Captain Vorath and his raiders. Cross the two
plank bridges, fight from emberpine forest and cinder hills, mend the wounded
at the watch fort — and break the raiders before Seren falls. Riders arrive
on turn 4, so finish fast or dig in.

- **Grid & terrain:** 11×8 board; plains, forest (+2 DEF, +15 evade), hills
  (+10 hit, +1 range for ranged units), an impassable river with two bridge
  chokepoints, and forts that heal.
- **Five distinct units:** knight captain, charging cavalry, longbow archer
  (range 2–3), splash-damage ember mage, and a healing cleric — against seven
  raiders (brute, anti-cavalry spearman, archer, hexer, rider, acolyte, and
  their captain), plus turn-4 reinforcements.
- **Tactics that matter:** move-then-act with undo, blue move tiles and red
  strike tiles, a combat forecast (damage / hit % / crit % / counterattack /
  splash) before you commit, counterattacks, crits, and terrain cover.
- **Enemy AI:** raiders score every reachable square and target, focus wounded
  units, keep ranged units back, mend their own, and screen their captain
  until the fight reaches him.
- **Polish:** animated movement, lunges, floating damage, screen shake, phase
  banners, a battle log, WebAudio sound, seeded RNG (`?seed=`), and an
  S/A/B/C victory rank. Mouse and keyboard both play the whole game.

Controls: click a unit, then a blue tile, then Attack / Heal / Wait.
Arrows/WASD move the cursor, Enter confirms, Esc goes back, Tab cycles ready
units, A attack, F heal, U undo, E end turn, H help, M mute, R restart.

## Run it

```sh
node serve.ts   (or any static server over game/)
```

Then open http://localhost:8080. No build step, no network, no dependencies —
`game/index.html` and its ES modules are the whole game.

---

<sub>Entered on [make.fun](https://make.fun/?ref=81228bnq&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
