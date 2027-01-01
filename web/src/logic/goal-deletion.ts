// Only local drafts can be removed. An unseen balance is never proof of zero.
export type PlanState = {kind:'draft'} | {kind:'linked'|'pending'|'unknown'}
export function deleteDraft<T extends PlanState>(goals:readonly T[], selected:number, confirmed:T) {
  if (!Number.isSafeInteger(selected) || selected<0 || goals[selected]!==confirmed ||
      confirmed?.kind!=='draft') return null
  return goals.filter((_,i)=>i!==selected)
}
