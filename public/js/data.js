/* Skinwalker Paradise — static data: cast, threats, clues, dialogue.
   Everything here is plain data so it is easy to edit (rename a character,
   add lines, change clue wording) without touching the game logic. */
(function (root) {
  'use strict';

  // The 15 seats, taken from the cast sheet in the notebook (row 1 = seats 1-5,
  // row 2 = 6-10, row 3 = 11-15). Nicknames are placeholders you can rename.
  const CAST = [
    null,
    { id: 1,  nick: 'Patchwork',  look: 'Stitched down the middle: half green, half red.',     colors: ['#6d4fa8', '#3f8f4f'] },
    { id: 2,  nick: 'Horns',      look: 'Orange horns and a mouth full of saws.',             colors: ['#e07a2a', '#2a1c14'] },
    { id: 3,  nick: 'Grin',       look: 'Green hair, lilac lenses, far too many teeth.',      colors: ['#3fa34d', '#b9a0e6'] },
    { id: 4,  nick: 'Hood',       look: 'Pointed hood, one red eye, a long scarf.',           colors: ['#3446ad', '#c4303b'] },
    { id: 5,  nick: 'Fedora',     look: 'Brown hat, dark shades, trench coat.',               colors: ['#8a5a2b', '#2fa3a0'] },
    { id: 6,  nick: 'Goggles',    look: 'Cat-eared hood and round red goggles.',              colors: ['#2a6fc4', '#d42b2b'] },
    { id: 7,  nick: 'Frost',      look: 'White hair with a blue streak. Only one eye shows.', colors: ['#86b6ea', '#8c7cb4'] },
    { id: 8,  nick: 'Shades',     look: 'Grey fur hood and green shades.',                    colors: ['#a0a0a0', '#2fa04a'] },
    { id: 9,  nick: 'Tongue',     look: 'Red eyes. The tongue never goes back in.',           colors: ['#e85a4a', '#e86a90'] },
    { id: 10, nick: 'Lens',       look: 'A camera hangs where a heart should be.',            colors: ['#2aa2b2', '#b08a5a'] },
    { id: 11, nick: 'Red Walker', look: 'Glasses, beard, red and black stripes. ID 5942.',    colors: ['#c4262f', '#2c8a4a'] },
    { id: 12, nick: 'Confetti',   look: 'Pink star lenses and a coat of coloured dots.',      colors: ['#2ab2a2', '#ea72c4'] },
    { id: 13, nick: 'Spiral',     look: 'Spiral eye, red lenses, a striped hood.',            colors: ['#ab3131', '#b4b4b4'] },
    { id: 14, nick: 'Bluefire',   look: 'Blue flame eyes and a blue stone pendant.',          colors: ['#3a7cdc', '#e8eef6'] },
    { id: 15, nick: 'Rosé',       look: 'One pink eye and a long grey coat.',                 colors: ['#ea6aa2', '#8c8c8c'] },
  ];

  const TYPES = {
    observer: {
      power: 'Watch', powerText: 'At night, pick one person. You learn if they have a flashlight, and who they used it on.',
      name: 'The Observer', short: 'Observer',
      motto: 'It watches. It learns your face.',
      how: 'Speaks as little as it can and keeps its voice calm. It counts who talks the most, and those are the ones it takes in the dark.',
      tell: 'Very few lines, and they sound patient, not scared.',
      herring: 'Shy humans are quiet too, but they sound frightened.',
    },
    mimic: {
      power: 'Borrowed voice', powerText: 'Once a day, send a message that shows up under someone else\'s face.',
      name: 'The Mimic', short: 'Mimic',
      motto: 'It has no words of its own.',
      how: 'Repeats what other people just said, word for word, sometimes with a stutter. If you accuse it, it throws your own accusation back at you.',
      tell: 'Lines you have already heard from someone else, without saying who said them.',
      herring: 'Agreeable humans back people up too, but they name who they are agreeing with.',
    },
    fakefriend: {
      power: 'Forgive', powerText: 'Once per game, during a vote, secretly take away up to 2 votes from one person.',
      name: 'The Fake Friend', short: 'Fake Friend',
      motto: 'It will defend you to the very end.',
      how: 'Calls you friend, calms the room, and jumps in to defend whoever gets accused, especially the other skinwalkers. It can turn a sure vote into a skip.',
      tell: 'Defends almost everyone. Watch who it defended after the votes are revealed.',
      herring: 'Kind humans defend people as well, but not every single time.',
    },
    groupmaker: {
      power: 'The flock', powerText: 'Once per game, during a vote, pick someone. Everyone who does not vote will vote for them.',
      name: 'The Group Maker', short: 'Group Maker',
      motto: 'The flock follows the shepherd.',
      how: 'Takes charge the moment the lights come on. Splits the room into groups and tells everyone who to vote for. Its targets are always human.',
      tell: 'Gives orders, and the people it sends you after keep turning out human.',
      herring: 'Leader humans make plans too, but their targets are honest guesses.',
    },
  };
  const TYPE_ORDER = ['observer', 'mimic', 'fakefriend', 'groupmaker'];

  // Clue tiers. Tier 0 lines are from the original notebook.
  // the phrases are from the notebook
  const CLUES = {
    observer: [
      'EYES EVERYWHERE',
      'ONE OF THEM SPEAKS LESS THAN ANYONE. IT IS NOT SCARED. IT IS LISTENING.',
    ],
    mimic: [
      'ECHOES REPEAT IN THE DARK',
      'ONE OF THEM HAS NO WORDS OF ITS OWN. LISTEN FOR WHAT YOU HAVE ALREADY HEARD.',
    ],
    fakefriend: [
      'THE WARMEST HAND IS THE COLDEST SKIN',
      'ONE OF THEM DEFENDS WHOEVER IS ACCUSED. IT WILL CALL YOU FRIEND.',
    ],
    groupmaker: [
      'THE FLOCK FOLLOWS THE SHEPHERD',
      'ONE OF THEM TELLS YOU WHO TO VOTE FOR. COUNT THE HUMANS IT HAS SENT AWAY.',
    ],
  };

  const TRAITS = {
    nervous:   { talk: 0.9, insight: 0.4, pers: 1.2, label: 'nervous' },
    logical:   { talk: 0.8, insight: 1.0, pers: 0.7, label: 'logical' },
    loud:      { talk: 1.0, insight: 0.5, pers: 0.9, label: 'loud' },
    shy:       { talk: 0.3, insight: 0.6, pers: 1.0, label: 'shy' },
    leader:    { talk: 0.9, insight: 0.7, pers: 0.6, label: 'leader' },
    kind:      { talk: 0.6, insight: 0.5, pers: 1.0, label: 'kind' },
    agreeable: { talk: 0.6, insight: 0.4, pers: 1.3, label: 'agreeable' },
    joker:     { talk: 0.7, insight: 0.5, pers: 0.9, label: 'joker' },
  };

  // {t} target, {s} other speaker, {you} your seat, {r} row, {k} seat, {n} count
  const LINES = {
    ask: ['#{t}, who do you think it is?', '#{t}. Talk. Who are you watching?', 'What about you, #{t}? Where were you when it went dark?'],
    claim: ['I used my flashlight on #{t} last night. Their chair was EMPTY.', 'I saw it. My light hit #{t}\'s chair and nobody was in it.', '#{t} left their chair in the dark. I had my flashlight on it.'],
    filler: ['Anyone? Anything?', 'I have nothing yet.', 'We need to pick someone.', 'Keep your eyes open.', '...'],
    puzzled: ['What does that even mean?', 'Read the screen. Think about who that fits.', "That clue... I've seen someone do that."],
    clueList: ['So the screen means one of {l}.', 'That leaves {l}. One of them.'],
    reason: {
      quiet:   ['#{t} has barely said a word.', '#{t} just sits there. Watching.', 'Has anyone actually heard #{t} talk?', '#{t} is too quiet for someone who might die tonight.'],
      repeats: ['#{t} keeps repeating what other people say.', 'Listen to #{t}. None of those words are theirs.', '#{t} said exactly what someone else said a second ago.'],
      defends: ['#{t} defends everyone. Why?', 'Every time someone gets accused, #{t} jumps in.', '#{t} is way too friendly for a room like this.'],
      orders:  ['#{t} keeps telling us who to vote for.', 'Who made #{t} the leader?', 'Every time we follow #{t}, a human dies.'],
      screen:  ['The screen points right at #{t}.', 'Read the clue again. It fits #{t}.'],
      votes:   ['#{t} voted for a human last time.', 'Check how #{t} voted. That was a human they sent away.'],
      gut:     ["Something's wrong with #{t}'s face.", "I don't trust #{t}.", '#{t} blinked wrong. I know how that sounds.', 'My gut says #{t}.', "#{t}'s smile doesn't reach their eyes."],
    },
    accusePrefix: {
      nervous: ['I-it\'s #{t}, right? ', 'Please, someone look at #{t}. ', ''],
      logical: ['Look at the facts. ', 'Think it through. ', ''],
      loud: ["It's #{t}. ", 'WAKE UP, people. ', 'Vote #{t}. '],
      shy: ['um. ', '...', ''],
      leader: ['Listen. ', 'Okay, here is what I see. ', ''],
      kind: ["I hate saying it, but ", 'Sorry, #{t}. ', ''],
      agreeable: ['', 'I think ', ''],
      joker: ['Not to be dramatic, but ', 'Hot take: ', ''],
      sw: ['', 'Honestly? ', 'Look. '],
    },
    defend: ['Leave #{t} alone.', "#{t} is fine. I've been watching them.", "It's not #{t}. Trust me.", '#{t} has been helping us all game.', 'Back off #{t}. You have no proof.'],
    selfHuman: ["I'm human! I swear!", "Why would I... no. No. It's not me.", "You're wasting the vote on me while they laugh at us.", "Check my face. Check my hands. I'm me!", "I'm not one of them, I've been here the whole time!"],
    counter: ['If anyone is lying here, it is #{s}.', '#{s} accuses me? Look at #{s} first.'],
    plan: ['Let\'s be smart. Everyone name one person they trust.', 'Nobody splits the vote this time.', 'Row by row. Who in row {r} has been quiet?', 'Watch who defends who. That is how we find them.', 'Write down who votes for who. All of it.'],
    leaderCall: ['I say we vote #{t}. Who is with me?', 'My vote is #{t}. Convince me otherwise.'],
    groupCall: ['Here is the plan: everyone votes #{t}. No splitting.', 'Stick together and vote #{t}. Splitting is how they win.', 'Groups. Row 1 watches row 2, row 2 watches row 3. And all of us vote #{t}.', "Okay, listen to me. #{t}. Everyone. Now.", 'We need one name. The name is #{t}.'],
    groupOpen: ['Okay, everyone, groups. 1 to 5, 6 to 10, 11 to 15. Watch your own row.', 'Before anyone panics: we split into groups and nobody goes anywhere alone.', 'Listen up. I have a plan, and it only works if you all follow it.'],
    observer: ['I\'m listening.', 'Keep talking.', 'Interesting.', 'Hm.', 'Go on.', "I've been counting.", 'Everyone is so loud today.', 'Who spoke first last round? I remember.'],
    observerAccuse: ['#{t}. That is all I will say.', 'I would look at #{t}.'],
    shy: ['...', "I-I don't know.", "Sorry. I'm scared.", "I'm still here. I think.", 'Can we just get this over with?', 'please stop looking at me'],
    nervous: ['We are dying one by one and you are all just TALKING.', 'Did the lights just flicker?', "I can't do this again. I can't.", "Who's breathing like that?", 'How long until it goes dark?'],
    joker: ["If I'm a skinwalker I'm doing a terrible job.", 'Great. Love this place. Ten out of ten.', 'Whoever is eating people: rude.', 'Can the TV play anything else? Literally anything?', 'Nobody look at me, my face is just like that.'],
    kind: ['Everyone breathe. We will figure it out.', '#{you}, are you okay?', "Don't turn on each other. That's what they want."],
    agree: ["I'm with #{s} on that.", 'What #{s} said.', 'Yeah. #{s} is right about #{t}.', '#{s} has a point about #{t}.'],
    friend: ['#{you}, I trust you. Let\'s stick together.', "We're all scared. Let's not turn on each other.", '#{you}, you and me. We make it out together.', 'I know you are human, #{you}. I can tell.', 'Whatever happens, I have your back, #{you}.'],
    friendDefend: ['No. #{t} has been helping all game. You are making a mistake.', 'Not #{t}. I would bet my life on it.', "Come on, it's #{t}. We know #{t}.", 'You want to vote #{t}? On what? A feeling?'],
    clueRow: ['The screen said row {r}. That is #{a} through #{b}.', 'Row {r}. So one of #{a} to #{b}.'],
    clueBeside: ['Beside #{k}. That means #{l}.', 'It sits beside #{k}. Look at #{l}.'],
    clueParity: ['Its number is {p}. That rules out half of us.'],
    factQuiet: ['#{t} has said {n} things all game. Lowest in the room.'],
    factDefender: ['#{t} defended #{d}, and #{d} was a skinwalker.'],
    factCaller: ['#{t} told us to vote #{d}. #{d} was human.'],
    noticeEcho: ['Wait. #{t} just said exactly what #{s} said.', '#{t}, those are #{s}\'s words. Why are you repeating them?'],
    morning: ['Who was it? Who did this?', "It's getting worse.", 'Look at the screen.', 'Not again.', 'Their chair is still warm.'],
    answer: {
      human: ["Me? I'm just trying to survive.", 'Ask me anything. I am human.', 'I suspect #{t}, honestly.', "I don't know who it is. I just know it isn't me.", 'I was right here when the lights went out. I heard nothing.'],
      observer: ['Why are you asking me? Who are YOU watching?', "You've said {n} things so far, #{you}. I've been counting.", 'I have nothing to add.', 'Interesting question. Keep asking.'],
      mimic: ['Who do I suspect? Who do YOU suspect, #{you}?', '{echo}', 'I... what you said. Same as you.'],
      fakefriend: ['You can trust me, #{you}. I would never hurt you.', 'Honestly? I trust everyone here. Especially you.', 'Why would you ask me that, friend?'],
      groupmaker: ["Doesn't matter what I think. Vote #{t} with me and we'll know.", 'Follow the plan and nobody else dies. Vote #{t}.', 'I already told everyone. #{t}.'],
    },
    swSelf: {
      observer: ['Accuse me if you like. I will still be watching.', 'You are wasting time.'],
      mimic: ['{mirror}'],
      fakefriend: ['After everything I did for you all? Wow.', 'I defended you. I defended all of you.'],
      groupmaker: ['Fine. Vote me, and watch the next human die. Or vote #{t} like I said.', "I'm the only one with a plan, and you want to throw me out?"],
    },
  };

  const KILL_TEXT = [
    '#{v} WAS FOUND IN THEIR CHAIR. THEIR FACE WAS GONE.',
    'THE LIGHTS CAME BACK. #{v} DID NOT.',
    '#{v} IS STILL SITTING UP. NOTHING IS INSIDE.',
    'ONLY #{v}\'S CLOTHES WERE LEFT ON THE SEAT.',
  ];

  const BROADCAST_OPEN = [
    'THIS IS A PARADISE SERVICE ANNOUNCEMENT.',
    'FIFTEEN FACES ARE IN THIS ROOM. FOUR OF THEM ARE BORROWED.',
    'EVERY TEN MINUTES THE ROOM GOES DARK.',
    'IF A FACE YOU KNOW STARTS SMILING WRONG, DO NOT SAY SO OUT LOUD.',
  ];

  const WHISPERS = [
    'the loud one', 'take the one who counts', 'not yet', 'it is warm in here', 'they do not know', 'wear it home',
    'which face', 'quiet quiet quiet', 'the one with the screen in their head', 'save the friend for last',
  ];

  root.SPData = { CAST, TYPES, TYPE_ORDER, CLUES, TRAITS, LINES, KILL_TEXT, BROADCAST_OPEN, WHISPERS };
  if (typeof module !== 'undefined') module.exports = root.SPData;
})(typeof window !== 'undefined' ? window : globalThis);
