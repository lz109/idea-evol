export const INTERVENTION_MS = 15 * 60 * 1000;
export const CLOSING_AFTER_MS = 12 * 60 * 1000;
export function localTestControlsEnabled(env = process.env) {
  return env.NODE_ENV !== 'production' && env.LOCAL_TEST_CONTROLS === '1';
}
export function startIntervention(state, time = Date.now()) {
  state.intervention ||= {startedAt: new Date(time).toISOString(), closingAt: new Date(time + CLOSING_AFTER_MS).toISOString(), endsAt: new Date(time + INTERVENTION_MS).toISOString()};
}
export function interventionPhase(state, time = Date.now()) {
  if (!state.intervention) return 'oriented';
  if (time >= Date.parse(state.intervention.endsAt)) return 'ended';
  return time >= Date.parse(state.intervention.closingAt) ? 'closing' : 'oriented';
}
export function freeHistory(state) {
  return [{role:'user',content:`我的已提交想法V1：\n${state.versions.v1.text}`}, ...state.messages.filter(m => m.phase === 'chat').map(({role,content}) => ({role,content}))];
}
