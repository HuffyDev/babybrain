# Baby Brain

**A brain is growing up in public.** A newborn AI is born when a Solana memecoin launches and develops in front of everyone: gestation → birth → infancy → toddlerhood → childhood → emerging self-awareness. It keeps a first-person journal built from its real memories, and each milestone gives it a concrete new behaviour. Every action is linked to proof, and a deterministic Guardian checks every move it makes with the treasury. Growing up never grants it more financial authority.

- Spec: [`BABY_BRAIN_SPEC.md`](./BABY_BRAIN_SPEC.md)
- **Setup, env vars, sim & live modes, Replit deploy: [`SETUP.md`](./SETUP.md)**

Quick start (sim, no keys needed):

```bash
cp .env.example .env     # set DATABASE_URL + ADMIN_TOKEN
npm ci
npm run build && npm start   # http://localhost:5000; with SIM_PROFILE=arc + SIM_AUTOSTART=true a full term plays by itself (about 10–15 min to birth)
npm test
```

## How it grows (vault mode, the default)

`GROWTH_MODE=vault`. Development is not on a clock. It is the share of token supply held in active locks:

1. **Nourishment**: trades pay creator fees to the project wallet; a fixed job claims them.
2. **Feedings**: up to `FEED_SHARE` (75%) of claimed fees buys the token. Every feeding passes the kill switch, the spending limits in `server/config/limits.ts` and the Guardian before it is signed.
3. **The Womb**: every purchase is locked for `LOCK_DAYS` (365).
4. **Weeks**: each `WEEK_PCT` (0.25%) of supply in active locks is one week of gestation. 40 weeks (10%) is birth. When a lock opens, the week can slip back.

Each week reached is recorded once, unlocks what Baby can sense that week (`server/config/gestation.ts`), and gets a journal entry written from real data. Baby can chat and post only after birth. No week grants any authority over money: the model never decides, sizes or triggers a feeding.

**Not built yet: live fee claiming and locking.** In `MODE=live` the executor has no `claimFees`/`lock`, so no feedings happen and the week stays at 0 (the server warns at boot). Wiring it means claiming creator fees and locking each purchase in an escrow program (for example Jupiter Lock), with that program added to the allowed-programs list. The simulation implements both with simulated transactions.

In the simulation, fee income is exaggerated (`SIM_FEE_RATE`, default 8% of volume) so a full term fits one run; feedings are still paced by the real limits. `GROWTH_MODE=clock` restores the earlier time-based arc.
