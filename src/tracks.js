export const channels = [
  ['vocal', 'Lead Vocals'], ['backing', 'Backing Vocals'], ['bass', 'Bass'],
  ['guitar', 'Guitar'], ['drums', 'Drums'], ['percussion', 'Percussion'],
  ['keyboard', 'Keyboard'], ['piano', 'Piano'], ['doubleBass', 'Double bass'],
  ['organ', 'Organ'], ['violins', 'Violins'], ['cellos', 'Cellos'],
  ['flute', 'Flute'], ['bayan', 'Accordion'], ['brass', 'Brass'], ['fx', 'FX']
];

export const tracks = [{
  title: 'Life is a dream',
  folder: 'track-01',
  art: 'track-01.jpg',
  concertApplause: [70.25, 126.5],
  concertVocalStart: 4.6,
  ambientRoot: 51, // E-flat 3
  ambientThird: 3,
  ambientLayers: {
    duration: 96,
    chords: [
      { offset: -7, third: 3, // A-flat minor
        windows: [{ start: 12, end: 27 }, { start: 49.4, end: 60 }, { start: 84, end: 94 }] },
      { offset: -4, third: 4, // C-flat major
        windows: [{ start: 30, end: 49.4 }, { start: 61, end: 80.4 }] }
    ],
    entries: [
      { offset: 22, start: 9, end: 25, level: 0.15 },
      { offset: 20, start: 24, end: 39, level: 0.14 },
      { offset: 26, start: 49, end: 56, level: 0.11 }
    ]
  },
  stems: {
    bass: 'Bass.mp3',
    drums: 'Drums.mp3',
    fx: { file: 'FX.mp3', gain: 0.4 },
    guitar: 'Guitar.mp3',
    keyboard: 'Keyboard.mp3',
    piano: { file: 'Piano.mp3', revision: '831d598' },
    violins: 'Violins.mp3',
    vocal: 'Vocal.mp3'
  }
}, {
  title: 'Strangers',
  folder: 'track-02',
  art: 'track-02.jpg',
  concertApplause: [67.5, 162.2],
  concertVocalStart: 7,
  concertSound: { room: 0.94, crowd: 0.36, applause: 1.48 },
  ambientRoot: 49, // C-sharp 3
  ambientThird: 3,
  ambientLayers: {
    duration: 90,
    chords: [
      { offset: -2, third: 4, // B major
        windows: [{ start: 13, end: 25 }, { start: 44, end: 56 }, { start: 78, end: 88 }] },
      { offset: -9, third: 4, // E major
        windows: [{ start: 27, end: 44 }, { start: 57, end: 75 }] }
    ],
    entries: [
      { offset: 19, start: 6, end: 22, level: 0.15 },
      { offset: 22, start: 15, end: 32, level: 0.12 },
      { offset: 26, start: 72, end: 84, level: 0.10 }
    ]
  },
  stems: {
    vocal: 'Vocal.mp3',
    backing: 'Back vocals.mp3',
    bass: 'Bass.mp3',
    guitar: 'Guitar.mp3',
    drums: 'Drums.mp3',
    percussion: 'Percussion.mp3',
    piano: 'Piano.mp3',
    violins: 'Violins.mp3',
    cellos: 'Cellos.mp3',
    flute: 'Flute.mp3',
    fx: 'FX.mp3'
  }
}, {
  title: 'Charlie',
  folder: 'track-03',
  art: 'track-03.jpg',
  concertApplause: [130.4, 193.4],
  concertVocalStart: 17.75,
  concertSound: { room: 0.86, crowd: 0.26, applause: 1.30 },
  ambientRoot: 57, // A3
  ambientThird: 3,
  ambientLayers: {
    duration: 100,
    chords: [
      { offset: -9, third: 4, // C major
        windows: [{ start: 14, end: 28 }, { start: 50, end: 63 }, { start: 86, end: 98 }] },
      { offset: -4, third: 4, // F major
        windows: [{ start: 30, end: 50 }, { start: 64, end: 82 }] }
    ],
    entries: [
      { offset: 19, start: 16, end: 33, level: 0.14 },
      { offset: 22, start: 45, end: 61, level: 0.11 },
      { offset: 26, start: 79, end: 93, level: 0.09 }
    ]
  },
  stems: {
    vocal: 'Vocal.mp3',
    backing: 'Back Vocals.mp3',
    bass: 'Bass.mp3',
    guitar: 'Guitar.mp3',
    drums: 'Drums.mp3',
    percussion: 'Percussion.mp3',
    keyboard: 'Keyboards.mp3',
    piano: 'Piano.mp3'
  }
}, {
  title: "Someone's in trouble",
  folder: 'track-04',
  art: 'track-04.jpg',
  concertApplause: [69.6, 125.6],
  concertVocalStart: 17.74,
  concertSound: { room: 1.08, crowd: 0.30, applause: 1.53 },
  ambientRoot: 47, // B2
  ambientThird: 4,
  ambientLayers: {
    duration: 88,
    chords: [
      { offset: -7, third: 4, // E major
        windows: [{ start: 11, end: 23 }, { start: 40, end: 51 }, { start: 76, end: 86 }] },
      { offset: -3, third: 3, // G-sharp minor
        windows: [{ start: 24, end: 40 }, { start: 52, end: 72 }] }
    ],
    entries: [
      { offset: 23, start: 5, end: 18, level: 0.11 },
      { offset: 19, start: 38, end: 54, level: 0.16 },
      { offset: 26, start: 68, end: 82, level: 0.11 }
    ]
  },
  stems: {
    vocal: 'Vocal.mp3',
    bass: 'Bass.mp3',
    guitar: 'Guitar.mp3',
    drums: 'Drums.mp3',
    violins: 'Violins.mp3',
    cellos: 'Cello.mp3',
    flute: 'Flute.mp3',
    brass: 'Brass.mp3'
  }
}, {
  title: "We're sorry",
  folder: 'track-05',
  art: 'track-05.jpg',
  concertApplause: [141.6, 196.9],
  concertVocalStart: 19.85,
  concertSound: { room: 0.96, crowd: 0.22, applause: 1.42 },
  ambientRoot: 45, // A2
  ambientThird: 3,
  ambientLayers: {
    duration: 108,
    chords: [
      { offset: -4, third: 4, // F major
        windows: [{ start: 15, end: 30 }, { start: 53, end: 68 }, { start: 94, end: 106 }] },
      { offset: -7, third: 3, // D minor
        windows: [{ start: 34, end: 53 }, { start: 70, end: 90 }] }
    ],
    entries: [
      { offset: 15, start: 15, end: 37, level: 0.15 },
      { offset: 22, start: 85, end: 101, level: 0.12 }
    ]
  },
  stems: {
    vocal: 'Vocal.mp3',
    backing: 'Back Vocals.mp3',
    bass: 'Bass.mp3',
    guitar: 'Guitar.mp3',
    drums: 'Drums.mp3',
    keyboard: 'Keyboards.mp3',
    piano: 'Piano.mp3',
    doubleBass: 'Contrabass.mp3',
    organ: 'Organ.mp3',
    fx: 'FX.mp3'
  }
}, {
  title: "Save Our Hearts",
  folder: 'track-06',
  art: 'track-06.jpg',
  concertApplause: [93.5, 132.5],
  concertVocalStart: 12.05,
  concertSound: { room: 0.92, crowd: 0.32, applause: 1.44 },
  ambientRoot: 49,
  ambientThird: 4,
  ambientLayers: {
    duration: 94,
    chords: [
      { offset: -7, third: 4, windows: [{ start: 12.2, end: 26.3 }, { start: 52.6, end: 63.9 }, { start: 81.8, end: 92.1 }] },
      { offset: 3, third: 3, windows: [{ start: 28.2, end: 50.8 }, { start: 64.9, end: 79.9 }] }
    ],
    entries: [
      { offset: 19, start: 8, end: 24, level: 0.16 },
      { offset: 23, start: 34, end: 49, level: 0.12 },
      { offset: 26, start: 68, end: 85, level: 0.1 }
    ]
  },
  stems: {
    backing: "Backing vocals.mp3",
    bass: "Bass.mp3",
    drums: "Drums.mp3",
    guitar: "Guitar.mp3",
    keyboard: "Keybords.mp3",
    vocal: "Vocal.mp3",
    percussion: { file: "Balalaika.mp3", label: "Balalaika", instrument: "balalaika" }
  }
}, {
  title: "People",
  folder: 'track-07',
  art: 'track-07.jpg',
  concertApplause: [73.2, 123.5],
  concertVocalStart: 0.8,
  concertSound: { room: 0.84, crowd: 0.3, applause: 1.34 },
  ambientRoot: 49,
  ambientThird: 3,
  ambientLayers: {
    duration: 88,
    chords: [
      { offset: -9, third: 4, windows: [{ start: 11.4, end: 24.6 }, { start: 49.3, end: 59.8 }, { start: 76.6, end: 86.2 }] },
      { offset: -2, third: 4, windows: [{ start: 26.4, end: 47.5 }, { start: 60.7, end: 74.8 }] }
    ],
    entries: [
      { offset: 15, start: 5, end: 22, level: 0.14 },
      { offset: 19, start: 27, end: 42, level: 0.11 },
      { offset: 22, start: 65, end: 82, level: 0.12 }
    ]
  },
  stems: {
    bayan: "Accordion.mp3",
    backing: "Backing Vocal.mp3",
    bass: "Bass.mp3",
    drums: "Drums.mp3",
    fx: "FX.mp3",
    guitar: "Guitar.mp3",
    keyboard: "Keyboards.mp3",
    violins: "Violins.mp3",
    vocal: "Vocal.mp3",
    percussion: { file: "Balalaika.mp3", label: "Balalaika", instrument: "balalaika" }
  }
}, {
  title: "Baby Bach",
  folder: 'track-08',
  art: 'track-08.jpg',
  concertApplause: [72.3, 131.3],
  concertVocalStart: 32.25,
  concertSound: { room: 1.02, crowd: 0.24, applause: 1.46 },
  ambientRoot: 52,
  ambientThird: 3,
  ambientLayers: {
    duration: 92,
    chords: [
      { offset: -7, third: 3, windows: [{ start: 12.0, end: 25.8 }, { start: 51.5, end: 62.6 }, { start: 80.0, end: 90.2 }] },
      { offset: 3, third: 4, windows: [{ start: 27.6, end: 49.7 }, { start: 63.5, end: 78.2 }] }
    ],
    entries: [
      { offset: 19, start: 10, end: 28, level: 0.13 },
      { offset: 24, start: 36, end: 53, level: 0.13 },
      { offset: 27, start: 68, end: 86, level: 0.09 }
    ]
  },
  stems: {
    drums: "Drums.mp3",
    fx: "FX.mp3",
    flute: "Flute.mp3",
    guitar: "Guitar.mp3",
    keyboard: "Keybords.mp3",
    vocal: "Vocal.mp3",
    piano: { file: "Vibrophone.mp3", label: "Vibraphone", instrument: "vibraphone" }
  }
}, {
  title: "Little Fishes",
  folder: 'track-09',
  art: 'track-09.jpg',
  concertApplause: [67.5, 91.2],
  concertVocalStart: 0.95,
  concertSound: { room: 0.8, crowd: 0.22, applause: 1.29 },
  ambientRoot: 52,
  ambientThird: 3,
  ambientLayers: {
    duration: 77,
    chords: [
      { offset: -7, third: 3, windows: [{ start: 10.0, end: 21.6 }, { start: 43.1, end: 52.4 }, { start: 67.0, end: 75.5 }] },
      { offset: -2, third: 4, windows: [{ start: 23.1, end: 41.6 }, { start: 53.1, end: 65.5 }] }
    ],
    entries: [
      { offset: 19, start: 7, end: 19, level: 0.13 },
      { offset: 22, start: 23, end: 38, level: 0.12 },
      { offset: 27, start: 58, end: 72, level: 0.1 }
    ]
  },
  stems: {
    backing: "Backing Vocals.mp3",
    bass: "Bass.mp3",
    drums: "Drums.mp3",
    guitar: "Guitar.mp3",
    keyboard: "Keyboards.mp3",
    percussion: "Percussion.mp3",
    piano: "Piano.mp3",
    vocal: "Vocal.mp3",
    bayan: { file: "Ukulele.mp3", label: "Ukulele", instrument: "ukulele" }
  }
}, {
  title: "We Live, We Love",
  folder: 'track-10',
  art: 'track-10.jpg',
  concertApplause: [87.9, 123.1],
  concertVocalStart: 13.5,
  concertSound: { room: 1.02, crowd: 0.37, applause: 1.52 },
  ambientRoot: 54,
  ambientThird: 3,
  ambientLayers: {
    duration: 93,
    chords: [
      { offset: -7, third: 3, windows: [{ start: 12.1, end: 26.0 }, { start: 52.1, end: 63.2 }, { start: 80.9, end: 91.1 }] },
      { offset: -4, third: 4, windows: [{ start: 27.9, end: 50.2 }, { start: 64.2, end: 79.0 }] }
    ],
    entries: [
      { offset: 15, start: 10, end: 27, level: 0.14 },
      { offset: 22, start: 39, end: 58, level: 0.11 },
      { offset: 24, start: 67, end: 86, level: 0.12 }
    ]
  },
  stems: {
    backing: "Backing vocals.mp3",
    bass: "Bass.mp3",
    drums: "Drums.mp3",
    fx: "FX.mp3",
    guitar: "Guitar.mp3",
    organ: "Organ.mp3",
    vocal: "Vocal.mp3"
  }
}, {
  title: "Addicted To You",
  folder: 'track-11',
  art: 'track-11.jpg',
  concertApplause: [146.7, 238.4],
  concertVocalStart: 13.6,
  concertSound: { room: 1.08, crowd: 0.28, applause: 1.48 },
  ambientRoot: 47,
  ambientThird: 3,
  ambientLayers: {
    duration: 110,
    chords: [
      { offset: 3, third: 4, windows: [{ start: 14.3, end: 30.8 }, { start: 61.6, end: 74.8 }, { start: 95.7, end: 107.8 }] },
      { offset: 8, third: 4, windows: [{ start: 33.0, end: 59.4 }, { start: 75.9, end: 93.5 }] }
    ],
    entries: [
      { offset: 19, start: 15, end: 31, level: 0.14 },
      { offset: 22, start: 46, end: 66, level: 0.13 },
      { offset: 27, start: 81, end: 103, level: 0.1 }
    ]
  },
  stems: {
    backing: "Backing vocal.mp3",
    bass: "Bass.mp3",
    drums: "Drums.mp3",
    guitar: "Guitar.mp3",
    keyboard: "Keyboards.mp3",
    vocal: "Main vocals.mp3",
    organ: "Organ.mp3",
    piano: "Piano.mp3"
  }
}, {
  title: "Charlie's Dream",
  folder: 'track-12',
  art: 'track-12.jpg',
  concertApplause: [101.8, 130.5],
  concertVocalStart: 9.5,
  concertSound: { room: 0.94, crowd: 0.31, applause: 1.49 },
  ambientRoot: 52,
  ambientThird: 4,
  ambientLayers: {
    duration: 97,
    chords: [
      { offset: -7, third: 4, windows: [{ start: 12.6, end: 27.2 }, { start: 54.3, end: 66.0 }, { start: 84.4, end: 95.1 }] },
      { offset: -3, third: 3, windows: [{ start: 29.1, end: 52.4 }, { start: 66.9, end: 82.5 }] }
    ],
    entries: [
      { offset: 19, start: 9, end: 28, level: 0.15 },
      { offset: 23, start: 30, end: 49, level: 0.12 },
      { offset: 26, start: 69, end: 90, level: 0.1 }
    ]
  },
  stems: {
    bayan: "Accordion.mp3",
    backing: "Backing vocals.mp3",
    bass: "Bass.mp3",
    brass: "Brass.mp3",
    drums: "Drums.mp3",
    guitar: "Guitar.mp3",
    violins: "Violins.mp3",
    vocal: "Vocal.mp3"
  }
}, {
  title: "Ships Are Coming Home",
  folder: 'track-13',
  art: 'track-13.jpg',
  concertApplause: [185.2, 241.1],
  concertVocalStart: 22.4,
  concertSound: { room: 1.1, crowd: 0.24, applause: 1.51 },
  ambientRoot: 54,
  ambientThird: 3,
  ambientLayers: {
    duration: 112,
    chords: [
      { offset: -4, third: 4, windows: [{ start: 14.6, end: 31.4 }, { start: 62.7, end: 76.2 }, { start: 97.4, end: 109.8 }] },
      { offset: -7, third: 3, windows: [{ start: 33.6, end: 60.5 }, { start: 77.3, end: 95.2 }] }
    ],
    entries: [
      { offset: 15, start: 14, end: 36, level: 0.12 },
      { offset: 22, start: 45, end: 66, level: 0.16 },
      { offset: 26, start: 80, end: 105, level: 0.12 }
    ]
  },
  stems: {
    cellos: "Cello.mp3",
    doubleBass: "Contrabass.mp3",
    fx: "FX.mp3",
    guitar: "Guitar.mp3",
    percussion: "Percussion.mp3",
    violins: "Violins.mp3",
    vocal: "Vocals.mp3"
  }
}, {
  title: "We've Met So Long Ago",
  folder: 'track-14',
  art: 'track-14.jpg',
  concertApplause: [82.5, 165.3],
  concertVocalStart: 21.45,
  concertSound: { room: 1.04, crowd: 0.33, applause: 1.5 },
  ambientRoot: 52,
  ambientThird: 3,
  ambientLayers: {
    duration: 104,
    chords: [
      { offset: -4, third: 4, windows: [{ start: 13.5, end: 29.1 }, { start: 58.2, end: 70.7 }, { start: 90.5, end: 101.9 }] },
      { offset: -7, third: 3, windows: [{ start: 31.2, end: 56.2 }, { start: 71.8, end: 88.4 }] }
    ],
    entries: [
      { offset: 19, start: 8, end: 26, level: 0.16 },
      { offset: 22, start: 37, end: 56, level: 0.13 },
      { offset: 27, start: 73, end: 97, level: 0.11 }
    ]
  },
  stems: {
    backing: "Backing vocal.mp3",
    brass: "Brass.mp3",
    cellos: "Cello.mp3",
    drums: "Drums.mp3",
    fx: "FX.mp3",
    flute: "Flute.mp3",
    guitar: "Guitar.mp3",
    percussion: "Percussion.mp3",
    violins: "Violin.mp3",
    vocal: "Vocal.mp3",
    organ: { file: "Orchestra Drums.mp3", label: "Orchestra Drums", instrument: "orchestraDrums" },
    bayan: { file: "Ukulele.mp3", label: "Ukulele", instrument: "ukulele" }
  }
}];
