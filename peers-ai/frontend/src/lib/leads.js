// What a person told us, in plain words. Used on Leads, Lists, Campaigns and Call history.
export const LEAD = {
  new: { label: 'Not called yet', color: 'gray', help: 'Nobody has called this person yet.' },
  interested: { label: 'Interested', color: 'green', help: 'Shared a need or wants the app. Follow up with these people first.' },
  call_back: { label: 'Call back later', color: 'amber', help: 'Was busy. Call again at the time they gave.' },
  not_interested: { label: 'Not interested', color: 'red', help: 'Said no.' },
  do_not_call: { label: 'Do not call', color: 'red', help: 'Asked us to stop calling. Campaigns always skip them.' },
  wrong_number: { label: 'Wrong number', color: 'gray', help: 'Not the right person or number. Campaigns skip them.' },
  no_answer: { label: 'No answer', color: 'blue', help: 'Did not pick up, or the call could not be made.' },
  unclear: { label: 'Not clear', color: 'violet', help: 'Too little was said to know. Listen to the call or call again.' },
}
export const LEAD_KEYS = Object.keys(LEAD)
// Results only a campaign row can have (before or instead of a lead status).
export const ROW = { waiting: { label: 'Waiting', color: 'gray' }, calling: { label: 'Calling now', color: 'amber' }, skipped: { label: 'Skipped', color: 'gray' }, failed: { label: 'Could not call', color: 'red' } }
export const resultInfo = (k) => LEAD[k] || ROW[k] || { label: k ? k.replace(/_/g, ' ') : '—', color: 'gray' }
export const APP = { wish_posted: 'Posted a wish', installed: 'Installed the app', will_download_later: 'Will download later', not_agreed: 'Did not agree' }
