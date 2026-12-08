# GuitarDrop

A local six-string guitar practice studio. Play one of five included studies or import a chart. The fretboard labels the left-hand finger, the scrolling tab labels the fret, and the bracket shows the current hand position. Ghost markers preview the next notes: the next one is nearly solid and later ones fade, so a marker brightens as its note approaches. Select a note in **Up next** to jump to it.

The fretboard plays guitar techniques the way a hand does them:

| Technique | On the fretboard |
| --- | --- |
| Bend, release, pre-bend | The string bends across the neck at the finger, toward a dashed target marked ½, full or 1½. The thin strings push toward the bass strings, while the low E and A pull the other way. |
| Slide | The finger travels along a dotted track to the next fret, slides in from below or above, or slides off. |
| Hammer-on, pull-off | An H or P arc joins the two notes. A hammered finger lands on the fret, and a pulled finger flicks off the string. |
| Vibrato | The string wiggles in a small, repeated bend, wider for wide vibrato. |
| Palm mute, dead note | A **P.M.** tag sits at the bridge end, and the string stops ringing at once. A dead note is an X. |
| Natural harmonic | A diamond sits over the fret wire, where you touch the string lightly, and the note chimes. |
| Tap | A blue **T** marks the picking hand. |

A picked string blurs and settles as it rings, and lifted fingers fade out. **Hand guide** spells out each step, **Up next** marks upcoming techniques, and the scrolling tab prints the usual tab symbols. The synthesized guide bends, slides and adds vibrato in step with the fretboard. **Slow Burn** uses every technique. If your system is set to reduce motion, the decorative movement stays off but bends and slides still move.

## Run

On Windows, double-click **start-guitardrop.cmd**. The launcher uses Node.js 22 or newer and installs the project dependencies on first use. Alternatively, run these commands from the project directory.

~~~sh
npm ci
npm start
~~~

Open [GuitarDrop](http://127.0.0.1:4321/). Imported charts, attached recordings and manual fingerings are saved in this browser’s IndexedDB. Use the same browser and address to reopen your library.

## Bring in music

Click **Import song** to browse `D:\SongHaven - SONGS` on Windows, then click a song. It's added with its recordings and opens right away. GuitarDrop groups the chart, original recording, guitar mixes and lyrics by filename within each folder. Use **Guitar tab** to hide vocal melodies. **Complete** shows tabs that come with **No Guitar**, **Original** and **Guitar Only** recordings, and **Hide songs in library** leaves only new songs. A song plays its **Original** recording by default. Switch to **No Guitar** or **Guitar Only** under the play button, as described in [Practice](#practice).

Scores list only their guitar parts, skipping vocals, bass, drums and keys. A song opens on the guitar part with the most notes. When the score has more, the part name above the title is a menu: choose **Lead** or **Rhythm** there. The recordings and mix stay, but fingering edits apply only to the part where you made them.

On the Windows launcher, **Change folder** saves a new songs folder for future sessions. **Choose files** lets you select a chart and its recordings for a single import. Enable **Library → Watch songs folder** for automatic updates from the saved folder every five seconds while GuitarDrop is open. The initial folder can be set with `GUITARDROP_TABS_DIR` before starting the launcher. On other platforms it defaults to Downloads.

GuitarDrop pairs the score with a completed SongHaven recording by artist and title, including recording versions such as live or acoustic. The Library asks for a choice when multiple recordings fit, or when a revised score no longer has the part you chose. A tab can be used on its own while waiting for audio. SongHaven’s original, Studio mixes and paired UltraStar lyrics can arrive later and update the same entry. You can also keep same-named audio, mixes and TXT, LRC, SRT or VTT lyrics beside a downloaded tab. Choose the recording under the play button. Open **Lyrics** below the tablature and click a timestamp to seek.

| Source | How to use it |
| --- | --- |
| Guitar Pro or MusicXML | Choose **Import song → Choose files**. The importer offers the six-string guitar parts and opens the one with the most notes. A score with no guitar part offers its pitched staves instead. It reads written string and fret directions, tuning, capo, tempo changes, repeats and techniques. Pitched notation receives suggested guitar positions. |
| ASCII tablature | Paste six aligned lines or open a TXT or TAB file. Use high e through low E, with a vertical bar before the fret numbers. Set a tempo. Each bar spans four beats, with timing estimated from horizontal spacing. Supported symbols: `7b9` bend, `7b9r7` bend and release, `5h7` hammer-on, `7p5` pull-off, `5/7` and `7\5` slides, a lone `/` or `\` to slide in or off, `~` vibrato, `x` dead note and `<12>` natural harmonic. |
| Songhaven library | Choose **Import song → SongHaven library**. Select a guitar tab attached to an active download, or a vocal melody from an UltraStar chart. Either can include its paired recording. Songhaven’s **Downloads → Guitar practice** opens the picker for that specific arrangement. The local launcher reads the sibling Songhaven directory, including when Songhaven is closed. |
| Songhaven export | Select the Audio + TXT files together. UltraStar pitches become a guitar arrangement of the vocal melody. A duet opens on the first voice; switch voices above the title. A whole-octave shift is shown if needed to fit the guitar. |
| GuitarDrop Studio | Double-click **guitardrop-studio.bat**. Under **Watch the Songhaven folder**, choose your songs folder. Approve the songs to process and keep Studio open. It writes **(Guitar)** and **(No Guitar)** beside each original. GuitarDrop’s library watcher picks up both. A song starts on its original. Choose **No Guitar** under the play button to play the part yourself, and GuitarDrop remembers that choice for the song. |

## Find songs in the library

- **Show** filters the library: songs with a guitar tab, vocal melodies only, complete songs (a tab with the No Guitar, Original and Guitar Only recordings), songs missing a No Guitar mix, songs without recordings, imported songs or built-in ones. Each choice shows how many songs it keeps, counted within your search.
- **Sort by** orders songs by when you last opened or added them, by title, artist, tempo or length. The button next to it reverses the order, for example **A to Z** to **Z to A**. Songs imported before this order existed have no date added and sort last.
- The browser remembers the filter and the order.

### Delete several songs

Click **Select**, or Ctrl-click (Cmd-click on a Mac) or Shift-click a song. While selecting:

- A click picks or unpicks one song.
- Shift-click picks every song from the last one you clicked to this one. Shift-click a picked song to unpick that range instead.
- Ctrl+A (Cmd+A) picks every song shown. **Clear** unpicks them all.
- **Delete** in the bar, or the Delete key, asks once for all the picked songs. Deleted songs follow the same rules as **Delete from library** below.
- **Done** or Escape stops selecting.

Only the songs shown are acted on, so a filter or search never deletes a song you can't see.

## Manage your library

Every song has a **⋯** button on its library card and a **Manage song** button above its fretboard, the five built-in studies included. Changes apply when you click **Save changes**.

- **Add tab** or **Replace tab**: choose a Guitar Pro, MusicXML or ASCII tab, for example to give a vocal melody a real guitar part or to swap in a better transcription. The title, recordings, lyrics, mix and audio offset stay. The new tab opens on its main part. A tab added this way stays when the folder's own chart changes later.
- **Add recordings**: choose one or more audio files. Names ending in **(No Guitar)**, **(Guitar)**, **(Karaoke)** or **(Vocals)** set the role, and a plain name counts as **Original**. Change a role before saving if needed. A new file replaces the one already in that role.
- **Remove** a recording with its bin icon. The undo arrow keeps it. If you remove the recording you chose to play, the song goes back to its default, the original when it has one.
- **Delete from library** asks for confirmation, then removes the copies saved in this browser. The files on your computer stay. While **Watch songs folder** is on, a deleted folder song isn't added back. Import it again from **Import song** to restore it.
- Deleting a built-in study hides it for good in this browser and drops any changes you made to it.

## Practice

- Press **Space** to play or pause and **← / →** to step between note onsets. Click a number in the scrolling tab to seek.
- **Play along with**, under the play button, switches the recording: **Original**, **No Guitar**, **Guitar Only**, **Karaoke**, **Vocals** or **Off** for the synthesized guide alone. Press **R** to step through them. The switch keeps your place in the song and doesn't stop the music. Songs start on the original, and the browser remembers the recording you pick for each song.
- **Tab timing**, next to **Play along with**, lines the tab up with the recording. **−** moves the tab 10 ms earlier and **+** 10 ms later; Shift-click moves it 100 ms. The **[** and **]** keys do the same, with Shift for 100 ms. If the notes light up before you hear them, move the tab later. The music keeps playing while you adjust, and the song keeps its timing between sessions. It is the same setting as **Audio offset** in **Audio settings**, which takes an exact value, for example to skip a long intro.
- While a recording plays, the tab follows it, so the timing you set holds every time you press play.
- The menu above the fretboard sets how many notes ahead it shows, or turns the look-ahead off. The browser remembers it between sessions.
- Set playback speed from 25% to 150%. The guide keeps its pitch and the backing recording uses browser pitch preservation.
- Turn on **Loop section**, enter the start and end in original recording seconds, then click the checkmark.
- The hand in **Hand guide** lights every finger that's down. In a chord, a ring marks the finger on the current note; click a note name below the hand to switch. Fingers the next notes need before the hand shifts have a dashed outline, as on the fretboard. They follow the look-ahead setting.
- Open the pencil in **Hand guide** to change a finger or move a note to another string at the same pitch. For chords, select the note to edit first.
- The synthesized guitar guide plays the written notes when no recording is attached. With a recording it stays off unless you switch it on under **Audio settings**, which saves the choice with the track. Adjust the recording offset there too. A positive offset skips into the audio. A negative offset delays its start.
- **Listen to guitar** compares one detected pitch at a time with the current notes. Headphones help the microphone pick up the guitar separately from the guide and backing.

## Scope and reuse

Guitar Pro and MusicXML parsing use [alphaTab’s score importer](https://alphatab.net/docs/reference/types/importer/scoreloader/). Practice playback covers fretted pitches, rests, chords, tied notes and the techniques above. Guitar Pro files carry all of them. alphaTab’s MusicXML reader brings bends, hammer-ons, pull-offs, taps and vibrato, but not slides. Trills, whammy-bar dips and let-ring use the written notes. ASCII input assumes standard tuning. Score images and PDFs require conversion to MusicXML or tablature before import.

The local Songhaven adapter reuses its title/artist matching and chart-pairing rules, including explicit selection, opt-out and recording versions. Singing contributed the original-time playback model, Karaoke Studio stem selection, text decoding, YIN pitch detector and the opening melody of its Beethoven study. Copperline Shuffle, Slow Burn, Midnight Run and Open Water are original practice studies.

~~~sh
npm test
npm run build
~~~

The production build is written to dist. To run it locally with the Songhaven picker and folder watcher, stop the development server and run npm exec vite preview. A static host supports manual file imports and practice playback.

