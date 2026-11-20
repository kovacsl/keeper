/** The previous keeper's logbook. Index = page number. */
export const PAGES: Record<number, { where: string; text: string }> = {
  1: {
    where: "the desk",
    text: "Day one of my tenure. The lamp is old but it burns. I have oil for six months. I will need to find more.",
  },
  2: {
    where: "the village",
    text: "Day forty. I rowed to the village. They waved from the jetty. They said they would come when the weather turned.",
  },
  3: {
    where: "the wreck",
    text: "Day sixty-one. A ship tonight. It saw the light and came too close. I did not know a light could be wrong.",
  },
  4: {
    where: "a stranger's coat",
    text: "Day seventy. There are initials cut into the stairs. M. M. M. All in the same hand. All in mine.",
  },
  5: {
    where: "the cave",
    text: "Day ninety. People in the cave by the point. They are afraid of the light. They think it brings raiders. Maybe it does.",
  },
  6: {
    where: "the ruin",
    text: "Day one hundred and twelve. I rang the bell at the ruin. Something answered. I have decided it was an echo.",
  },
  7: {
    where: "the nearest lighthouse",
    text: "Day one of my tenure. The lamp is old but it burns. I have oil for—\n\n(The rest is torn away.)",
  },
  8: {
    where: "a bottle on the tide",
    text: "Day one hundred and ninety. The last of the oil is gone. I have built a brazier under the lens and I burn driftwood. It is not the same. The other lighthouse went dark tonight. I watched it go.",
  },
  9: {
    where: "the lookout tower",
    text: "Day one hundred and seventy. Someone asked me who the light is for. I said I did not know. It was the truest thing I have said here.",
  },
  10: {
    where: "the far lighthouse",
    text: "Day two hundred. I am leaving the lamp warm for whoever comes next. Do not look for me. Look after it.",
  },
  11: {
    where: "under the lamp",
    text: "If no one comes back, keep it on anyway.",
  },
};

export const PAGE_COUNT = 11;
