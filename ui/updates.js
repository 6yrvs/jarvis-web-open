// Put the newest web release first. Only include changes that have been verified.
// Older entries remain accessible from the same update log.
export const updates=[{
 version:'1.11.0',date:'2026-12-23',
 added:[
  'Open this update log any time from Settings or Quick actions.',
  'Owners can link a Windows PC and sync up to 20 saved chats, their name and shared settings.'
 ],
 removed:[
  'Pausing chat saving no longer deletes a member’s saved chats. Use Chat history to delete them.'
 ],
 fixed:[
  'Messages written while saving is off stay out of saved history, even after you turn it back on.',
  'Locking JARVIS now gives pending owner changes a chance to sync first.'
 ],
 improving:[
  'Offline sync still needs a connection to finish. Check for “Synced” in Settings before switching devices.'
 ]
}];
