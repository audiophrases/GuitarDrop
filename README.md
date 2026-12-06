# GuitarDrop

A local six-string guitar practice studio. Play one of four included studies or import a chart. The fretboard labels the left-hand finger, the scrolling tab labels the fret, and the bracket shows the current hand position. Ghost markers preview the next notes: the next one is nearly solid and later ones fade, so a marker brightens as its note approaches. Select a note in **Up next** to jump to it.

## Run

On Windows, double-click **start-guitardrop.cmd**. The launcher uses Node.js 22 or newer and installs the project dependencies on first use. Alternatively, run these commands from the project directory.

~~~sh
npm ci
npm start
~~~

Open [GuitarDrop](http://127.0.0.1:4321/). Imported charts, attached recordings and manual fingerings are saved in this browser’s IndexedDB. Use the same browser and address to reopen your library.

## Bring in music

| Source | How to use it |
| --- | --- |
| Guitar Pro or MusicXML | Choose **Import tab → Choose files**. Select a six-string guitar or pitched staff when the score has multiple parts. The importer reads written string and fret directions, tuning, capo, tempo changes and repeats. Pitched notation receives suggested guitar positions. |
| ASCII tablature | Paste six aligned lines or open a TXT or TAB file. Use high e through low E, with a vertical bar before the fret numbers. Set a tempo. Each bar spans four beats, with timing estimated from horizontal spacing. |
| Songhaven library | Choose **Import tab → Songhaven**. Select a guitar tab attached to an active download, or a vocal melody from an UltraStar chart. Either can include its paired recording. Songhaven’s **Downloads → Guitar practice** opens the picker for that specific arrangement. The local launcher reads the sibling Songhaven directory, including when Songhaven is closed. |
| Songhaven export | Select the Audio + TXT files together. UltraStar pitches become a guitar arrangement of the vocal melody. Select a voice for duets. A whole-octave shift is shown if needed to fit the guitar. |
| GuitarDrop Studio | Double-click **guitardrop-studio.bat**. It opens Singing’s Karaoke Studio, preset to isolate the guitar, from the sibling singing folder. Under **Watch the Songhaven folder**, choose songhaven\downloads once. Every song there gets **(Guitar)** and **(No Guitar)** MP3s saved beside it, and new downloads follow while the page stays open. The studio remembers its own folder, so it never makes karaoke versions. Import the score with **(No Guitar)** to play along, or with **(Guitar)** alone to listen to the part. When several audio files are selected, GuitarDrop prefers the no-guitar mix, then the karaoke instrumental. You can switch the recording later under **Audio settings**. |

## Practice

- Press **Space** to play or pause and **← / →** to step between note onsets. Click a number in the scrolling tab to seek.
- Set playback speed from 25% to 150%. The guide keeps its pitch and the backing recording uses browser pitch preservation.
- Turn on **Loop section**, enter the start and end in original recording seconds, then click the checkmark.
- Open the pencil in **Hand guide** to change a finger or move a note to another string at the same pitch. For chords, select the note to edit first.
- The synthesized guitar guide plays the written notes when no recording is attached. With a recording it stays off unless you switch it on under **Audio settings**, which saves the choice with the track. Adjust the recording offset there too. A positive offset skips into the audio. A negative offset delays its start.
- **Listen to guitar** compares one detected pitch at a time with the current notes. Headphones help the microphone pick up the guitar separately from the guide and backing.

## Scope and reuse

Guitar Pro and MusicXML parsing use [alphaTab’s score importer](https://alphatab.net/docs/reference/types/importer/scoreloader/). Practice playback covers fretted pitches, rests, chords and tied notes. Expressive details such as bends, slides and vibrato use the written fret pitches. ASCII input assumes standard tuning. Score images and PDFs require conversion to MusicXML or tablature before import.

The local Songhaven adapter reuses its title/artist matching and chart-pairing rules, including explicit selection, opt-out and recording versions. Singing contributed the original-time playback model, Karaoke Studio stem selection, text decoding, YIN pitch detector and the opening melody of its Beethoven study. Copperline Shuffle, Midnight Run and Open Water are original practice studies.

~~~sh
npm test
npm run build
~~~

The production build is written to dist. To run it locally with the Songhaven picker, stop the development server and run npm exec vite preview. A static host supports file imports and practice playback. The Songhaven picker needs the local server.

