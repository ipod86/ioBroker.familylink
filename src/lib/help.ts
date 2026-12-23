/** The commands `onMessage` answers; `write` = it changes something */
export const COMMANDS: { command: string; write: boolean }[] = [
	{ command: 'help', write: false },
	{ command: 'getHealth', write: false },
	{ command: 'getChildren', write: false },
	{ command: 'getChildFolders', write: false },
	{ command: 'getDevices', write: false },
	{ command: 'checkPin', write: false },
];

/** Plain English description of the adapter and its commands for AI agents */
export const HELP = `ioBroker.familylink: reads and controls Google Family Link (supervised children, their devices, screen time, apps, location, requests). Everything is controlled through states below familylink.<n>.children.<name>; the commands only list what exists.
Commands (sendTo familylink.0):
- getChildren {}: the supervised children; answer [{label, value}] with value = Google id of the child
- getChildFolders {}: the supervised children; answer [{label, value}] with value = full object id, e.g. familylink.0.children.Name
- getDevices {child?}: the devices, child = Google id of a child to list only its devices; answer [{label, value}] with value = device id ('' = any device)
- getHealth {}: findings for the system health of admin (login, configuration), texts in all languages; answer [{check, severity, lens, title, message}]
- checkPin {pin}: checks the PIN of the widget (setting widgetPin); answer {ok, wait?} with wait = seconds until a new try is accepted after too many wrong PINs
- help {}: this text; answer {help, commands}
To act, write the command states: e.g. children.<name>.devices.<device>.locked, .addBonus, .dailyLimit, children.<name>.apps.<app>.blocked, children.<name>.requests.<n>.approve / .deny. Approving requests and unlocking devices should only be done on the explicit request of a parent.`;
