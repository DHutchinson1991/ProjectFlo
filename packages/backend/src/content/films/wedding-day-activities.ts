export type WeddingFilmMoment = {
  name: string;
  durationSeconds: number;
  key: boolean;
};

export type WeddingFilmActivity = {
  name: string;
  moments: WeddingFilmMoment[];
};

export function weddingDayFilmActivities(): WeddingFilmActivity[] {
  return [
  {
    "name": "Bridal Prep",
    "moments": [
      {
        "name": "Hair & Makeup",
        "durationSeconds": 3600,
        "key": false
      },
      {
        "name": "Getting Dressed",
        "durationSeconds": 900,
        "key": true
      },
      {
        "name": "Final Touches & Veil",
        "durationSeconds": 600,
        "key": false
      },
      {
        "name": "Father of Bride Reaction",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Bridesmaids Preparation",
        "durationSeconds": 600,
        "key": false
      }
    ]
  },
  {
    "name": "Groom Prep",
    "moments": [
      {
        "name": "Getting Dressed",
        "durationSeconds": 900,
        "key": false
      },
      {
        "name": "Suit-Up & Tie",
        "durationSeconds": 600,
        "key": true
      },
      {
        "name": "Groomsmen Candids",
        "durationSeconds": 1200,
        "key": false
      },
      {
        "name": "Gift / Letter Exchange",
        "durationSeconds": 600,
        "key": true
      }
    ]
  },
  {
    "name": "First Look",
    "moments": [
      {
        "name": "Setup & Anticipation",
        "durationSeconds": 300,
        "key": false
      },
      {
        "name": "The Reveal",
        "durationSeconds": 180,
        "key": true
      },
      {
        "name": "Couple's Reaction",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Quick Portraits",
        "durationSeconds": 600,
        "key": false
      }
    ]
  },
  {
    "name": "Ceremony",
    "moments": [
      {
        "name": "Guest Seating",
        "durationSeconds": 600,
        "key": false
      },
      {
        "name": "Bride Arrival",
        "durationSeconds": 180,
        "key": false
      },
      {
        "name": "Officiant Welcome",
        "durationSeconds": 120,
        "key": false
      },
      {
        "name": "Groom Takes Position",
        "durationSeconds": 120,
        "key": true
      },
      {
        "name": "Bridal Party Processional",
        "durationSeconds": 240,
        "key": true
      },
      {
        "name": "Bride Entrance",
        "durationSeconds": 180,
        "key": true
      },
      {
        "name": "Giving Away",
        "durationSeconds": 120,
        "key": true
      },
      {
        "name": "Opening Remarks",
        "durationSeconds": 180,
        "key": false
      },
      {
        "name": "Readings",
        "durationSeconds": 300,
        "key": false
      },
      {
        "name": "Vows Exchange",
        "durationSeconds": 420,
        "key": true
      },
      {
        "name": "Ring Exchange",
        "durationSeconds": 180,
        "key": true
      },
      {
        "name": "Unity Ceremony",
        "durationSeconds": 240,
        "key": false
      },
      {
        "name": "Pronouncement",
        "durationSeconds": 60,
        "key": true
      },
      {
        "name": "First Kiss",
        "durationSeconds": 60,
        "key": true
      },
      {
        "name": "Recessional",
        "durationSeconds": 180,
        "key": true
      },
      {
        "name": "Confetti & Celebration",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Receiving Line",
        "durationSeconds": 300,
        "key": false
      }
    ]
  },
  {
    "name": "Family Portraits",
    "moments": [
      {
        "name": "Immediate Family",
        "durationSeconds": 600,
        "key": true
      },
      {
        "name": "Extended Family Groups",
        "durationSeconds": 600,
        "key": false
      },
      {
        "name": "Bridal Party",
        "durationSeconds": 600,
        "key": false
      }
    ]
  },
  {
    "name": "Couple Portraits",
    "moments": [
      {
        "name": "Location Walk",
        "durationSeconds": 300,
        "key": false
      },
      {
        "name": "Formal Portraits",
        "durationSeconds": 900,
        "key": true
      },
      {
        "name": "Candid / Lifestyle",
        "durationSeconds": 900,
        "key": false
      },
      {
        "name": "Dramatic / Creative",
        "durationSeconds": 600,
        "key": true
      }
    ]
  },
  {
    "name": "Cocktail Hour",
    "moments": [
      {
        "name": "Guest Mingling",
        "durationSeconds": 1800,
        "key": false
      },
      {
        "name": "Canapés & Drinks",
        "durationSeconds": 1200,
        "key": false
      },
      {
        "name": "Candid Guest Moments",
        "durationSeconds": 600,
        "key": false
      }
    ]
  },
  {
    "name": "Reception",
    "moments": [
      {
        "name": "Grand Entrance",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Welcome & Seating",
        "durationSeconds": 600,
        "key": false
      },
      {
        "name": "Dinner Service",
        "durationSeconds": 3600,
        "key": false
      },
      {
        "name": "Table Candids",
        "durationSeconds": 1200,
        "key": false
      }
    ]
  },
  {
    "name": "First Dance",
    "moments": [
      {
        "name": "First Dance",
        "durationSeconds": 240,
        "key": true
      },
      {
        "name": "Parent Dances",
        "durationSeconds": 360,
        "key": true
      }
    ]
  },
  {
    "name": "Speeches & Toasts",
    "moments": [
      {
        "name": "Best Man Speech",
        "durationSeconds": 600,
        "key": true
      },
      {
        "name": "Father of Bride Speech",
        "durationSeconds": 600,
        "key": true
      },
      {
        "name": "Groom / Couple Speech",
        "durationSeconds": 600,
        "key": true
      },
      {
        "name": "Maid of Honour Speech",
        "durationSeconds": 480,
        "key": false
      }
    ]
  },
  {
    "name": "Detail Shots",
    "moments": [
      {
        "name": "Rings & Jewellery",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Flowers & Bouquet",
        "durationSeconds": 300,
        "key": false
      },
      {
        "name": "Table Settings & Décor",
        "durationSeconds": 600,
        "key": false
      },
      {
        "name": "Stationery & Signage",
        "durationSeconds": 300,
        "key": false
      }
    ]
  },
  {
    "name": "Send Off",
    "moments": [
      {
        "name": "Sparkler / Confetti Line",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Couple Exit",
        "durationSeconds": 300,
        "key": true
      },
      {
        "name": "Getaway Car",
        "durationSeconds": 180,
        "key": false
      }
    ]
  }
];
}
