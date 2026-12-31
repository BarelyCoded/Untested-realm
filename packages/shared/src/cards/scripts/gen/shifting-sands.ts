import { registerScript, getScript } from '../registry'
import { getCard } from '../../db'
import { makeCtx } from '../../../engine/effects'
import { nearbySquaresW, siteAt } from '../../../engine/grid'

// 'Genesis → Reactivate the Genesis abilities of your nearby Deserts.'
registerScript('Shifting Sands', {
  genesis: (ctx) => {
    const self = ctx.state.sites[ctx.sourceId]
    if (!self) return
    for (const sq of nearbySquaresW(ctx.state, self.x, self.y)) {
      const s = siteAt(ctx.state, sq.x, sq.y)
      if (!s || s.id === self.id || s.controller !== ctx.controller || s.isRubble) continue
      if (!/desert/i.test(s.name) && !getCard(s.name).subtypes.includes('Desert')) continue
      const g = getScript(s.name)?.genesis
      if (!g) continue
      // say WHICH Desert woke: its Genesis may ask for a target, and the player must be able to tell that
      // prompt ("which site does it hit?") from a choice of Desert — every nearby Desert fires, none is chosen
      const asked = new Set(ctx.state.prompts.map((p) => p.id))
      ctx.log(`Shifting Sands reactivates ${s.name}'s Genesis.`)
      g(makeCtx(ctx.state, s.id, ctx.controller, []))
      for (const p of ctx.state.prompts) if (!asked.has(p.id) && !p.title.startsWith('Shifting Sands')) p.title = `Shifting Sands reactivates ${p.title}`
    }
  },
})
