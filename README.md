# Baby Brain

**A brain is growing up in public.** A newborn AI is born when a Solana memecoin launches and develops in front of everyone: gestation → birth → infancy → toddlerhood → childhood → emerging self-awareness. It keeps a first-person journal built from its real memories, and each milestone gives it a concrete new behaviour. Every action is linked to proof, and a deterministic Guardian checks every move it makes with the treasury. Growing up never grants it more financial authority.

- Spec: [`BABY_BRAIN_SPEC.md`](./BABY_BRAIN_SPEC.md)
- **Setup, env vars, sim & live modes, Replit deploy: [`SETUP.md`](./SETUP.md)**

Quick start (sim, no keys needed):

```bash
cp .env.example .env     # set DATABASE_URL + ADMIN_TOKEN
npm ci
npm run build && npm start   # http://localhost:5000; with SIM_PROFILE=arc + SIM_AUTOSTART=true the full arc plays by itself (~17 min)
npm test
```
