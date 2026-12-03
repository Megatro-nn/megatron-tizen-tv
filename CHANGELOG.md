# Changelog

## 1.0.8

- A season pack that has no file for the episode you are watching now says so in a red strip pinned above the results: "Nothing was applied", and the reason in plain words. The strip sits outside the scrolling list, so it cannot be missed or scrolled away, and the results stay listed and usable under it.
- Picking the pack anyway shows the same strip instead of only a passing message.
- Version 1.0.8 in About and in Settings, TV information.

## 1.0.7

- The episode is checked on every result before it is shown, not only on results that arrive as a pack listing. A result that names a different episode is dropped.
- For an episode search, naming the same episode now counts in the comparison, so the right episode ranks first.
- A file name that names the episode without a season ("E05", "Episode 5", "Season 1 Episode 5") is searched as an episode instead of as a film, which is what made a whole season come back.
- A name that says it is an episode but not which one says so in the list instead of pretending to be sure.
- A season pack with no file for the episode no longer loads a neighbouring episode silently: it says "This pack has no file for S01E01" and opens the list.

## 1.0.6

- The subtitle list is a panel down the right side now, and the film keeps playing on the left instead of being covered.
- The film's name is shown once at the top of the panel; each result shows only what makes it different (quality, source, group), with a SubDL or SubSource badge and its language. Long names wrap to two lines, and the row under the cursor scrolls instead of being cut off mid-word.
- "Language: ..." and "Change the name" sit at the top of the panel, one press up from the best match, instead of twenty rows below it.
- A site that found nothing, or refused the key, now says so under the list. Before, every failure looked the same: "No subtitles found".
- The row you picked says "Downloading..." and the others dim; if it fails, the list comes back to life with the reason.
- No key is inside the app any more. Both keys are typed once in Settings and kept through updates; they show masked, each has a QR code straight to the site's key page, and "Test keys" proves them with one call per site.
- With no key set, "Find subtitles online" offers to take you to the two key fields instead of a dead end.
- Settings: every section is now a collapsible group. OK opens and closes it, one at a time, and the one you opened last is remembered. The order starts with Playback, then Audio and subtitles with a single "Subtitle downloads" group (language, both keys, test, how many subtitles are saved), then Browsing, Appearance, General, Network and servers, Cast, Backup, Debug, About and the TV information.
- New: "Remove downloaded subtitle" in the CC panel, for a wrong subtitle that would otherwise come back with that film every time. Settings shows how many are saved and clears them.
- A search answer is kept for a day per film and language, so re-opening the same film does not spend the free daily limit again.
- Fixed: Back inside a USB folder lands on the folder above, not the storage list (1.0.5.1).
- Fixed: picking a subtitle while a download was running could apply it to whatever was playing when the file landed.
- Fixed: the TV keyboard could not be opened from "Change the name" or the custom skip field.
- Backups now carry the subtitle list and the typed subtitle names.

## 1.0.5

- Fixed: choosing a subtitle from the list now loads it. Pressing OK moved the cursor to the play button and paused the film instead, because the player handled the key before the list did; the list now owns the remote while it is up.
- The list stays open while the subtitle downloads and closes when it lands, so a failure leaves the other releases to try instead of starting over.
- The name sent to SubDL and SubSource is now cleaned fully automatically: site tags (`[EgyBest]`), brackets, the year, quality, codec, audio tags (`DTS-X`, `DDP5.1`) and the release group after the last dash come off, and the extension never goes. Nothing to set up.
- "Change the name" in the list, and on the screen shown when nothing is found: type a name with the TV keyboard. It is remembered for that video and used from then on.
- "Language: …" in the same list: change the subtitle search language without leaving the player. It is the same setting the Settings screen shows.

## 1.0.4

- Fixed: stopping a video in its last 10% now shows as watched as soon as the folder comes back. The mark was being written a moment after the list was drawn, so the row looked unfinished until the folder was opened again.
- Fixed: the USB storage card never appeared. A Samsung TV calls a USB drive `USB_DEVICE`, not `EXTERNAL`, so the app thought no drive was plugged in. The card is now there in every USB folder, and when the TV reports no size for the drive it says so instead of disappearing.
- Fixed: Find subtitles online found nothing for names with a site tag in them (`[EgyBest].Harry.Potter.And.The.Sorcerers.Stone.2001...`). The tag was being searched for as part of the title.
- Fixed: SubDL was given the title word for word and answered "can't find movie or tv" for a film whose title is spelled differently (Sorcerers / Sorcerer's); it is now asked again with fewer words, the year still narrowing it.
- Fixed: SubSource's own spelling of a film title (Sorcerer's Stone / Philosopher's Stone) was thrown away by an exact comparison; the closest row of the same year is taken instead.
- The same release no longer appears twice in the subtitle list.

## 1.0.3

- Find subtitles online: the CC panel has a row that looks the film or episode up on SubDL and SubSource in the language chosen in Settings, and downloads the file into the app's own storage, so it is still there next time the episode is opened. One clear match is applied straight away; anything else is a list to choose from.
- New Settings: the language to look subtitles up in (default: the preferred subtitle language) and a free API key for each site.
- Fixed: a song stopped past 90% was marked watched; only a video is now.
- Fixed: a file that failed to play and was skipped in the background was marked watched.
- Fixed: the "5 / 8" in the player's top bar counted songs and listed episodes in Recently Played; it now counts the videos of a folder only, and only when a folder is playing.

## 1.0.2

- Skip, Next and auto-play now mark the episode watched as they move on, whatever the position, so an episode skipped in its last seconds no longer sits at "almost done" with no tick. Music keeps the old rule: a track counts as watched when it plays to the end.
- A storage card in the top right of a USB folder: used, free and percent for the drive, from the numbers the TV reports. Hidden on other folders and when the TV does not report a single external drive.
- The player's top bar shows the episode's place in the folder ("5 / 8") and the file's date, like Samsung's player.

## 1.0.1

- Removed the Apple and Mux sample stream buttons from the Play URL screen.
- New "Make a new code" button in Settings, Cast from another device, and a note to keep the pairing code private.
- Settings, Cast from another device now names the Megatron Send phone app (Android and iPhone) and uses the new send page address.
- New Settings option, Clock: show the time in 24-hour (default) or 12-hour format, on every screen and in the player (clock and "ends at" time).

## 1.0.0

First Megatron release, forked from version 1.37.3 of the player it started from.

- Five USB folder views: Large icons, Small icons, Tiles, List, Details
- Sort / View toolbar; sort by name, date, size or type in both directions
- Poster covers for folders, real thumbnails for photos, line icons for every file type
- Hold OK menu: Favorites and Forget watched; the left and right keys move between tiles
- Play all / Shuffle all rows off by default
- New name, icon and app ID, so it installs beside the original app
