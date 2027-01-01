# Makam Tuner

Live pitch detector for the ney (or any monophonic instrument). It shows the nearest
**perde** of the chosen **makam**, given an **ahenk** and **diapason**, with a dial
reading −3 … +3 **koma**.

## How it works

| Piece | File |
|---|---|
| Mic capture (48 kHz, 2048-sample window, new estimate every ~11 ms) | `makam_tuner/app.js` |
| Pitch detection: YIN with parabolic interpolation and a median smoother. Resistant to breath noise and octave jumps | `makam_tuner/pitch.js` |
| Ahenk → base frequency → makam perdes → nearest perde → koma deviation | `makam_tuner/theory.js` |
| Display | `makam_tuner/index.html` |

Calculation:

```
base_freq   = diapason × ahenk.ratio
perde_freq  = base_freq × perde.ratio
nearest     = perde of the makam with the smallest |log(f / perde_freq)|
koma        = piecewise-linear interpolation of f/perde_freq between the koma_positions ratios
```

Komas are unequal, so the dial interpolates within each koma segment separately. The ticks
are evenly spaced in koma units, so the +1 tick means exactly "one koma (as you defined it) sharp".
Outside the makam's range the pitch is folded by octaves, and the display shows e.g. "1 oktav tiz".
The perde name turns green when |koma| ≤ tolerance.

## Data format: `data/makam_data.json`

**The shipped file is placeholder data** (Arel-Ezgi-Uzdilek-style values on 53 Holdrian komas,
with approximate ahenk pitches).

A ratio may be written as a number `1.125`, a fraction `"9/8"`, or a power `"2^(9/53)"`.
Keys starting with `_` are ignored (use them for notes).

```jsonc
{
  // start-up values (all optional; see "Defaults" below)
  "defaults": { "ahenk": "Kız", "makam": "Rast", "diapason": 440 },

  // ratio = (frequency of the base perde in this ahenk) / diapason
  "ahenks": [
    { "name": "Bolahenk", "ratio": "2^(-7/12)" },
    { "name": "Mansur",   "ratio": "2^(-14/12)" }
  ],

  // koma index → ratio relative to the centre perde (0 = 1.0 is implied).
  // Must increase with the index. Any range works (e.g. -4..4); the dial adapts.
  "koma_positions": { "-3": 0.9615, "-2": 0.974, "-1": 0.987, "1": 1.0132, "2": 1.0267, "3": 1.0404 },

  // one or more perde düzenleri; ratios relative to the ahenk base frequency
  "perde_duzenleri": {
    "AEU": [
      { "name": "Rast",  "ratio": 1 },
      { "name": "Dügâh", "ratio": "9/8" }
    ]
  },

  "makams": [
    {
      "name": "Uşşak",
      "duzen": "AEU",                       // which düzen the names refer to
      "perdes": ["Dügâh", "Çârgâh", "Nevâ"], // names taken from that düzen
      "extra_perdes": [                     // microtonal additions for this makam
        { "name": "Segâh (Uşşak)", "ratio": "2^(16/53)" }
      ]
      // optional: "koma_positions": { ... } overrides the global table for this makam
    }
  ]
}
```

### Perde koma positions and çeşniler

Each perde in a perde düzeni may carry a `"koma"`: its position in komas from Rast on the
53-koma grid (`"komas_per_octave": 53`). If you leave it out, it is worked out from the ratio.
If you give it, it must agree with the ratio to within ½ koma, and no two perdes may share a position.

```jsonc
{ "name": "Hüseyni", "ratio": "27/16", "koma": 40 }
```

`"cesniler"` lists cinsler by the komas between consecutive perdes. Any length works, so dörtlüler can be added too:

```jsonc
"cesniler": [
  { "name": "Hicaz beşlisi", "komas": [5, 12, 5, 9] }
]
```

In the app, **makam** and **çeşni** are two separate modes:

* Choosing a **Çeşni** sets Makam to "— yok —". The **Çeşni perdesi** menu then becomes active
  and lists only the perdes on which that çeşni fits; any perde where a step would land on a
  koma the düzen has no perde for is left out. Once you pick one, the tuner uses **only the
  çeşni's perdes** (Hicaz beşlisi on Hüseyni: 40 → 45 → 57 → 62 → 71 = Hüseyni, Dik Acem,
  Nim Şehnaz, Muhayyer, Tiz Bûselik). Notes outside that range are matched an octave away.
* Choosing a **Makam** sets Çeşni and Çeşni perdesi back to "— yok —", and the tuner uses
  the makam as before.
* With neither chosen, the display asks you to choose one.

`defaults.cesni` and `defaults.cesni_perde` start the app in çeşni mode (when both are set and
the çeşni fits on that perde); otherwise it starts with `defaults.makam`.

### Solfège names (Do Re Mi …)

Under the perde name, the middle of the dial shows the perde's solfège name with its Turkish
accidental (in English mode, letters: Rast = G, Dügâh = A …). It is worked out from the perde's
koma position, with Rast = Sol and 53 komas per octave:

| Naturals | Sol 0 · La 9 · Si 18 · Do 22 · Re 31 · Mi 40 · Fa 44 |
|---|---|
| Flats | koma (1, reversed ♭) · bakiye (4, ♭ with slash) · küçük mücenneb (5, ♭) · büyük mücenneb (8) |
| Sharps | koma (1, one stem) · bakiye (4, ♯) · küçük mücenneb (5, one stem, three bars) · büyük mücenneb (8, ♯ with three bars) |

Examples: Kürdi = Si ♭5, Dik Kürdi = Si ♭4, Segâh = Si ♭1, Eviç = Fa ♯4, Dik Acem = Fa ♯1,
Mâhur = Fa ♯5. "Nim" perdes are bakiye sharps (Nim Hicaz = Do ♯4), plain ones küçük mücenneb
sharps (Hisar = Re ♯5), except Hicaz, a bakiye flat of the next note (Re ♭4), "Dik" perdes koma flats of the next note (Dik Hicaz = Re ♭1).
A position that has no AEU accidental is shown with its koma offset, e.g. "Si −2".

To spell a perde differently, add `"nota"` to it (in the düzen or in `extra_perdes`), written as
the solfège or letter name plus the komas: `"Si-4"`, `"Fa+1"`, `"Sol"` (or `"B-4"`, `"F+1"`, `"G"`).

### Defaults

The optional `"defaults"` section sets what the app shows at start-up. Any key you leave out
uses the built-in value.

| Key | Built-in value | Meaning |
|---|---|---|
| `ahenk` | first ahenk in the list | Must match an ahenk name exactly |
| `makam` | first makam in the list | Must match a makam name exactly |
| `diapason` | 440 | Hz (the older top-level `"default_diapason"` still works) |
| `tolerance` | 0.33 | ± komas counted as in tune (green) |
| `threshold_db` | −50 | Input level below which sound is ignored |
| `hold_ms` | 250 | How long a new perde must be held before the name changes |
| `microphone` | `""` (system default) | Part of an input device name, e.g. `"MacBook Pro"`; `--device N` overrides it |
| `needle_tau` | 0.12 | Seconds of averaging on the needle; larger = calmer |
| `needle_spring` | 9 | Needle follow speed (rad/s); larger = faster |
| `cesni`, `cesni_perde` | none | Çeşni to apply at start-up, and the perde it starts on |

A misspelled key or an unknown ahenk/makam name stops the app with a message saying which one.

## Nota page (`nota.html`)

The **Nota ♪** button opens the live transcription page, the same as `/nota` in the Python app:
sheet music in Arel-Ezgi-Uzdilek notation on a chosen usul (with flexible tempo), or a taksim in
**Serbest (Taksim)**, with MusicXML download. `transcribe.js` is a port of the Python app's
`makam_tuner/transcribe.py` and gives the same results. The page uses the tuner's microphone, Çalgı,
Eşik, ahenk and makam (changing the ahenk or makam here changes it on the tuner too); Nota settings you
change are remembered on the device. `nota.html?demo` plays a synthetic ney instead of the microphone.

It reads `"usuller"` and each makam's `"donanim"` from `makam_data.json`, as described in the Python app's README.

### Editing the score

After recording, tap or click a note: it turns blue and an edit bar opens at the bottom of the screen.

* **Perde**: choose from the menu (the current makam's perdes), or ▼ ▲ to step down or up.
* **Length**: the note buttons set the written length; **Oto** goes back to the length worked out from the
  playing. A shorter note leaves a rest; a longer one moves everything after it later.
* **Sil** deletes the note; **↶ Geri al** undoes the last edit (any number of times); **‹ ›** select the previous/next note.
* Keys: ↑ ↓ perde, ← → previous/next note, 1–8 length (16th, 8th, dotted 8th, quarter, dotted quarter, half,
  dotted half, whole), 0 automatic length, Delete or Backspace, Ctrl/Cmd+Z, Esc.

Edits belong to the played notes, so they stay when the tempo, usul, shortest note or grid shift is changed
afterwards, and they go into the MusicXML and the PDF. Starting a new recording or **Temizle** clears them.
