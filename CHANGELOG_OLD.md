# Older changes

Older changelog entries of ioBroker.familylink are moved here from README.md when the changelog there gets long.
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
