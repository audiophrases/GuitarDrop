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

Click **Import song** to browse `D:\SongHaven - SONGS` on Windows. Pick a song, select a part if the score has several, and click **Add to library**. GuitarDrop groups the chart, original recording, guitar mixes and lyrics by filename within each folder. For example, **Entre Dos Aguas** opens with **No Guitar** as its practice mix. You can also select **Original** or **Guitar Only**.

Use **Choose folder** to browse another folder and its subfolders, or **Choose files** to select a chart and its recordings together. For automatic updates from the default folder, enable **Library → Watch songs folder**. GuitarDrop checks every five seconds while open and remembers the watch setting. To change the launcher's default directory, set `GUITARDROP_TABS_DIR` before starting it. On other platforms the default is Downloads.

GuitarDrop pairs the score with a completed SongHaven recording by artist and title, including recording versions such as live or acoustic. The Library asks for a choice when multiple recordings or guitar parts fit. A tab can be used on its own while waiting for audio. SongHaven’s original, Studio mixes and paired UltraStar lyrics can arrive later and update the same entry. You can also keep same-named audio, mixes and TXT, LRC, SRT or VTT lyrics beside a downloaded tab. Select a mix under **Audio settings → Recording**. Open **Lyrics** below the tablature and click a timestamp to seek.

| Source | How to use it |
| --- | --- |
| Guitar Pro or MusicXML | Choose **Import song → Choose files**. Select a six-string guitar or pitched staff when the score has multiple parts. The importer reads written string and fret directions, tuning, capo, tempo changes, repeats and techniques. Pitched notation receives suggested guitar positions. |
| ASCII tablature | Paste six aligned lines or open a TXT or TAB file. Use high e through low E, with a vertical bar before the fret numbers. Set a tempo. Each bar spans four beats, with timing estimated from horizontal spacing. Supported symbols: `7b9` bend, `7b9r7` bend and release, `5h7` hammer-on, `7p5` pull-off, `5/7` and `7\5` slides, a lone `/` or `\` to slide in or off, `~` vibrato, `x` dead note and `<12>` natural harmonic. |
| Songhaven library | Choose **Import song → SongHaven library**. Select a guitar tab attached to an active download, or a vocal melody from an UltraStar chart. Either can include its paired recording. Songhaven’s **Downloads → Guitar practice** opens the picker for that specific arrangement. The local launcher reads the sibling Songhaven directory, including when Songhaven is closed. |
| Songhaven export | Select the Audio + TXT files together. UltraStar pitches become a guitar arrangement of the vocal melody. Select a voice for duets. A whole-octave shift is shown if needed to fit the guitar. |
| GuitarDrop Studio | Double-click **guitardrop-studio.bat**. Under **Watch the Songhaven folder**, choose your songs folder. Approve the songs to process and keep Studio open. It writes **(Guitar)** and **(No Guitar)** beside each original. GuitarDrop’s library watcher picks up both. **Automatic** uses No Guitar first, followed by Karaoke, Original and Guitar Only when available. |

## Practice

- Press **Space** to play or pause and **← / →** to step between note onsets. Click a number in the scrolling tab to seek.
- Set playback speed from 25% to 150%. The guide keeps its pitch and the backing recording uses browser pitch preservation.
- Turn on **Loop section**, enter the start and end in original recording seconds, then click the checkmark.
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

