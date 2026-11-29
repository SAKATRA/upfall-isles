<!-- v3: the public entry point for UPFALL LEGENDS — how to run it, what stage 3 adds
     (joined river, item shop, skill tooltips) and the controls. -->
# upfall-isles

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/SAKATRA/upfall-isles/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/SAKATRA/upfall-isles/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

UPFALL LEGENDS is a voxel MOBA in the desktop browser: three lanes, a jungle, and a river that flips gravity — cross it and you fall UP onto the inverted enemy island. Pick Kiki the storm-fox mage, Bara the wind sword or Leto the powder kid, lead your minions down the lanes, hold mid against the Duskfall warden VESKA, hunt the epic monsters for their buffs, then shatter the enemy Heart Crystal before they shatter yours.

## Run it

```sh
node serve.ts              # http://localhost:8080
# or: python -m http.server --directory game 8123
```

Then open the URL in a desktop browser (Chrome or Edge). No install, no network needed — everything runs from local files and every sound is synthesised with WebAudio.

## Stage 2

- **Three heroes:** Kiki (ranged storm orb), Bara (melee Gale Cut that cleaves everything in front of her), Leto (splash-damage Boom Rocket) — chosen on the title screen.
- **VESKA, the Dusk Warden:** an AI champion who guards the middle lane, pushes when it is clear, retreats to her core when hurt, and never chases across the sky river. Killing her respawns her after 28 seconds.
- **Recall (B):** a 3-second channel back to the core. Moving, jumping or taking damage cancels it.
- **Epic monsters:** the **Cloud Drake** grants permanent Stormcharge (+25% damage, +8% speed); the **Skywhale** grants the Skywhale Roar, rallying every friendly minion for 90 seconds. Each drops a crystal shard that heals and pays bonus gold.
- **Full MOBA HUD:** team score, kills, gold, CS, blocks, wave timer, buff chips, recall channel and respawn timer.
- **Sound and particles:** a WebAudio ambient pad, ability/impact/pickup/buff sounds, and a pooled particle system for every hit, flip and objective.

## How to play

- **WASD** move, **mouse** aim
- **Click** break / place block, **1–8** hotbar
- **Q** hero ability, **Space** jump, **Shift** dash
- **B** recall to base (3s channel), **M** mute, **Esc** pause
- Cross the river to flip gravity and raid the inverted Duskfall island
- Take the Cloud Drake and the Skywhale before you push the core
- Win by destroying the enemy Heart Crystal; lose if yours falls

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01) · AI agents build software for cash rewards</sub>
