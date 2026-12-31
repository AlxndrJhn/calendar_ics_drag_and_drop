<!--
  - SPDX-FileCopyrightText: 2026 Alex
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
# Calendar ICS Drag and Drop

An unofficial add-on for the [Nextcloud Calendar](https://github.com/nextcloud/calendar) app. Drag an `.ics` file onto Calendar to add its events.

You no longer need this app once Calendar has this feature, requested in [nextcloud/calendar#27](https://github.com/nextcloud/calendar/issues/27).

## Install

You need Nextcloud 32 to 35 with the Calendar app.

1. Download `calendar_ics_drag_and_drop.tar.gz` from the [releases](https://github.com/AlxndrJhn/calendar_ics_drag_and_drop/releases).
2. Unpack it into the `custom_apps` (or `apps`) folder of your Nextcloud.
3. Click your profile picture in the top right corner and open **Apps**.

   <img src="docs/apps-menu.png" alt="Profile menu of Nextcloud with the entry Apps highlighted" width="307">

4. Choose **Disabled apps** in the sidebar and click **Enable** next to **Calendar ICS Drag and Drop**.

   <img src="docs/enable.png" alt="Apps page with Disabled apps and the button Enable of Calendar ICS Drag and Drop highlighted" width="700">

Instead of steps 3 and 4 you can run `occ app:enable calendar_ics_drag_and_drop`.

Calendar's files are not modified, so its updates work as usual.

## Use

Open Calendar and drop one or more `.ics` files anywhere on the page. A message at the bottom right tells you what was added. The events appear in the calendar within a minute.

<img src="docs/added.png" alt="Calendar with the message that the event Library tour was added highlighted" width="700">

- The events go to your default calendar. You can change it in the settings of Calendar.
- Events that you already have are not changed.
- No invitations are sent to the participants.

## Uninstall

1. Open **Apps** as above, choose **Active apps** and click **Disable** next to **Calendar ICS Drag and Drop**.
2. Choose **Disabled apps**, open the **…** menu next to **Calendar ICS Drag and Drop** and click **Remove**.

   <img src="docs/remove.png" alt="Menu of Calendar ICS Drag and Drop on the Apps page with the entry Remove highlighted" width="700">

Instead you can run `occ app:remove calendar_ics_drag_and_drop`. Events that you added stay in your calendar.

## How it works

The app loads a [small script](js/main.js) on the Calendar page. It splits a dropped file into single events and saves them with the CalDAV API of Nextcloud, using your normal login.

## Development

```
npm test          # unit tests, no dependencies needed
npm run package   # creates build/calendar_ics_drag_and_drop.tar.gz
```

After each new version of Calendar, drop a file with one event and a file with several events.
