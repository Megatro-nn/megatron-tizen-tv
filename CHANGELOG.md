# Changelog

## 1.0.4

A speed release, plus tidier episode folders.

- Holding an arrow key in a big folder keeps up. The cursor no longer re-measures every row on every press.
- Big folders and long channel lists open sooner: the first screenful is drawn straight away and the rest follows, instead of the whole list being built before anything shows.
- The app starts sooner. Its scripts ship as one bundled file instead of 38 separate ones, and the stylesheet is minified.
- Focus changes paint without the soft transitions that made older TVs repaint on every press. The player buttons' focus ring is a plain ring instead of a glow.
- Fixed: a subtitle file that finished loading after playback had stopped could restart its timer for a film that was no longer playing.
- Episode folders are tidier: a video's own picture and subtitle files are hidden and the picture becomes the episode's thumbnail. One switch for every folder — in the folder's View menu and in Settings. Pictures and subtitles that belong to no video still show.

**Not done**

- Lazy-loading the rarely used modules (subtitle search, QR, backup, the network browsers) was left alone: once the scripts are bundled, splitting them again risks more than it saves.
- The duration cache still writes through on every probe, so a duration read once is never read again even if the app is killed straight after.

## 1.0.3

Everything since v1.0.2, in the order you are likely to meet it.

**Subtitles**

- Find subtitles online: a row in the CC panel looks the film or episode up on SubDL and SubSource in the language chosen in Settings, and saves the file into the app's own storage, so it is still there next time the episode is opened. One clear match is applied straight away; anything else is a list to choose from.
- The list is a panel down the right side, so the film keeps playing on the left instead of being covered. The film's name is shown once at the top; each row shows only what makes it different (quality, source, group) with a SubDL or SubSource badge and its language. Long names wrap to two lines, and the row under the cursor scrolls instead of being cut off mid-word.
- "Language: ..." and "Change the name" sit at the top of the panel, one press up from the best match, instead of twenty rows below it.
- The name sent to the two sites is cleaned fully automatically: site tags ([EgyBest]), brackets, the year, quality, codec, audio tags (DTS-X, DDP5.1) and the release group after the last dash come off, and the extension never goes. "Change the name" is there when a name still needs a hand: type it with the TV keyboard and it is remembered for that video.
- "Language: ..." changes the search language without leaving the player. It is the same setting the Settings screen shows.
- Picking a subtitle now loads it. Before, pressing OK moved the cursor to the play button and paused the film, because the player handled the key before the list did; the list owns the remote while it is up.
- The list stays open while the subtitle downloads and closes when it lands, so a failure leaves the other releases to try instead of starting over. The row you picked says "Downloading..." and the others dim; if it fails, the list comes back to life with the reason.
- A site that found nothing, or refused the key, now says so under the list. Before, every failure looked the same: "No subtitles found".
- Fixed: a second subtitle for the same film now saves. The file from the first download is usually still open as the film's subtitle, the TV refuses to delete a file in use, and the save then failed. Each save writes a fresh file and leaves the one being read alone.
- Fixed: picking a subtitle while a download was running could apply it to whatever was playing when the file landed.
- Fixed: Find subtitles online found nothing for names with a site tag in them ([EgyBest].Harry.Potter...), because the tag was searched for as part of the title.
- Fixed: SubDL was given the title word for word and answered "can't find movie or tv" for a film whose title is spelled differently (Sorcerers / Sorcerer's); it is now asked again with fewer words, the year still narrowing it. SubSource's own spelling of a title (Sorcerer's Stone / Philosopher's Stone) is no longer thrown away by an exact comparison; the closest row of the same year is taken.
- The same release no longer appears twice in the list.
- The episode is checked on every result before it is shown, not only on results that arrive as a pack listing; a result that names a different episode is dropped. A file name that names the episode without a season ("E05", "Episode 5", "Season 1 Episode 5") is searched as an episode instead of as a film.
- A season pack with no file for the episode you are watching says so in a red strip pinned above the results: "Nothing was applied", with the reason in plain words. The strip sits outside the scrolling list, so it cannot be missed or scrolled away, and the results stay listed and usable under it. Picking the pack anyway shows the same strip instead of only a passing message.
- New: "Remove downloaded subtitle" in the CC panel, for a wrong subtitle that would otherwise come back with that film every time. Settings shows how many are saved and clears them.
- A search answer is kept for a day per film and language, so re-opening the same film does not spend the free daily limit again.
- Backups now carry the subtitle list and the typed subtitle names.

**Keys**

- No key is inside the app any more. Both are typed once in Settings and kept through updates; they show masked, each has a QR code straight to the site's key page, and "Test keys" proves them with one call per site.
- With no key set, "Find subtitles online" offers to take you to the two key fields instead of a dead end.

**Settings**

- Every section is a collapsible group. OK opens and closes it, one at a time, and the one you opened last is remembered. The order starts with Playback, then Audio and subtitles with a single "Subtitle downloads" group (language, both keys, test, how many subtitles are saved), then Browsing, Appearance, General, Network and servers, Cast, Backup, Debug, About and the TV information.

**The name**

- The text in all 30 languages says Megatron, and the backup file is megatron-backup.json. A backup made under the old name still restores.

**Other fixes**

- Fixed: stopping a video in its last 10% now shows as watched as soon as the folder comes back. The mark was being written a moment after the list was drawn, so the row looked unfinished until the folder was opened again.
- Fixed: the USB storage card never appeared. A Samsung TV calls a USB drive USB_DEVICE, not EXTERNAL, so the app thought no drive was plugged in. The card is there in every USB folder now, and when the TV reports no size for the drive it says so instead of disappearing.
- Fixed: a song stopped past 90% was marked watched; only a video is now.
- Fixed: a file that failed to play and was skipped in the background was marked watched.
- Fixed: the "5 / 8" in the player's top bar counted songs and listed episodes in Recently Played; it counts the videos of a folder only, and only when a folder is playing.
- Fixed: Back inside a USB folder lands on the folder above, not the storage list.
- Fixed: the TV keyboard could not be opened from "Change the name" or the custom skip field.
- The debug log now carries a [SUB] line for each subtitle search and save: what was asked, what came back, and where the file was written, so a report from a TV carries the reason.
- Version 1.0.3 in About and in Settings, TV information.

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
