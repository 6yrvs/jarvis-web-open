// Put the newest web release first. Only include changes that have been verified.
// Older entries remain accessible from the same update log.
export const updates=[{
 version:'1.21.0',date:'2027-01-02',
 added:[
  'Open ULTRON directly at /ultron with your owner password. Use Web for writing or Laptop for paired PC controls.',
  'Ask either assistant to draft coursework in Word. Quick actions → Coursework accepts a brief, a draft and your sources. Check word count, missing criterion labels and evidence before using your copy.'
 ]
},{
 version:'1.20.0',date:'2027-01-01',
 added:[
  'Open Quick actions → Coursework to compare your draft with a brief, add revision prompts and download an editable plan. The comparison runs in your browser.',
  'Paired owners can view PC activity in ULTRON → Laptop. To share progress, open Actions → Phone dashboard on Windows. Sharing starts off. Each stop request is tied to a single run.'
 ]
},{
 version:'1.18.5',date:'2026-12-29',
 added:[
  'ULTRON Desktop → Phone can remember one browser. Choose Remember this phone before linking. After signing in as owner, open ULTRON → Laptop on that browser to reconnect without another code.',
  'Pause reconnect or forget your phone from the laptop. Access expires after 90 days without reconnecting. Roblox previews and permission to close Roblox apply only to the original link.'
 ]
},{
 version:'1.18.4',date:'2026-12-28',
 fixed:[
  'JARVIS Desktop opens the full sign-in screen and Workspace again, including after an update. ULTRON can still use the Windows helper. You can choose the compact interface in Settings → Windows mode.',
  'ULTRON recognises “Start overnight” directly. It waits up to 30 seconds for a previous Xternal window to close and shows startup errors in the desktop result and at the top of the Fisch log.'
 ]
},{
 version:'1.18.3',date:'2026-12-28',
 fixed:[
  'JARVIS Desktop checks for a missing Windows helper even when the app is up to date. Check now can restore a verified copy for ULTRON and Fisch.',
  'Fixed a download check that could leave the Windows helper missing after a restart. Fisch now distinguishes sign-in, connection, file and verification failures in its local log.'
 ]
},{
 version:'1.18.2',date:'2026-12-28',
 fixed:[
  'ULTRON Desktop reads the Windows helper response directly and retries a temporary startup check once. Start here waits up to 15 seconds for a manually opened Roblox Player.',
  'The Fisch panel and local log now distinguish a missing game window, a Windows check failure and an Xternal launch problem. The failure notification still says “Stopped working.”',
  'The linked Laptop view points to the local log. Windows error details stay on the laptop.'
 ]
},{
 version:'1.18.1',date:'2026-12-28',
 added:[
  'Paste a whole plan into J.A.R.V.I.S. or ULTRON. The message box grows as you type, then scrolls vertically. Shift + Enter adds a line and Enter sends.',
  'Very long messages use extra AI requests to summarise sections before combining the answer. You can stop while it reads.',
  'Laptop controls move long plans into Web for review before any steps can run.'
 ]
},{
 version:'1.18.0',date:'2026-12-28',
 added:[
  'Pair a Windows 1.18.0 session to use Start overnight. The laptop opens Fisch if Roblox is closed, then checks Xternal for an equipped rod.',
  'See the last catch or loss, scheduled restarts and recovery stage. Switch smart recovery on or off within your laptop permissions.'
 ],
 improving:['Windows actions still depend on your local Xternal setup. Test the shortcuts on your laptop before leaving a session unattended.']
},{
 version:'1.17.2',date:'2026-12-28',
 added:[
  'Open ULTRON → Laptop for Fisch progress, recent sessions and goal alerts. With permission, one read-only report remains available for 24 hours after upload.',
  'Ask for your level or request a single encrypted Roblox preview. Turn these on separately on your laptop. No continuous video or AI planning is required.'
 ],
 improving:['The Windows reader checks two versions of the same image. If the level is unclear, the last successful check remains dated.']
},{
 version:'1.17.1',date:'2026-12-28',
 added:[
  'Type or speak commands from ULTRON → Laptop. Launch Fisch and Volleyball Legends by name, choose from public Roblox matches or paste a game link or place ID.',
  'See the state of the Xternal app you authorised in Windows. Start, stop or restart that app from a paired phone. Unattended recovery is an optional desktop setting.'
 ],
 improving:['A Roblox window confirms the player opened. The game and any account prompts still need checking.']
},{
 version:'1.17.0',date:'2026-12-28',
 added:[
  'Owners can open ULTRON from Home or Tools. Choose Web to plan tasks, take notes and create files with text or voice.',
  'Choose Laptop and enter the code from ULTRON on Windows. Launch supported apps, adjust volume and control Spotify. Stop remaining steps or disconnect from either device.'
 ],
 improving:['Phone control needs an unlocked laptop with ULTRON running. The phone receives task status only.']
},{
 version:'1.14.0',date:'2026-12-24',
 added:[
  'Owner accounts now have Voice Operator. Click the mic beside Operator, say your goal and pause. Groq turns your request into a plan. Review it before choosing Run steps.',
  'On the web, try “Search for cash flow examples and draft a revision note”. Use the Windows app to control PC windows.'
 ],
 fixed:[
  'Longer voice instructions keep the microphone active until you finish, cancel or reach the recording limit.'
 ]
},{
 version:'1.13.3',date:'2026-12-23',
 fixed:[
  'Owner AI requests no longer use the guest and member allowance. Guest and member limits stay the same.'
 ]
},{
 version:'1.13.2',date:'2026-12-23',
 fixed:[
  'Operator now checks common arithmetic formats and calculates the answer itself. New goal stays clear of Pause when a run finishes.'
 ],
 added:[
  'Owners can plan simple calculations and literal notes without spending shared AI units. Enter one step per line, such as 18 * 7 or “Note: Review cash flow”.'
 ]
},{
 version:'1.13.1',date:'2026-12-23',
 added:[
  'After owner sign-in, open Operator from the top bar or type “Operator, plan my revision”. Give Groq a goal by text or voice and review the steps before starting.',
  'The owner can combine tasks, a timer, web searches, calculations, notes and downloadable Word, PowerPoint or Excel drafts in one plan.',
  'The owner can pause between actions, skip a step or change the remaining plan. Completed steps stay visible in the panel.'
 ],
 improving:[
  'Operator is restricted to the owner and loads on demand. Closing it cancels pending steps and releases temporary downloads.'
 ]
},{
 version:'1.12.0',date:'2026-12-23',
 added:[
  'Personalisation can learn your preferred reply style and recall a relevant saved chat when you opt in.',
  'Study a topic with flashcards and a self-marked quiz. Repeat only the questions you missed.',
  'Deep research compares multiple sources and includes numbered references.',
  'Edit Word and PowerPoint text on this device and save a new copy.',
  'Enable Interrupt by speaking for hands-free conversations. A local voice can take over if Fish Audio fails.',
  'Health check shows recent issues and suggests fixes without sending an error report.'
 ],
 improving:[
  'Document tools load on demand. Idle audio is released automatically.'
 ]
},{
 version:'1.11.2',date:'2026-12-23',
 added:[
  'The website and Windows app now share the name J.A.R.V.I.S.',
  'You can type “J.A.R.V.I.S., add task Read a chapter” or keep using “Jarvis”.'
 ],
 fixed:[
  'J.A.R.V.I.S. reads its name aloud as one word. Your spoken wake phrase stays the same.'
 ]
},{
 version:'1.11.1',date:'2026-12-23',
 added:[
  'Find the version and update log in Settings or Quick actions.',
  'Owners can sync their name, settings and up to 20 saved chats with a linked Windows PC.'
 ],
 removed:[
  'Pausing chat saving no longer clears a member’s history. Delete chats from Chat history.'
 ],
 fixed:[
  'Messages written while saving is off stay out of saved chats.',
  'J.A.R.V.I.S. tries to sync the latest owner edits before locking.',
  'Leaving the sign-in page open during an update won’t skip this log.'
 ],
 improving:[
  'Owner sync retries when you reconnect. Check for “Synced” in Settings before switching devices.'
 ]
}];
