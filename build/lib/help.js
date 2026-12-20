"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var help_exports = {};
__export(help_exports, {
  COMMANDS: () => COMMANDS,
  HELP: () => HELP
});
module.exports = __toCommonJS(help_exports);
const COMMANDS = [
  { command: "help", write: false },
  { command: "getHealth", write: false },
  { command: "getChildren", write: false },
  { command: "getChildFolders", write: false },
  { command: "getDevices", write: false }
];
const HELP = `ioBroker.familylink: reads and controls Google Family Link (supervised children, their devices, screen time, apps, location, requests). Everything is controlled through states below familylink.<n>.children.<name>; the commands only list what exists.
Commands (sendTo familylink.0):
- getChildren {}: the supervised children; answer [{label, value}] with value = Google id of the child
- getChildFolders {}: the supervised children; answer [{label, value}] with value = full object id, e.g. familylink.0.children.Name
- getDevices {child?}: the devices, child = Google id of a child to list only its devices; answer [{label, value}] with value = device id ('' = any device)
- getHealth {lang?}: findings for the system health of admin (login, configuration); answer [{check, severity, lens, title, message}]
- help {}: this text; answer {help, commands}
To act, write the command states: e.g. children.<name>.devices.<device>.locked, .addBonus, .dailyLimit, children.<name>.apps.<app>.blocked, children.<name>.requests.<n>.approve / .deny. Approving requests and unlocking devices should only be done on the explicit request of a parent.`;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  COMMANDS,
  HELP
});
//# sourceMappingURL=help.js.map
