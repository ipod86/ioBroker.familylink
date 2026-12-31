![Logo](admin/familylink.png)
# ioBroker.familylink

[![NPM version](https://img.shields.io/npm/v/iobroker.familylink.svg)](https://www.npmjs.com/package/iobroker.familylink)
[![Downloads](https://img.shields.io/npm/dm/iobroker.familylink.svg)](https://www.npmjs.com/package/iobroker.familylink)
![Number of Installations](https://iobroker.live/badges/familylink-installed.svg)
![Current version in stable repository](https://iobroker.live/badges/familylink-stable.svg)

[![NPM](https://nodei.co/npm/iobroker.familylink.png?downloads=true)](https://nodei.co/npm/iobroker.familylink/)

**Tests:** ![Test and Release](https://github.com/ipod86/ioBroker.familylink/workflows/Test%20and%20Release/badge.svg)

## Google Family Link adapter for ioBroker

Screen time, daily limits, device lock, time bonus and location of the children supervised with [Google Family Link](https://families.google.com/familylink/).

### Disclaimer

Google, Google Family Link and the Family Link logo are trademarks of Google LLC. This adapter is not affiliated with, endorsed or supported by Google.
Google offers no public API for Family Link. The adapter uses the same interface as the Family Link website, which can change at any time, and this use is probably not covered by Google's terms of service. Use it at your own risk.

### Highlights

- Screen time of today per child, per device and per app (also as h:mm), most used app
- Daily limit, time used, time left, "limit reached" and running time bonus per device
- Lock and unlock a device (a lock cancels a running bonus first), grant or cancel a time bonus, let a device ring; commands a device does not support are not created
- Switch the daily limit, bedtime and school time on and off (weekly switch and today, like the app); bedtime and school time for today only
- Weekly schedule: daily limit, bedtime and school time per weekday, readable and writable, days on/off, school days with a break
- Today's bedtime and school time as Google applies them (overrides of today included), the next restriction per device
- Apps: block, own daily limit, always allowed, pause and resume, usage today, installed on which device, newest and sideloaded apps; block all apps for school and unblock all
- Chrome web filter, allowed and blocked sites (several at once), sync of the blocked list with a published list; Google Play approval and ratings; who may call and text
- Battery, Android version, last sync, time zone and restrictions per device
- Location of the children (coordinates, address, battery of the locating device), optionally sent to the [places](https://github.com/ioBroker/ioBroker.places) adapter, per child and device under an own name
- Login with an invisible Chrome, including Google's confirmation on the phone (two-step verification); if Google shows something unexpected, the login browser can be operated in the instance settings (click, type, scroll); passkeys are declined and the password is used
- Requests of the children (e.g. install an app): approve or deny them with states or in the widget
- Screen time history of the last 7 and 30 days per day, device and app (JSON for own charts and statistics)
- Events for scripts: new app on a device, daily limit reached, device offline
- System health of admin: reports a missing account, missing Chrome for the login, a Google login that keeps failing and a missing places instance (`getHealth`)
- Debug option that stores every raw answer of the API, to find more data
- Web component "Family Link child" for AURA, vis-2 and devices: choose the child, done. Blocks that can be switched on and off: header with age and battery, screen time with limit, devices (time, limit, bonus, lock, battery), most used apps, screen time of the last 7 days, requests (bell with approve and deny), bedtime/school time today, map (OpenStreetMap), control (lock, bonus +15/+30/+60, daily limit of today, ring) and app management per device (allow, block, own limit), last notifications (arrived, left, new app; number adjustable). App icons in the app lists (optional), order of the blocks, compact view, own bonus buttons (up to 4) and hidden devices can be set. Blocks can be made collapsible (they start collapsed). Optional PIN for changes and a display only mode (see Protection below). Colors of the visualization (light and dark themes follow it) or light, dark or own colors, including the colors for warnings and locks; all of it is set in the widget itself. Needs **AURA 0.106.0+**, **vis-2 2.20.7+** or **devices 4.3.0+**.

### Requirements

- Node.js 22.12 or newer, js-controller 6.0.11 or newer, admin 7.8.23 or newer
- A Google account of a **parent** in the Family Link family group
- Chrome for the login: it comes with the dependency puppeteer and is downloaded during the installation of the adapter (about 170 MB, into the cache directory of the ioBroker user). Linux needs the usual system libraries of Chrome. Linux on 64-bit ARM (e.g. Raspberry Pi OS 64-bit) gets a Chrome build of Google as well. For 32-bit ARM Google offers no Chrome: install Chromium with the package manager of the system; the adapter finds it in `/usr/bin`, otherwise enter its path in the setting "Path to Chrome or Chromium".

The login uses an invisible Chrome that behaves like a normal browser (Google refuses browsers that report themselves as automated). Family Link has no official API: the adapter uses the same interface as the Family Link web app, which Google may change at any time.

### Docker and minimal systems

Chrome needs some libraries of the system (e.g. `libnss3`, `libgbm1`, `libasound2`) that Docker images and minimal installations often do not have. Then the login fails and the log and the system health name the missing library. Install the libraries with the package manager of the system; the list for Debian/Ubuntu is in the [puppeteer troubleshooting](https://pptr.dev/troubleshooting#chrome-doesnt-launch-on-linux). With the official ioBroker Docker image add them to the environment variable `PACKAGES` of the container, so they are installed again when the container is recreated. Alternatively enter the path of a Chrome or Chromium of the system in the setting "Path to Chrome or Chromium".

### Configuration

The settings have the tabs **Login** (account, login button, live view of the login browser and a section Advanced), **Data**, **Location** and **Widget**.

| Option | Description |
| --- | --- |
| Google account / password | Account of a **parent** in Family Link. The password is stored encrypted. |
| Wait for confirmation on the phone | How long the login waits for a Google confirmation. The number to choose on the phone is shown in `info.loginPageText`, a screenshot in `info.loginScreenshot` (open it through admin, e.g. `http://<iobroker>:8081/files/familylink.0/login/current.png`). Supported: confirmation on the phone (number or "Yes"). If Google asks for a security code (g.co/sc, SMS, authenticator app), the adapter first tries to switch to the confirmation on the phone; otherwise write the code into `info.loginCode`. |
| Path to Chrome or Chromium (optional) | Empty: the Chrome that comes with the adapter. Only needed on 32-bit ARM or special setups, e.g. `/usr/bin/chromium`. |
| Poll interval | Minutes between two updates (default 5). |
| Read the location of the children | Reads the location shown in the Family Link app. |
| Send the location to places | places instance that gets the location; the table decides per child and device whether it is sent and under which name (the device list shows the devices of the child chosen in the row). |
| Lock keeps the always allowed apps | On (default, as in HAFamilyLink): a locked device still opens the always allowed apps. Off: a lock leaves only emergency calls. |
| Device offline after | Hours without activity after which `events.deviceOffline` is written for a device (0 = off). |
| Store the raw API answers (debug) | Stores every answer below `raw` and in the debug log. Contains personal data, only for analysis. |

### Web component "Family Link child"

In AURA, vis-2 or devices add the widget "Family Link child" and choose the child; content and colors are set in the widget itself. The tab **Widget** of the instance only holds the protection for all widgets (PIN and display only, see below; stored in `widget.settings`). The widget only reads and writes the states of the adapter. Blocking and limits of an app apply to all devices of the child (Google has no per-device setting); the device choice in the app list is only a filter. The map loads its tiles from openstreetmap.org, the app icons come from Google's servers (both can be switched off). In AURA, switch on "Height adapts to the content" for the widget; with a fixed height the widget scales down to fit (only the app list scrolls). Also set "Click on the component" to "Component", otherwise the buttons of the widget do not react.

Protection: with a **PIN for changes in the widget** (tab Widget of the instance) every widget asks for the PIN before it locks a device, gives bonus time, lets a device ring, changes limits or apps or answers requests; afterwards it stays unlocked for a few minutes (lock symbol in the header, tap to lock again). The adapter checks the PIN, it is not stored in the visualization; after 5 wrong PINs it accepts no further try for 5 minutes. **Display only** hides all controls: in the tab Widget of the instance for all widgets, in the settings of one widget only for that one (e.g. the tablet on the wall, while the widget on the parents' phone stays usable). Both protect the widget only: anyone with access to ioBroker admin or scripts can still write the states.

The login cookies are kept encrypted in the data directory of the instance, never in states or logs. The Chrome profile of the login (also in the data directory of the instance) holds the signed-in Google session, so it can be renewed without the password; protect the ioBroker host and its backups like the Google account itself. The browser (Chrome for puppeteer) is installed together with the adapter, see Requirements.

### States

Children and devices get readable object ids: the first name of the child (`children.Anna`) and the device name from Family Link (`devices.Tab_Anna`), umlauts transliterated, other characters replaced by `_`, `_2`, `_3` ... on duplicates. The Google ids are kept in `native` (`childId`, `deviceId`) and in the `id` states; an object keeps its id when the name changes in Google later. Apps use the package name (`apps.com_google_android_youtube`).

| State | Description |
| --- | --- |
| `info.connection` | Logged in to Family Link |
| `info.refresh` | Button: update all data now instead of waiting for the next poll (does nothing while the data is less than 20 s old or an update was asked for in the last 20 s); the widget sends it when you tap the avatar or the "last update" line |
| `info.login` | Button: log in to Google again. When a session expires, the adapter tries to log in again by itself (after 5, 15 and 60 min); after 4 failed attempts it stops and waits for this button |
| `info.loginPageText`, `info.loginScreenshot` | What the login browser shows while Google wants a confirmation |
| `info.loginScreenshotUrl` | Full link to the login screenshot (through a web instance, else through admin) |
| `info.loginCode`, `info.loginCodeSend` | Security code for the login when Google asks for one; the button sends it |
| `children.<child>.name` / `id` / `email` / `birthday` / `role` / `ageBand` / `givenName` / `familyName` | Child info |
| `children.<child>.deviceCount` | Number of devices |
| `children.<child>.dailyLimitToday` | Today's daily limit when it is the same on all devices (empty otherwise); write minutes: today's daily limit on all devices of the child (while the daily limit is off only today's weekly value is written, the limit stays off) |
| `children.<child>.blockDeviceForSchool` / `unblockAllApps` | Buttons: block every app except phone, contacts, messages, settings, clock, maps and system apps / unblock every app |
| `children.<child>.pauseApps` / `resumeApps` | Write package names (comma separated): pause apps with a 1-minute limit (they stay installed, unlike blocking) / put the setting from before the pause back (empty = all; `resumeApps` offers the paused apps as a choice) |
| `children.<child>.screenTimeToday` / `screenTimeTodayFormatted` | Screen time of today over all devices (min, h:mm) |
| `children.<child>.appsToday` / `topApp` / `topAppMinutes` | Screen time per app today (JSON), most used app |
| `children.<child>.settings.dailyLimitEnabled` | Daily limit on/off (off also removes today's per-device limits) |
| `children.<child>.settings.bedtimeEnabled` / `schoolTimeEnabled` | Bedtime / school time on/off: weekly switch plus today, as the app does it |
| `children.<child>.settings.downtimeUnlimitedApps` | Allow apps with unlimited time during downtime |
| `children.<child>.settings.contactRestriction` | Who may call and text: 1 anyone, 3 only contacts I add, 4 contacts I add and limited groups ("never set" is shown as 1) |
| `children.<child>.today.*` | Bedtime and school time of today: `…EnabledToday` as Google applies it (the newest "today only" override wins over the weekly switch), running now, start, end, `nextRestriction` (text, start, end) |
| `children.<child>.today.setBedtime` / `setSchoolTime` | Today's window as `HH:MM-HH:MM` (empty while off today); write `HH:MM-HH:MM` to change it for today only, the weekly schedule stays |
| `children.<child>.schedule.dailyLimit.<weekday>` | Daily limit per weekday in force (min, today's override included), writable: writes the weekly value, for today also on the devices while the daily limit is on |
| `children.<child>.schedule.bedtime.<weekday>Start` / `End` / `Enabled` | Weekly bedtime (HH:MM; a start of 00:00 is written as 23:59), day on/off |
| `children.<child>.schedule.schoolTime.<weekday>Start` / `End` / `Enabled` / `Windows` | Weekly school time: earliest start to latest end of the day (empty while the day is off; a start goes to the first window, an end to the last), day on/off, all windows (`08:00-12:00,13:00-15:00` adds a break, one window removes it). Days need school time in Family Link |
| `children.<child>.schedule.json` | The whole week as JSON |
| `children.<child>.appSummary.*` | Number and JSON lists of all, blocked, always allowed, limited, without limits and sideloaded apps, apps paused by the adapter, newest app, apps installed in the last 7 days |
| `children.<child>.apps.<package>.blocked` / `alwaysAllowed` / `dailyLimit` / `paused` | Block, always allow, limit (`dailyLimit` -1 = no own limit) or pause an app |
| `children.<child>.apps.<package>.usageToday` / `devices` / `name` / `source` / `sideloaded` / `icon` / `installTime` | Usage today (min), devices the app is installed on, where it comes from, icon URL |
| `children.<child>.web.filter` | Chrome web filter: `filtered` or `approved_only` |
| `children.<child>.web.approved` / `blocked` | Allowed and blocked sites (JSON); write sites (comma separated) to `allowSite`, `blockSite` or `removeSite` (`removeSite` offers the listed sites as a choice) |
| `children.<child>.web.syncSiteList` / `syncedSites` | Write an https URL of a domain list (or the domains): the blocked list follows it, entries made by hand stay; empty value = stop and remove what the list added |
| `children.<child>.play.approval` / `appsRating` | Google Play approval and apps & games rating, options as Google offers them; ratings of the other categories (movies, TV, books) read only |
| `children.<child>.devices.<device>.screenTimeToday` | Screen time of today on this device (min) |
| `children.<child>.devices.<device>.usedToday` / `dailyLimitEnabled` / `remaining` / `dailyLimitReached` | Daily limit of today: `remaining` only while the limit is on (a bonus replaces the rest), `dailyLimitReached` ignores the bonus |
| `children.<child>.devices.<device>.dailyLimit` | Daily limit of today (min); write to change it for today on this device |
| `children.<child>.devices.<device>.nextRestriction` / `nextRestrictionType` / `nextRestrictionTime` | Next restriction of the device ("Bedtime at 20:00", "School time (ends at 13:00)", "Daily limit soon reached") |
| `children.<child>.devices.<device>.capabilities` / `usageDayStart` / `usageDayEnd` / `lastSync` / `lastUsageUpload` | What the device supports, Google's usage day, last sync |
| `children.<child>.devices.<device>.bonusRemaining` / `addBonus` / `cancelBonus` | Running time bonus; write minutes to grant one (Google **replaces** the rest of today's limit), button to cancel today's bonuses |
| `children.<child>.devices.<device>.locked` | Lock (`true`) or unlock (`false`) the device |
| `children.<child>.devices.<device>.ring` | Button: let the device ring |
| `children.<child>.devices.<device>.battery` / `androidVersion` / `build` / `playServices` / `timezone` / `restrictions` | Device details |
| `children.<child>.devices.<device>.apps` / `appCount` | Apps installed on this device with their settings and today's usage on this device (JSON) |
| `children.<child>.location.*` | Latitude, longitude, accuracy, time, address, battery, saved place (`placeName`); `refresh` asks the device for a fresh location |
| `children.<child>.requests.json` / `count` | Open requests of the child (e.g. an app to install), JSON and number |
| `children.<child>.requests.approve` / `deny` | Write the id of a request to approve or deny it; the open requests are offered as a choice |
| `children.<child>.requests.<n>.*` | One channel per open request, 1 = oldest: `name`, `detail`, `title`, `icon`, `time`, `expires`, `canAnswer` and the buttons `approve` / `deny`. Answered requests disappear and the following ones move up, so scripts should use the `id` |
| `children.<child>.history.week` / `month` | Screen time of the last 7 / 30 days, today included, oldest first (JSON: `date`, `weekday`, `minutes`, `devices`, in `week` also `apps`); Google keeps about 30 days |
| `children.<child>.history.yesterday` / `average7` | Screen time yesterday, average of the 7 days before today (min) |
| `children.<child>.events.newApp` / `limitReached` / `deviceOffline` | Written once per event (JSON with `time`, `device`, `deviceName` and `app`/`name`, `limit` or `lastActivity`), for scripts. Apps show up when the device reports them to Google, which can take a while |
| `children.<child>.notifications` | Notifications about this child (arrived, left, new app, …), newest first. Google only keeps about a week; the adapter collects the last 50 |
| `notifications.json` / `latest` / `latestTime` / `latestId` / `latestType` | Notifications of the parent account (new apps, places reached or left), newest first |
| `notifications.newNotification` | Written once per new notification (JSON), for scripts |

Blocking an app, its limit and "always allowed" apply to the child, not to a single device: Google's API has no device parameter for them. The per-device app lists are an overview only.

Children, devices and apps that are no longer in Family Link are deleted with their states, but only after two successful polls in a row without them (never after an error or an empty answer). States a device or the schedule no longer gets are deleted as well. A state that has history or other custom settings (on itself or below it) stays, and a warning in the log says so.

Contacts, web filter, Google Play and notifications are read every 30 minutes (and right after a change), everything else at every poll.

### Credits

- The Family Link endpoints and payloads follow [HAFamilyLink](https://github.com/noiwid/HAFamilyLink) (MIT) for Home Assistant.
- The Google login is based on [ioBroker.google-sharedlocations2](https://github.com/Garfonso/ioBroker.google-sharedlocations2) (MIT) by Garfonso.

## Documentation

- [Benutzerhandbuch (Deutsch)](doc/de/README.md)

## Changelog
<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
- (ipod86) Login: if Google offers a passkey, the login browser declines it and chooses the password (idea from google-sharedlocations2)
- (ipod86) Login browser in the instance settings: scroll buttons, password field for typed text, dark mode and a note when the instance does not answer; the text controls are only shown when the Google page has a field to type into, and the view is no longer cut off
- (ipod86) Login browser: inputs run one after the other with a time limit, too long texts are rejected, and input is only accepted while the Google login is shown
- (ipod86) Fixed: Chrome kept running if the instance was stopped while the login browser was starting
- (ipod86) Instance settings grouped into the tabs Login (with a section Advanced), Data, Location and Widget

### 1.1.1 (2026-12-28)
- (ipod86) Login: entering the security code from `info.loginCode` and switching to the confirmation on the phone work again

### 1.1.0 (2026-12-26)
- (ipod86) New button `info.refresh` updates all data at once; in the widget tap the avatar or the new line with the time of the last update

### 1.0.12 (2026-12-23)
- (ipod86) Instance settings: several places rows per child can be saved again
- (ipod86) `apps.<app>.dailyLimit` rejects invalid values instead of removing the limit
- (ipod86) `settings.contactRestriction` shows "not set" as "Anyone", so every offered value can be written
- (ipod86) Login: every failed automatic login enters the password only once; the retry from scratch waits for the next attempt
- (ipod86) New apps are reported even when Google sent an empty app list before
- (ipod86) An object that cannot be deleted is logged and kept in mind
- (ipod86) Site lists from a URL stop downloading at 1 MiB
- (ipod86) An empty value in a daily limit command is rejected instead of setting 0 minutes
- (ipod86) A switched off app limit is shown as no own limit instead of 0 minutes
- (ipod86) Site lists entered directly may separate the sites with spaces too
- (ipod86) Answering the last open request with its button no longer logs a warning about a missing object
- (ipod86) The next restriction of a device names the window that starts first
- (ipod86) Widget: grows with its content again where the visualization allows it (autoHeight)
- (ipod86) Widget: no endless reloading when the app list cannot be read; "Unlimited" is reset when the PIN is cancelled
- (ipod86) Login browser: cursor buttons translated
- (ipod86) Code cleanup: unused helpers and widget texts removed

### 1.0.11 (2026-12-23)
- (ipod86) Fixed: `dailyLimitToday`, `blockDeviceForSchool`, `unblockAllApps`, `pauseApps` and `resumeApps` of a child did nothing
- (ipod86) Login: automatic logins stop after 4 failed attempts until "Log in now" is pressed
- (ipod86) Login: the screenshot file is deleted when a login ends; input for the login browser is never logged
- (ipod86) Login texts and the login browser in all 11 languages
- (ipod86) A location that could not be sent to places is sent again with the next update
- (ipod86) Failed commands of `play.approval` and `play.appsRating` keep the real value
- (ipod86) Code cleanup: unused code and translations removed, `common.messagebox` removed
- (ipod86) Widget: the app list can be sorted by name, allowed time or blocked status

### 1.0.10 (2026-12-22)
- (ipod86) Instance settings: highlighted login status next to the login button; the hint of the login browser is only shown together with the picture
- (ipod86) Login: unknown pages (e.g. an unknown e-mail address) are handed over to the user in the login browser; the view is cleared when the login ends
- (ipod86) Login browser: labeled buttons and cursor keys left/right
- (ipod86) Polls during a running login no longer count as failed logins
- (ipod86) Instance settings: login browser uses the full width on all screen sizes (fixes E5509)
- (ipod86) README: AURA needs "Click on the component" set to "Component"

Older changes: [CHANGELOG_OLD.md](CHANGELOG_OLD.md)

## License
MIT License

Copyright (c) 2026 ipod86 <david@graef.email>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.