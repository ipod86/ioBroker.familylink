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
- Lock and unlock a device, grant or cancel a time bonus, let a device ring
- Switch the daily limit, bedtime and school time on and off (weekly switch and today, like the app)
- Weekly schedule: daily limit, bedtime and school time per weekday, readable and writable
- Today's bedtime and school time (start, end, running now) and the next restriction
- Apps: block, own daily limit, always allowed, usage today, installed on which device, newest apps
- Chrome web filter, allowed and blocked sites; Google Play approval and rating; who may call and text
- Battery, Android version, time zone and restrictions per device
- Location of the children (coordinates, address, battery of the locating device), optionally sent to the [places](https://github.com/ioBroker/ioBroker.places) adapter, per child and device under an own name
- Login with an invisible Chrome, including Google's confirmation on the phone (two-step verification)
- Debug option that stores every raw answer of the API, to find more data

### Configuration

| Option | Description |
| --- | --- |
| Google account / password | Account of a **parent** in Family Link. The password is stored encrypted. |
| Wait for confirmation on the phone | How long the login waits for a Google confirmation. The number to choose on the phone is shown in `info.loginPageText`, a screenshot in `info.loginScreenshot`. |
| Poll interval | Minutes between two updates (default 5). |
| Read the location of the children | Reads the location shown in the Family Link app. |
| Send the location to places | places instance that gets the location; the table decides per child and device whether it is sent and under which name (the device list shows the devices of the child chosen in the row). |
| Store the raw API answers (debug) | Stores every answer below `raw` and in the debug log. Contains personal data, only for analysis. |

The login cookies are kept encrypted in the data directory of the instance, never in states or logs. The browser (Chrome for puppeteer) is downloaded on the first start if it is missing.

### States

Children and devices get readable object ids: the first name of the child (`children.Anna`) and the device name from Family Link (`devices.Tab_Anna`), umlauts transliterated, other characters replaced by `_`, `_2`, `_3` ... on duplicates. The Google ids are kept in `native` (`childId`, `deviceId`) and in the `id` states; an object keeps its id when the name changes in Google later. Apps use the package name (`apps.com_google_android_youtube`).

| State | Description |
| --- | --- |
| `info.connection` | Logged in to Family Link |
| `info.login` | Button: log in to Google again |
| `info.loginPageText`, `info.loginScreenshot` | What the login browser shows while Google wants a confirmation |
| `children.<child>.name` / `id` / `email` / `birthday` / `role` | Child info |
| `children.<child>.screenTimeToday` / `screenTimeTodayFormatted` | Screen time of today over all devices (min, h:mm) |
| `children.<child>.appsToday` / `topApp` / `topAppMinutes` | Screen time per app today (JSON), most used app |
| `children.<child>.settings.dailyLimitEnabled` | Daily limit on/off (off also removes today's per-device limits) |
| `children.<child>.settings.bedtimeEnabled` / `schoolTimeEnabled` | Bedtime / school time on/off: weekly switch plus today, as the app does it |
| `children.<child>.settings.downtimeUnlimitedApps` | Allow apps with unlimited time during downtime |
| `children.<child>.settings.contactRestriction` | Who may call and text: 1 anyone, 3 only contacts I add, 4 contacts I add and limited groups (0 = never set) |
| `children.<child>.today.*` | Bedtime and school time of today (applies today, running now, start, end), `nextRestriction` (text, start, end) |
| `children.<child>.schedule.dailyLimit.<weekday>` | Weekly daily limit per weekday (min), writable |
| `children.<child>.schedule.bedtime.<weekday>Start` / `End` | Weekly bedtime (HH:MM), writable; `<weekday>Enabled` read only |
| `children.<child>.schedule.schoolTime.<weekday>Start` / `End` | Weekly school time (HH:MM), writable for days that have school time in Family Link |
| `children.<child>.schedule.json` | The whole week as JSON |
| `children.<child>.appSummary.*` | Number and JSON lists of all, blocked, always allowed and limited apps, newest app, apps installed in the last 7 days |
| `children.<child>.apps.<package>.blocked` / `alwaysAllowed` / `dailyLimit` | Block, always allow or limit an app (`dailyLimit` -1 = no own limit) |
| `children.<child>.apps.<package>.usageToday` / `devices` / `name` | Usage today (min), devices the app is installed on |
| `children.<child>.web.filter` | Chrome web filter: `filtered` or `approved_only` |
| `children.<child>.web.approved` / `blocked` | Allowed and blocked sites (JSON); write a site to `allowSite`, `blockSite` or `removeSite` |
| `children.<child>.play.approval` / `appsRating` | Google Play approval and apps & games rating, options as Google offers them |
| `children.<child>.devices.<device>.screenTimeToday` | Screen time of today on this device (min) |
| `children.<child>.devices.<device>.usedToday` / `dailyLimitEnabled` / `remaining` / `dailyLimitReached` | Daily limit of today |
| `children.<child>.devices.<device>.dailyLimit` | Daily limit of today (min); write to change it for today on this device |
| `children.<child>.devices.<device>.bonusRemaining` / `addBonus` / `cancelBonus` | Running time bonus; write minutes to grant one (Google **replaces** the rest of today's limit), button to cancel today's bonuses |
| `children.<child>.devices.<device>.locked` | Lock (`true`) or unlock (`false`) the device |
| `children.<child>.devices.<device>.ring` | Button: let the device ring |
| `children.<child>.devices.<device>.battery` / `androidVersion` / `build` / `playServices` / `timezone` / `restrictions` | Device details |
| `children.<child>.devices.<device>.apps` / `appCount` | Apps installed on this device with their settings and today's usage on this device (JSON) |
| `children.<child>.location.*` | Latitude, longitude, accuracy, time, address, battery; `refresh` asks the device for a fresh location |
| `notifications.json` / `latest` / `latestTime` | Notifications of the parent account (new apps, places reached or left), newest first |

Blocking an app, its limit and "always allowed" apply to the child, not to a single device: Google's API has no device parameter for them. The per-device app lists are an overview only.

Contacts, web filter, Google Play and notifications are read every 30 minutes (and right after a change), everything else at every poll.

### Credits

- The Family Link endpoints and payloads follow [HAFamilyLink](https://github.com/noiwid/HAFamilyLink) (MIT) for Home Assistant.
- The Google login is based on [ioBroker.google-sharedlocations2](https://github.com/Garfonso/ioBroker.google-sharedlocations2) (MIT) by Garfonso.

## Changelog
<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->

### **WORK IN PROGRESS**
* (ipod86) initial release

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