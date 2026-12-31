# Older changes

Older changelog entries of ioBroker.familylink are moved here from README.md when the changelog there gets long.
## 1.0.11 (2026-12-23)
- (ipod86) Fixed: `dailyLimitToday`, `blockDeviceForSchool`, `unblockAllApps`, `pauseApps` and `resumeApps` of a child did nothing
- (ipod86) Login: automatic logins stop after 4 failed attempts until "Log in now" is pressed
- (ipod86) Login: the screenshot file is deleted when a login ends; input for the login browser is never logged
- (ipod86) Login texts and the login browser in all 11 languages
- (ipod86) A location that could not be sent to places is sent again with the next update
- (ipod86) Failed commands of `play.approval` and `play.appsRating` keep the real value
- (ipod86) Code cleanup: unused code and translations removed, `common.messagebox` removed
- (ipod86) Widget: the app list can be sorted by name, allowed time or blocked status

## 1.0.10 (2026-12-22)
- (ipod86) Instance settings: highlighted login status next to the login button; the hint of the login browser is only shown together with the picture
- (ipod86) Login: unknown pages (e.g. an unknown e-mail address) are handed over to the user in the login browser; the view is cleared when the login ends
- (ipod86) Login browser: labeled buttons and cursor keys left/right
- (ipod86) Polls during a running login no longer count as failed logins
- (ipod86) Instance settings: login browser uses the full width on all screen sizes (fixes E5509)
- (ipod86) README: AURA needs "Click on the component" set to "Component"

## 1.0.9 (2026-12-21)
- (ipod86) Instance settings: live view of the login browser; if the automatic login does not work, click into it and type to operate the browser by hand
- (ipod86) New states `info.loginScreenshotUrl` (full link to the login screenshot) and `info.loginInput` (operate the login browser from scripts)

## 1.0.8 (2026-12-21)
- (ipod86) Login in the instance settings: button "Log in now", live status and a field with button for the Google security code; the first login starts only with this button

## 1.0.7 (2026-12-21)
- (ipod86) Login: Google security codes (g.co/sc, SMS, authenticator app) can be entered in `info.loginCode`; if possible, the adapter switches to the confirmation on the phone instead

## 1.0.6 (2026-12-21)
- (ipod86) Widget: several improvements (collapsible blocks, button to let a device ring, optional PIN and "Display only", more reliable buttons); content and colors are now set in the widget itself, the tab "Widget" of the instance keeps only the protection settings
- (ipod86) Widget: new block with the last notifications about the child (arrived, left, new app); the adapter keeps the last 50 per child in `children.<child>.notifications`
- (ipod86) places: a position is sent only when it changed; Google often repeats an old position with a new time stamp, which overwrote a newer location
- (ipod86) The install script of puppeteer is allowed for newer npm versions (allowScripts)

## 1.0.5 (2026-12-20)
- (ipod86) The adapter no longer downloads Chrome by itself; Chrome comes with the installation of the adapter
- (ipod86) A configured path to Chrome is checked before it is used
- (ipod86) A missing library of the system (e.g. in Docker) is named in the log and in the system health; new README section for Docker

## 1.0.4 (2026-12-20)
- (ipod86) Chrome for the login is downloaded by the adapter itself when it is missing
- (ipod86) New setting for the path of a Chrome or Chromium of the system; on 32-bit ARM a Chromium in /usr/bin is used automatically
- (ipod86) Adapter type is household (like other parental control adapters)

## 1.0.3 (2026-12-20)
- (ipod86) The German documentation moved to doc/de and is linked in the admin (common.docs)
- (ipod86) The message about a missing Chrome no longer asks for a command in the ioBroker directory
- (ipod86) The raw debug states are only deleted when they have no history or other custom settings

## 1.0.2 (2026-12-20)
- (ipod86) Widget: app icons before the names in the list of the most used apps and in the app management (optional, on by default)

## 1.0.1 (2026-12-20)
- (ipod86) Released by the release workflow with npm provenance; older changelog entries go to CHANGELOG_OLD.md

## 1.0.0 (2026-12-20)
- (ipod86) initial release: screen time per child, device and app, daily limit, bonus and lock per device, weekly schedule, bedtime and school time, app management, web filter, Google Play, location with places, requests of the children, screen time history and events
- (ipod86) web component "Family Link child" for AURA 0.106.0+, vis-2 2.20.7+ and devices 4.3.0+
