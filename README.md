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

- Screen time of today per child, per device and per app
- Daily limit, time used, time left and running time bonus per device
- Lock and unlock a device, grant a time bonus
- Location of the children (coordinates, address, battery of the locating device), optionally sent to the [places](https://github.com/ioBroker/ioBroker.places) adapter
- Login with an invisible Chrome, including Google's confirmation on the phone (two-step verification)
- Debug option that stores every raw answer of the API, to find more data

### Configuration

| Option | Description |
| --- | --- |
| Google account / password | Account of a **parent** in Family Link. The password is stored encrypted. |
| Wait for confirmation on the phone | How long the login waits for a Google confirmation. The number to choose on the phone is shown in `info.loginPageText`, a screenshot in `info.loginScreenshot`. |
| Poll interval | Minutes between two updates (default 5). |
| Read the location of the children | Reads the location shown in the Family Link app. |
| Send the location to places | places instance that gets the location, optionally only with the first name. |
| Store the raw API answers (debug) | Stores every answer below `raw` and in the debug log. Contains personal data, only for analysis. |

The login cookies are kept encrypted in the data directory of the instance, never in states or logs. The browser (Chrome for puppeteer) is downloaded on the first start if it is missing.

### States

| State | Description |
| --- | --- |
| `info.connection` | Logged in to Family Link |
| `info.login` | Button: log in to Google again |
| `info.loginPageText`, `info.loginScreenshot` | What the login browser shows while Google wants a confirmation |
| `children.<id>.screenTimeToday` | Screen time of today over all devices (min) |
| `children.<id>.appsToday` | Screen time per app today (JSON) |
| `children.<id>.devices.<device>.screenTimeToday` | Screen time of today on this device (min) |
| `children.<id>.devices.<device>.usedToday` / `dailyLimit` / `dailyLimitEnabled` / `remaining` | Daily limit of today (min) |
| `children.<id>.devices.<device>.bonusRemaining` | Running time bonus (min) |
| `children.<id>.devices.<device>.locked` | Lock (`true`) or unlock (`false`) the device |
| `children.<id>.devices.<device>.addBonus` | Write minutes to grant a time bonus. Google **replaces** the rest of today's limit with the bonus. |
| `children.<id>.location.*` | Latitude, longitude, accuracy, time, address, battery; `refresh` asks the device for a fresh location |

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