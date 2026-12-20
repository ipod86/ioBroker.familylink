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
const TEXTS = {
  accountMissing: {
    title: {
      en: "Family Link: no Google account",
      de: "Family Link: kein Google-Konto",
      ru: "Family Link: \u043D\u0435\u0442 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 Google",
      pt: "Family Link: sem conta Google",
      nl: "Family Link: geen Google-account",
      fr: "Family Link : aucun compte Google",
      it: "Family Link: nessun account Google",
      es: "Family Link: sin cuenta de Google",
      pl: "Family Link: brak konta Google",
      uk: "Family Link: \u043D\u0435\u043C\u0430\u0454 \u043E\u0431\u043B\u0456\u043A\u043E\u0432\u043E\u0433\u043E \u0437\u0430\u043F\u0438\u0441\u0443 Google",
      "zh-cn": "Family Link\uFF1A\u6CA1\u6709 Google \u8D26\u53F7"
    },
    message: {
      en: "Enter the Google account and the password of a parent in the settings of the instance.",
      de: "Google-Konto und Passwort eines Elternteils in den Einstellungen der Instanz eintragen.",
      ru: "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442 Google \u0438 \u043F\u0430\u0440\u043E\u043B\u044C \u043E\u0434\u043D\u043E\u0433\u043E \u0438\u0437 \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u0435\u0439 \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430.",
      pt: "Introduza a conta Google e a palavra-passe de um dos pais nas defini\xE7\xF5es da inst\xE2ncia.",
      nl: "Vul het Google-account en het wachtwoord van een ouder in bij de instellingen van de instantie.",
      fr: "Saisissez le compte Google et le mot de passe d'un parent dans les r\xE9glages de l'instance.",
      it: "Inserisci l'account Google e la password di un genitore nelle impostazioni dell'istanza.",
      es: "Introduzca la cuenta de Google y la contrase\xF1a de un padre o madre en los ajustes de la instancia.",
      pl: "Wpisz konto Google i has\u0142o rodzica w ustawieniach instancji.",
      uk: "\u0423\u043A\u0430\u0436\u0456\u0442\u044C \u043E\u0431\u043B\u0456\u043A\u043E\u0432\u0438\u0439 \u0437\u0430\u043F\u0438\u0441 Google \u0456 \u043F\u0430\u0440\u043E\u043B\u044C \u043E\u0434\u043D\u043E\u0433\u043E \u0437 \u0431\u0430\u0442\u044C\u043A\u0456\u0432 \u0443 \u043D\u0430\u043B\u0430\u0448\u0442\u0443\u0432\u0430\u043D\u043D\u044F\u0445 \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430.",
      "zh-cn": "\u8BF7\u5728\u5B9E\u4F8B\u8BBE\u7F6E\u4E2D\u8F93\u5165\u5BB6\u957F\u7684 Google \u8D26\u53F7\u548C\u5BC6\u7801\u3002"
    }
  },
  browserLibrary: {
    title: {
      en: "Family Link: Chrome cannot start, a system library is missing",
      de: "Family Link: Chrome startet nicht, eine Systembibliothek fehlt",
      ru: "Family Link: Chrome \u043D\u0435 \u0437\u0430\u043F\u0443\u0441\u043A\u0430\u0435\u0442\u0441\u044F, \u043D\u0435\u0442 \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u0439 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438",
      pt: "Family Link: o Chrome n\xE3o inicia, falta uma biblioteca do sistema",
      nl: "Family Link: Chrome start niet, er ontbreekt een systeembibliotheek",
      fr: "Family Link : Chrome ne d\xE9marre pas, une biblioth\xE8que syst\xE8me manque",
      it: "Family Link: Chrome non si avvia, manca una libreria di sistema",
      es: "Family Link: Chrome no arranca, falta una biblioteca del sistema",
      pl: "Family Link: Chrome si\u0119 nie uruchamia, brakuje biblioteki systemowej",
      uk: "Family Link: Chrome \u043D\u0435 \u0437\u0430\u043F\u0443\u0441\u043A\u0430\u0454\u0442\u044C\u0441\u044F, \u0431\u0440\u0430\u043A\u0443\u0454 \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u0457 \u0431\u0456\u0431\u043B\u0456\u043E\u0442\u0435\u043A\u0438",
      "zh-cn": "Family Link\uFF1AChrome \u65E0\u6CD5\u542F\u52A8\uFF0C\u7F3A\u5C11\u7CFB\u7EDF\u5E93"
    },
    message: {
      en: "Chrome for the Google login cannot load the library {lib} of the system. This is typical for Docker containers and minimal systems: install the libraries Chrome needs with the package manager of the system (see the section Docker in the README), or enter the path of a Chrome or Chromium of the system in the instance settings.",
      de: "Chrome f\xFCr die Google-Anmeldung kann die Systembibliothek {lib} nicht laden. Das ist typisch f\xFCr Docker-Container und schlanke Systeme: die Bibliotheken, die Chrome braucht, \xFCber die Paketverwaltung des Systems installieren (siehe Abschnitt Docker in der README) oder in den Instanz-Einstellungen den Pfad zu einem Chrome oder Chromium des Systems eintragen.",
      ru: "Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0430 \u0432 Google \u043D\u0435 \u043C\u043E\u0436\u0435\u0442 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u0443\u044E \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0443 {lib}. \u042D\u0442\u043E \u0442\u0438\u043F\u0438\u0447\u043D\u043E \u0434\u043B\u044F \u043A\u043E\u043D\u0442\u0435\u0439\u043D\u0435\u0440\u043E\u0432 Docker \u0438 \u043C\u0438\u043D\u0438\u043C\u0430\u043B\u044C\u043D\u044B\u0445 \u0441\u0438\u0441\u0442\u0435\u043C: \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u043D\u0443\u0436\u043D\u044B\u0435 Chrome \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438 \u0447\u0435\u0440\u0435\u0437 \u043C\u0435\u043D\u0435\u0434\u0436\u0435\u0440 \u043F\u0430\u043A\u0435\u0442\u043E\u0432 \u0441\u0438\u0441\u0442\u0435\u043C\u044B (\u0441\u043C. \u0440\u0430\u0437\u0434\u0435\u043B Docker \u0432 README) \u0438\u043B\u0438 \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u043F\u0443\u0442\u044C \u043A \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u043C\u0443 Chrome \u0438\u043B\u0438 Chromium.",
      pt: "O Chrome para o in\xEDcio de sess\xE3o no Google n\xE3o consegue carregar a biblioteca do sistema {lib}. Isto \xE9 t\xEDpico de contentores Docker e sistemas m\xEDnimos: instale as bibliotecas de que o Chrome precisa com o gestor de pacotes do sistema (ver a sec\xE7\xE3o Docker no README) ou indique nas defini\xE7\xF5es da inst\xE2ncia o caminho de um Chrome ou Chromium do sistema.",
      nl: "Chrome voor het aanmelden bij Google kan de systeembibliotheek {lib} niet laden. Dat is typisch voor Docker-containers en minimale systemen: installeer de bibliotheken die Chrome nodig heeft met het pakketbeheer van het systeem (zie de sectie Docker in de README) of vul in de instantie-instellingen het pad naar een Chrome of Chromium van het systeem in.",
      fr: "Chrome pour la connexion \xE0 Google ne peut pas charger la biblioth\xE8que syst\xE8me {lib}. C'est typique des conteneurs Docker et des syst\xE8mes minimaux : installez les biblioth\xE8ques dont Chrome a besoin avec le gestionnaire de paquets du syst\xE8me (voir la section Docker du README) ou indiquez dans les r\xE9glages de l'instance le chemin d'un Chrome ou Chromium du syst\xE8me.",
      it: "Chrome per l'accesso a Google non riesce a caricare la libreria di sistema {lib}. \xC8 tipico dei container Docker e dei sistemi minimi: installa le librerie di cui Chrome ha bisogno con il gestore pacchetti del sistema (vedi la sezione Docker nel README) oppure inserisci nelle impostazioni dell'istanza il percorso di un Chrome o Chromium di sistema.",
      es: "Chrome para iniciar sesi\xF3n en Google no puede cargar la biblioteca del sistema {lib}. Es t\xEDpico de contenedores Docker y sistemas m\xEDnimos: instale las bibliotecas que necesita Chrome con el gestor de paquetes del sistema (ver la secci\xF3n Docker del README) o indique en los ajustes de la instancia la ruta de un Chrome o Chromium del sistema.",
      pl: "Chrome do logowania w Google nie mo\u017Ce za\u0142adowa\u0107 biblioteki systemowej {lib}. To typowe dla kontener\xF3w Docker i minimalnych system\xF3w: zainstaluj biblioteki potrzebne Chrome mened\u017Cerem pakiet\xF3w systemu (zob. sekcj\u0119 Docker w README) lub wpisz w ustawieniach instancji \u015Bcie\u017Ck\u0119 do systemowego Chrome lub Chromium.",
      uk: "Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0443 \u0432 Google \u043D\u0435 \u043C\u043E\u0436\u0435 \u0437\u0430\u0432\u0430\u043D\u0442\u0430\u0436\u0438\u0442\u0438 \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u0443 \u0431\u0456\u0431\u043B\u0456\u043E\u0442\u0435\u043A\u0443 {lib}. \u0426\u0435 \u0442\u0438\u043F\u043E\u0432\u043E \u0434\u043B\u044F \u043A\u043E\u043D\u0442\u0435\u0439\u043D\u0435\u0440\u0456\u0432 Docker \u0456 \u043C\u0456\u043D\u0456\u043C\u0430\u043B\u044C\u043D\u0438\u0445 \u0441\u0438\u0441\u0442\u0435\u043C: \u0432\u0441\u0442\u0430\u043D\u043E\u0432\u0456\u0442\u044C \u043F\u043E\u0442\u0440\u0456\u0431\u043D\u0456 Chrome \u0431\u0456\u0431\u043B\u0456\u043E\u0442\u0435\u043A\u0438 \u043C\u0435\u043D\u0435\u0434\u0436\u0435\u0440\u043E\u043C \u043F\u0430\u043A\u0435\u0442\u0456\u0432 \u0441\u0438\u0441\u0442\u0435\u043C\u0438 (\u0434\u0438\u0432. \u0440\u043E\u0437\u0434\u0456\u043B Docker \u0443 README) \u0430\u0431\u043E \u0432\u043A\u0430\u0436\u0456\u0442\u044C \u0443 \u043D\u0430\u043B\u0430\u0448\u0442\u0443\u0432\u0430\u043D\u043D\u044F\u0445 \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u0448\u043B\u044F\u0445 \u0434\u043E \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u0433\u043E Chrome \u0430\u0431\u043E Chromium.",
      "zh-cn": "\u7528\u4E8E Google \u767B\u5F55\u7684 Chrome \u65E0\u6CD5\u52A0\u8F7D\u7CFB\u7EDF\u5E93 {lib}\u3002\u8FD9\u5728 Docker \u5BB9\u5668\u548C\u7CBE\u7B80\u7CFB\u7EDF\u4E2D\u5F88\u5E38\u89C1\uFF1A\u8BF7\u4F7F\u7528\u7CFB\u7EDF\u7684\u5305\u7BA1\u7406\u5668\u5B89\u88C5 Chrome \u6240\u9700\u7684\u5E93\uFF08\u53C2\u89C1 README \u4E2D\u7684 Docker \u90E8\u5206\uFF09\uFF0C\u6216\u5728\u5B9E\u4F8B\u8BBE\u7F6E\u4E2D\u586B\u5199\u7CFB\u7EDF\u4E2D Chrome \u6216 Chromium \u7684\u8DEF\u5F84\u3002"
    }
  },
  browserMissing: {
    title: {
      en: "Family Link: Chrome for the login is missing",
      de: "Family Link: Chrome f\xFCr die Anmeldung fehlt",
      ru: "Family Link: \u043D\u0435\u0442 Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0430",
      pt: "Family Link: falta o Chrome para o in\xEDcio de sess\xE3o",
      nl: "Family Link: Chrome voor het aanmelden ontbreekt",
      fr: "Family Link : Chrome pour la connexion est absent",
      it: "Family Link: manca Chrome per l'accesso",
      es: "Family Link: falta Chrome para iniciar sesi\xF3n",
      pl: "Family Link: brak Chrome do logowania",
      uk: "Family Link: \u043D\u0435\u043C\u0430\u0454 Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0443",
      "zh-cn": "Family Link\uFF1A\u7F3A\u5C11\u7528\u4E8E\u767B\u5F55\u7684 Chrome"
    },
    message: {
      en: "The adapter needs Chrome to log in to Google and could not start it. Chrome is installed together with the adapter: install the adapter again, or enter the path of a Chrome or Chromium of the system in the instance settings (needed on 32-bit ARM, e.g. Raspberry Pi OS 32-bit).",
      de: "Der Adapter braucht Chrome f\xFCr die Google-Anmeldung und konnte es nicht starten. Chrome wird zusammen mit dem Adapter installiert: den Adapter neu installieren oder in den Instanz-Einstellungen den Pfad zu einem Chrome oder Chromium des Systems eintragen (n\xF6tig auf 32-Bit-ARM, z. B. Raspberry Pi OS 32-Bit).",
      ru: "\u0410\u0434\u0430\u043F\u0442\u0435\u0440\u0443 \u043D\u0443\u0436\u0435\u043D Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0430 \u0432 Google, \u043D\u043E \u0435\u0433\u043E \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C. Chrome \u0443\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u0432\u043C\u0435\u0441\u0442\u0435 \u0441 \u0430\u0434\u0430\u043F\u0442\u0435\u0440\u043E\u043C: \u043F\u0435\u0440\u0435\u0443\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0430\u0434\u0430\u043F\u0442\u0435\u0440 \u0438\u043B\u0438 \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u043F\u0443\u0442\u044C \u043A \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u043C\u0443 Chrome \u0438\u043B\u0438 Chromium (\u043D\u0443\u0436\u043D\u043E \u043D\u0430 32-\u0431\u0438\u0442\u043D\u043E\u043C ARM, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 Raspberry Pi OS 32-bit).",
      pt: "O adaptador precisa do Chrome para iniciar sess\xE3o no Google e n\xE3o o conseguiu iniciar. O Chrome \xE9 instalado com o adaptador: reinstale o adaptador ou indique nas defini\xE7\xF5es da inst\xE2ncia o caminho de um Chrome ou Chromium do sistema (necess\xE1rio em ARM de 32 bits, p. ex. Raspberry Pi OS 32 bits).",
      nl: "De adapter heeft Chrome nodig om bij Google aan te melden en kon het niet starten. Chrome wordt samen met de adapter ge\xEFnstalleerd: installeer de adapter opnieuw of vul in de instantie-instellingen het pad naar een Chrome of Chromium van het systeem in (nodig op 32-bit ARM, bijv. Raspberry Pi OS 32-bit).",
      fr: "L'adaptateur a besoin de Chrome pour se connecter \xE0 Google et n'a pas pu le d\xE9marrer. Chrome est install\xE9 avec l'adaptateur : r\xE9installez l'adaptateur ou indiquez dans les r\xE9glages de l'instance le chemin d'un Chrome ou Chromium du syst\xE8me (n\xE9cessaire sur ARM 32 bits, p. ex. Raspberry Pi OS 32 bits).",
      it: "L'adattatore ha bisogno di Chrome per accedere a Google e non \xE8 riuscito ad avviarlo. Chrome viene installato insieme all'adattatore: reinstalla l'adattatore oppure inserisci nelle impostazioni dell'istanza il percorso di un Chrome o Chromium di sistema (necessario su ARM a 32 bit, ad es. Raspberry Pi OS a 32 bit).",
      es: "El adaptador necesita Chrome para iniciar sesi\xF3n en Google y no pudo iniciarlo. Chrome se instala junto con el adaptador: reinstale el adaptador o indique en los ajustes de la instancia la ruta de un Chrome o Chromium del sistema (necesario en ARM de 32 bits, p. ej. Raspberry Pi OS de 32 bits).",
      pl: "Adapter potrzebuje Chrome do logowania w Google i nie m\xF3g\u0142 go uruchomi\u0107. Chrome instaluje si\u0119 razem z adapterem: zainstaluj adapter ponownie lub wpisz w ustawieniach instancji \u015Bcie\u017Ck\u0119 do systemowego Chrome lub Chromium (potrzebne na 32-bitowym ARM, np. Raspberry Pi OS 32-bit).",
      uk: "\u0410\u0434\u0430\u043F\u0442\u0435\u0440\u0443 \u043F\u043E\u0442\u0440\u0456\u0431\u0435\u043D Chrome \u0434\u043B\u044F \u0432\u0445\u043E\u0434\u0443 \u0432 Google, \u0430\u043B\u0435 \u0439\u043E\u0433\u043E \u043D\u0435 \u0432\u0434\u0430\u043B\u043E\u0441\u044F \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u0438. Chrome \u0432\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u044E\u0454\u0442\u044C\u0441\u044F \u0440\u0430\u0437\u043E\u043C \u0437 \u0430\u0434\u0430\u043F\u0442\u0435\u0440\u043E\u043C: \u043F\u0435\u0440\u0435\u0432\u0441\u0442\u0430\u043D\u043E\u0432\u0456\u0442\u044C \u0430\u0434\u0430\u043F\u0442\u0435\u0440 \u0430\u0431\u043E \u0432\u043A\u0430\u0436\u0456\u0442\u044C \u0443 \u043D\u0430\u043B\u0430\u0448\u0442\u0443\u0432\u0430\u043D\u043D\u044F\u0445 \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u0448\u043B\u044F\u0445 \u0434\u043E \u0441\u0438\u0441\u0442\u0435\u043C\u043D\u043E\u0433\u043E Chrome \u0430\u0431\u043E Chromium (\u043F\u043E\u0442\u0440\u0456\u0431\u043D\u043E \u043D\u0430 32-\u0431\u0456\u0442\u043D\u043E\u043C\u0443 ARM, \u043D\u0430\u043F\u0440. Raspberry Pi OS 32-bit).",
      "zh-cn": "\u9002\u914D\u5668\u9700\u8981 Chrome \u624D\u80FD\u767B\u5F55 Google\uFF0C\u4F46\u65E0\u6CD5\u542F\u52A8\u5B83\u3002Chrome \u968F\u9002\u914D\u5668\u4E00\u8D77\u5B89\u88C5\uFF1A\u8BF7\u91CD\u65B0\u5B89\u88C5\u9002\u914D\u5668\uFF0C\u6216\u5728\u5B9E\u4F8B\u8BBE\u7F6E\u4E2D\u586B\u5199\u7CFB\u7EDF\u4E2D Chrome \u6216 Chromium \u7684\u8DEF\u5F84\uFF0832 \u4F4D ARM \u4E0A\u9700\u8981\uFF0C\u4F8B\u5982 32 \u4F4D Raspberry Pi OS\uFF09\u3002"
    }
  },
  loginRejected: {
    title: {
      en: "Family Link: Google login fails",
      de: "Family Link: Google-Anmeldung scheitert",
      ru: "Family Link: \u0432\u0445\u043E\u0434 \u0432 Google \u043D\u0435 \u0443\u0434\u0430\u0451\u0442\u0441\u044F",
      pt: "Family Link: o in\xEDcio de sess\xE3o no Google falha",
      nl: "Family Link: aanmelden bij Google mislukt",
      fr: "Family Link : la connexion \xE0 Google \xE9choue",
      it: "Family Link: l'accesso a Google non riesce",
      es: "Family Link: falla el inicio de sesi\xF3n en Google",
      pl: "Family Link: logowanie do Google si\u0119 nie udaje",
      uk: "Family Link: \u0432\u0445\u0456\u0434 \u0443 Google \u043D\u0435 \u0432\u0434\u0430\u0454\u0442\u044C\u0441\u044F",
      "zh-cn": "Family Link\uFF1AGoogle \u767B\u5F55\u5931\u8D25"
    },
    message: {
      en: "The login failed {n} times in a row. Check the password, confirm the login on the phone when Google asks (state info.loginPageText) or start the login again with info.login.",
      de: "Die Anmeldung ist {n}-mal hintereinander gescheitert. Passwort pr\xFCfen, die Anmeldung auf dem Handy best\xE4tigen, wenn Google fragt (Datenpunkt info.loginPageText), oder die Anmeldung mit info.login neu starten.",
      ru: "\u0412\u0445\u043E\u0434 \u043D\u0435 \u0443\u0434\u0430\u043B\u0441\u044F {n} \u0440\u0430\u0437 \u043F\u043E\u0434\u0440\u044F\u0434. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C, \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u0432\u0445\u043E\u0434 \u043D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0435, \u043A\u043E\u0433\u0434\u0430 Google \u0441\u043F\u0440\u043E\u0441\u0438\u0442 (\u0441\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 info.loginPageText), \u0438\u043B\u0438 \u043D\u0430\u0447\u043D\u0438\u0442\u0435 \u0432\u0445\u043E\u0434 \u0437\u0430\u043D\u043E\u0432\u043E \u0447\u0435\u0440\u0435\u0437 info.login.",
      pt: "O in\xEDcio de sess\xE3o falhou {n} vezes seguidas. Verifique a palavra-passe, confirme o in\xEDcio de sess\xE3o no telem\xF3vel quando o Google pedir (estado info.loginPageText) ou reinicie-o com info.login.",
      nl: "Het aanmelden is {n} keer achter elkaar mislukt. Controleer het wachtwoord, bevestig het aanmelden op de telefoon als Google erom vraagt (state info.loginPageText) of start het aanmelden opnieuw met info.login.",
      fr: "La connexion a \xE9chou\xE9 {n} fois de suite. V\xE9rifiez le mot de passe, confirmez la connexion sur le t\xE9l\xE9phone quand Google le demande (\xE9tat info.loginPageText) ou relancez la connexion avec info.login.",
      it: "L'accesso non \xE8 riuscito {n} volte di seguito. Controlla la password, conferma l'accesso sul telefono quando Google lo chiede (stato info.loginPageText) oppure riavvia l'accesso con info.login.",
      es: "El inicio de sesi\xF3n ha fallado {n} veces seguidas. Compruebe la contrase\xF1a, confirme el inicio de sesi\xF3n en el tel\xE9fono cuando Google lo pida (estado info.loginPageText) o rein\xEDcielo con info.login.",
      pl: "Logowanie nie powiod\u0142o si\u0119 {n} razy z rz\u0119du. Sprawd\u017A has\u0142o, potwierd\u017A logowanie na telefonie, gdy Google o to poprosi (stan info.loginPageText), lub uruchom logowanie ponownie przez info.login.",
      uk: "\u0412\u0445\u0456\u0434 \u043D\u0435 \u0432\u0434\u0430\u0432\u0441\u044F {n} \u0440\u0430\u0437\u0456\u0432 \u043F\u043E\u0441\u043F\u0456\u043B\u044C. \u041F\u0435\u0440\u0435\u0432\u0456\u0440\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C, \u043F\u0456\u0434\u0442\u0432\u0435\u0440\u0434\u044C\u0442\u0435 \u0432\u0445\u0456\u0434 \u043D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0456, \u043A\u043E\u043B\u0438 Google \u043F\u043E\u043F\u0440\u043E\u0441\u0438\u0442\u044C (\u0441\u0442\u0430\u043D info.loginPageText), \u0430\u0431\u043E \u043F\u043E\u0447\u043D\u0456\u0442\u044C \u0432\u0445\u0456\u0434 \u0437\u043D\u043E\u0432\u0443 \u0447\u0435\u0440\u0435\u0437 info.login.",
      "zh-cn": "\u767B\u5F55\u5DF2\u8FDE\u7EED\u5931\u8D25 {n} \u6B21\u3002\u8BF7\u68C0\u67E5\u5BC6\u7801\uFF0C\u5728 Google \u8981\u6C42\u65F6\u5728\u624B\u673A\u4E0A\u786E\u8BA4\u767B\u5F55\uFF08\u72B6\u6001 info.loginPageText\uFF09\uFF0C\u6216\u901A\u8FC7 info.login \u91CD\u65B0\u767B\u5F55\u3002"
    }
  },
  noChildren: {
    title: {
      en: "Family Link: no supervised child",
      de: "Family Link: kein betreutes Kind",
      ru: "Family Link: \u043D\u0435\u0442 \u0434\u0435\u0442\u0435\u0439 \u043F\u043E\u0434 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u0435\u043C",
      pt: "Family Link: nenhuma crian\xE7a supervisionada",
      nl: "Family Link: geen kind onder toezicht",
      fr: "Family Link : aucun enfant supervis\xE9",
      it: "Family Link: nessun bambino supervisionato",
      es: "Family Link: ning\xFAn ni\xF1o supervisado",
      pl: "Family Link: brak nadzorowanego dziecka",
      uk: "Family Link: \u043D\u0435\u043C\u0430\u0454 \u0434\u0438\u0442\u0438\u043D\u0438 \u043F\u0456\u0434 \u043D\u0430\u0433\u043B\u044F\u0434\u043E\u043C",
      "zh-cn": "Family Link\uFF1A\u6CA1\u6709\u53D7\u76D1\u7BA1\u7684\u5B69\u5B50"
    },
    message: {
      en: "Family Link lists no supervised child for this Google account. Use the account of a parent of the family group.",
      de: "Family Link meldet f\xFCr dieses Google-Konto kein betreutes Kind. Das Konto eines Elternteils der Familiengruppe verwenden.",
      ru: "Family Link \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442 \u0434\u0435\u0442\u0435\u0439 \u043F\u043E\u0434 \u043A\u043E\u043D\u0442\u0440\u043E\u043B\u0435\u043C \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 Google. \u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442 \u043E\u0434\u043D\u043E\u0433\u043E \u0438\u0437 \u0440\u043E\u0434\u0438\u0442\u0435\u043B\u0435\u0439 \u0441\u0435\u043C\u0435\u0439\u043D\u043E\u0439 \u0433\u0440\u0443\u043F\u043F\u044B.",
      pt: "O Family Link n\xE3o indica nenhuma crian\xE7a supervisionada para esta conta Google. Use a conta de um dos pais do grupo familiar.",
      nl: "Family Link toont voor dit Google-account geen kind onder toezicht. Gebruik het account van een ouder uit de gezinsgroep.",
      fr: "Family Link n'indique aucun enfant supervis\xE9 pour ce compte Google. Utilisez le compte d'un parent du groupe familial.",
      it: "Family Link non indica alcun bambino supervisionato per questo account Google. Usa l'account di un genitore del gruppo famiglia.",
      es: "Family Link no muestra ning\xFAn ni\xF1o supervisado para esta cuenta de Google. Use la cuenta de un padre o madre del grupo familiar.",
      pl: "Family Link nie pokazuje \u017Cadnego nadzorowanego dziecka dla tego konta Google. U\u017Cyj konta rodzica z grupy rodzinnej.",
      uk: "Family Link \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u0443\u0454 \u0434\u0456\u0442\u0435\u0439 \u043F\u0456\u0434 \u043D\u0430\u0433\u043B\u044F\u0434\u043E\u043C \u0434\u043B\u044F \u0446\u044C\u043E\u0433\u043E \u043E\u0431\u043B\u0456\u043A\u043E\u0432\u043E\u0433\u043E \u0437\u0430\u043F\u0438\u0441\u0443 Google. \u0412\u0438\u043A\u043E\u0440\u0438\u0441\u0442\u0430\u0439\u0442\u0435 \u043E\u0431\u043B\u0456\u043A\u043E\u0432\u0438\u0439 \u0437\u0430\u043F\u0438\u0441 \u043E\u0434\u043D\u043E\u0433\u043E \u0437 \u0431\u0430\u0442\u044C\u043A\u0456\u0432 \u0441\u0456\u043C\u0435\u0439\u043D\u043E\u0457 \u0433\u0440\u0443\u043F\u0438.",
      "zh-cn": "Family Link \u672A\u5217\u51FA\u6B64 Google \u8D26\u53F7\u4E0B\u53D7\u76D1\u7BA1\u7684\u5B69\u5B50\u3002\u8BF7\u4F7F\u7528\u5BB6\u5EAD\u7FA4\u7EC4\u4E2D\u5BB6\u957F\u7684\u8D26\u53F7\u3002"
    }
  },
  placesMissing: {
    title: {
      en: "Family Link: places instance missing",
      de: "Family Link: places-Instanz fehlt",
      ru: "Family Link: \u043D\u0435\u0442 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 places",
      pt: "Family Link: falta a inst\xE2ncia places",
      nl: "Family Link: places-instantie ontbreekt",
      fr: "Family Link : l'instance places est absente",
      it: "Family Link: manca l'istanza places",
      es: "Family Link: falta la instancia de places",
      pl: "Family Link: brak instancji places",
      uk: "Family Link: \u043D\u0435\u043C\u0430\u0454 \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 places",
      "zh-cn": "Family Link\uFF1A\u7F3A\u5C11 places \u5B9E\u4F8B"
    },
    message: {
      en: "The locations go to {instance}, but this instance does not exist. Choose another instance in the settings or install places.",
      de: "Die Standorte gehen an {instance}, diese Instanz gibt es aber nicht. In den Einstellungen eine andere Instanz w\xE4hlen oder places installieren.",
      ru: "\u041C\u0435\u0441\u0442\u043E\u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u043F\u0435\u0440\u0435\u0434\u0430\u044E\u0442\u0441\u044F \u0432 {instance}, \u043D\u043E \u0442\u0430\u043A\u043E\u0433\u043E \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u043D\u0435\u0442. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439 \u044D\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440 \u0432 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430\u0445 \u0438\u043B\u0438 \u0443\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 places.",
      pt: "As localiza\xE7\xF5es v\xE3o para {instance}, mas esta inst\xE2ncia n\xE3o existe. Escolha outra inst\xE2ncia nas defini\xE7\xF5es ou instale o places.",
      nl: "De locaties gaan naar {instance}, maar deze instantie bestaat niet. Kies een andere instantie in de instellingen of installeer places.",
      fr: "Les positions vont vers {instance}, mais cette instance n'existe pas. Choisissez une autre instance dans les r\xE9glages ou installez places.",
      it: "Le posizioni vanno a {instance}, ma questa istanza non esiste. Scegli un'altra istanza nelle impostazioni o installa places.",
      es: "Las ubicaciones van a {instance}, pero esta instancia no existe. Elija otra instancia en los ajustes o instale places.",
      pl: "Lokalizacje trafiaj\u0105 do {instance}, ale ta instancja nie istnieje. Wybierz inn\u0105 instancj\u0119 w ustawieniach lub zainstaluj places.",
      uk: "\u041C\u0456\u0441\u0446\u0435\u0437\u043D\u0430\u0445\u043E\u0434\u0436\u0435\u043D\u043D\u044F \u043D\u0430\u0434\u0445\u043E\u0434\u044F\u0442\u044C \u0434\u043E {instance}, \u0430\u043B\u0435 \u0442\u0430\u043A\u043E\u0433\u043E \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440\u0430 \u043D\u0435\u043C\u0430\u0454. \u0412\u0438\u0431\u0435\u0440\u0456\u0442\u044C \u0456\u043D\u0448\u0438\u0439 \u0435\u043A\u0437\u0435\u043C\u043F\u043B\u044F\u0440 \u0443 \u043D\u0430\u043B\u0430\u0448\u0442\u0443\u0432\u0430\u043D\u043D\u044F\u0445 \u0430\u0431\u043E \u0432\u0441\u0442\u0430\u043D\u043E\u0432\u0456\u0442\u044C places.",
      "zh-cn": "\u4F4D\u7F6E\u4F1A\u53D1\u9001\u5230 {instance}\uFF0C\u4F46\u8BE5\u5B9E\u4F8B\u4E0D\u5B58\u5728\u3002\u8BF7\u5728\u8BBE\u7F6E\u4E2D\u9009\u62E9\u5176\u4ED6\u5B9E\u4F8B\u6216\u5B89\u88C5 places\u3002"
    }
  }
};
function texts(check, values = {}) {
  const fill = (text) => text.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
  const t = TEXTS[check];
  return {
    title: { ...t.title },
    message: Object.fromEntries(Object.entries(t.message).map(([lang, text]) => [lang, fill(text)]))
  };
}
function healthFindings(s) {
  const findings = [];
  if (!s.hasAccount) {
    findings.push({
      check: "accountMissing",
      severity: "error",
      lens: "config",
      ...texts("accountMissing")
    });
    return findings;
  }
  if (s.browserLibrary) {
    findings.push({
      check: "browserLibrary",
      severity: "error",
      lens: "running",
      ...texts("browserLibrary", { lib: s.browserLibrary })
    });
  } else if (s.browserMissing) {
    findings.push({
      check: "browserMissing",
      severity: "error",
      lens: "running",
      ...texts("browserMissing")
    });
  }
  if (!s.loggedIn && s.failedLogins >= 2) {
    findings.push({
      check: "loginRejected",
      severity: "error",
      lens: "running",
      ...texts("loginRejected", { n: String(s.failedLogins) })
    });
  }
  if (s.loggedIn && s.polled && s.children === 0) {
    findings.push({
      check: "noChildren",
      severity: "warning",
      lens: "config",
      ...texts("noChildren")
    });
  }
  if (s.placesInstance && s.placesRows > 0 && !s.placesExists) {
    findings.push({
      check: "placesMissing",
      severity: "warning",
      lens: "config",
      subject: `system.adapter.${s.placesInstance}`,
      ...texts("placesMissing", { instance: s.placesInstance })
    });
  }
  return findings;
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  healthFindings
});
//# sourceMappingURL=health.js.map
