# Gen 3 Battle Tower

A browser-based singles Battle Tower simulator powered by Pokémon Showdown's battle engine.

## Run locally

Requires Node.js 16 or newer.

```powershell
npm install
npm run dev
```
## Rules and features

- Generation 3 battle format and mechanics, run by Pokémon Showdown's simulator.
- Generation 3 species, abilities, items, moves, and per-species learnsets.
- Team editing uses Generation 3 Showdown Pokédex data for base stats and level-50 stat calculations, with an explicitly labeled Gen III base-stat display, sprite/type species picker, move/type filters and base-stat sorting; level-50 stats update as EVs, IVs, and nature change, with a 508-EV team cap. Little Cup Pokémon have the full Generation 3 learnset available regardless of move-learn level, while their battle stats remain level 5. An optional Pokémon Showdown-compatible team text editor stays synchronized with roster changes; saving edited text validates it against the selected facility's Gen 3 rules before replacing the current team.
- Held items use a searchable picker with locally served item icons from `public/itemicons/`.
- Tower challengers use generated Generation 3 teams with only fully evolved species: Pokémon in Showdown's NFE tier and any species with a Generation 3 evolution are excluded.
- Opponent Pokémon first use a random usable local Smogon set from any tier in `DBs/gen3-tiers/`. If none is legal, generation tries Pokémon Showdown's bundled Generation 3 random-battle sets, then builds a legal set with one-turn STAB, an available spread attack, prioritized status (Toxic, Thunder Wave, Will-O-Wisp, healing, screens), and other one-turn attacks as space allows. Random fallback sets receive only broadly useful items, move-matched damage boosters, or species-specific items.
- Trainer AI evaluates only legal actions from its current Showdown request and estimates damage with the Generation 3 battle engine. It weighs KO pressure, move accuracy, priority, setup and status value, weather/team synergy, the player's submitted moves, conservative type/STAB risk, entry-hazard damage, switch-in abilities, and the tempo cost of switching. Forced replacements use the same matchup/risk scoring as strategic switches and select the highest-scoring Pokémon deterministically (roster order breaks exact ties); if no player target is active or queued, it scores against the remaining living team. After a switch, the AI must make one move before considering another strategic switch, including to escape an imminent knockout.
- Tactical threat estimates use all attacks in the player's submitted set, including moves not yet revealed in battle, plus generic species-type estimates. The AI does not use Battle Tower-forbidden trainer items. Its weighted move scoring and switch heuristics are informed by Pokémon Emerald's [trainer battle scripts](https://github.com/pret/pokeemerald/blob/master/data/battle_ai_scripts.s#L51-L180) and [switch decisions](https://github.com/pret/pokeemerald/blob/master/src/battle_ai_switch_items.c#L429-L528).
- Active Pokémon status conditions use high-contrast badges with white text and distinct colors; the HUD uses short labels such as BRN, PAR, and PSN, with the full condition available on hover.
- Battle hover cards show your Pokémon's ability and its description, plus an opponent's possible Generation III abilities until battle events confirm the ability.

- Tower, Little Cup, and Randoms each have an independent browser save. A run checkpoint (team and next floor) is written only after a battle has a winner. Randoms generates the next floor's player team when a battle is won and saves it with the checkpoint, so continuing or moving to the next floor uses that team rather than rerolling at battle start. The opponent still gets a fresh team each floor. Random teams use up to four distinct, Generation III-legal moves per Pokémon, filling all four when the species has enough eligible moves; Ditto and Unown can have fewer. Filler moves prefer one-turn STAB, then status, then spread attacks, followed by other eligible one-turn moves. The final generated fallback selects STAB and an available spread attack before prioritized status, then fills remaining slots with eligible one-turn moves. Charge and recharge moves are excluded. Reloading after a completed win prompts to continue at that checkpoint or close the run; closing the site preserves it, while returning to the team builder closes the run. An unfinished battle is not saved and can be retried from the last completed floor.
- Metronome Tower has an independent browser save and follows the same completed-battle checkpoint flow. Its generated teams contain six unique, fully evolved Pokémon at level 50, each with only Metronome, a Leppa Berry, no EVs, and a neutral nature. The next player team is generated on a win and saved for the next floor; opponents receive a fresh team each floor.
- Every Pokémon entering a battle is set to maximum friendship (255), for every facility.
- Active battles are kept in server memory and end when the server restarts; the last completed-battle checkpoint remains available in the browser.

The simulator uses Showdown's `[Gen 3] Custom Game` format so all Generation 3 species are available rather than applying a competitive tier banlist. Teams may contain one to six unique species (Metronome Tower requires six); facility levels are 5 for Little Cup and 50 for the other facilities. The app enforces these limits and a 508-EV cap while leaving battle resolution, move effects, status, stat stages, switching, and end-of-battle handling to Showdown. The field indicator reflects Trick Room if present in the engine state, but Trick Room is not a Generation 3 move.

All rights and copyright to Nintendo and Pokemon Company. I do not own pokemon in any way shape or form. All assets pulled from online sources.
