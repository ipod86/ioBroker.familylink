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
var health_exports = {};
__export(health_exports, {
  healthFindings: () => healthFindings
});
module.exports = __toCommonJS(health_exports);
function healthFindings(s) {
  const findings = [];
  if (!s.hasAccount) {
    findings.push({
      check: "accountMissing",
      severity: "error",
      lens: "config",
      title: { en: "Family Link: no Google account", de: "Family Link: kein Google-Konto" },
      message: {
        en: "Enter the Google account and the password of a parent in the settings of the instance.",
        de: "Google-Konto und Passwort eines Elternteils in den Einstellungen der Instanz eintragen."
      }
    });
    return findings;
  }
  if (!s.loggedIn && s.failedLogins >= 2) {
    findings.push({
      check: "loginRejected",
      severity: "error",
      lens: "running",
      title: { en: "Family Link: Google login fails", de: "Family Link: Google-Anmeldung scheitert" },
      message: {
        en: `The login failed ${s.failedLogins} times in a row. Check the password, confirm the login on the phone when Google asks (state info.loginPageText) or start the login again with info.login.`,
        de: `Die Anmeldung ist ${s.failedLogins}-mal hintereinander gescheitert. Passwort pr\xFCfen, die Anmeldung auf dem Handy best\xE4tigen, wenn Google fragt (Datenpunkt info.loginPageText), oder die Anmeldung mit info.login neu starten.`
      }
    });
  }
  if (s.loggedIn && s.polled && s.children === 0) {
    findings.push({
      check: "noChildren",
      severity: "warning",
      lens: "config",
      title: { en: "Family Link: no supervised child", de: "Family Link: kein betreutes Kind" },
      message: {
        en: "Family Link lists no supervised child for this Google account. Use the account of a parent of the family group.",
        de: "Family Link meldet f\xFCr dieses Google-Konto kein betreutes Kind. Das Konto eines Elternteils der Familiengruppe verwenden."
      }
    });
  }
  if (s.placesInstance && s.placesRows > 0 && !s.placesExists) {
    findings.push({
      check: "placesMissing",
      severity: "warning",
      lens: "config",
      subject: `system.adapter.${s.placesInstance}`,
      title: { en: "Family Link: places instance missing", de: "Family Link: places-Instanz fehlt" },
      message: {
        en: `The locations go to ${s.placesInstance}, but this instance does not exist. Choose another instance in the settings or install places.`,
        de: `Die Standorte gehen an ${s.placesInstance}, diese Instanz gibt es aber nicht. In den Einstellungen eine andere Instanz w\xE4hlen oder places installieren.`
      }
    });
  }
  return findings;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  healthFindings
});
//# sourceMappingURL=health.js.map
