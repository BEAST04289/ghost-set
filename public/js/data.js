// Beginner moves and the made-up demo friend.
// Keep ids, unlock points and knee flags in step with api/coach.py (tests check this).
// tempo = seconds per rep. 0 means a hold (1 step every 5 seconds).
const MOVES = {
  march:    { name: "March on the spot", cue: "Lift one knee, then the other.", tempo: 1.5, unlock: 0,   knee: false },
  wallpush: { name: "Wall push-up",      cue: "Hands on the wall. Bend your elbows, push back.", tempo: 3, unlock: 0, knee: false },
  sitstand: { name: "Sit to stand",      cue: "Sit on a sturdy chair, then stand up tall.", tempo: 3, unlock: 0, knee: true },
  wallsit:  { name: "Wall sit",          cue: "Back on the wall, slide down a little. Breathe.", tempo: 0, unlock: 0, knee: true },
  plank:    { name: "Knee plank",        cue: "Forearms and knees down, back straight. Breathe.", tempo: 0, unlock: 0, knee: true },
  calf:     { name: "Calf raise",        cue: "Rise onto your toes, lower slowly.", tempo: 2, unlock: 100, knee: false },
  bridge:   { name: "Glute bridge",      cue: "On your back, lift your hips, lower slowly.", tempo: 3, unlock: 200, knee: false },
  birddog:  { name: "Bird dog",          cue: "Hands and knees. Stretch one arm and the other leg.", tempo: 4, unlock: 300, knee: true },
};

// Riya is not a real person. Her sets rotate so day 2 looks different from day 1.
const DEMO_SETS = [
  { from: "Riya", demo: true, outfit: "headband", t: 0, moves: [["march", 15, 10], ["wallpush", 15, 5], ["sitstand", 15, 5], ["wallsit", 15, 3]],
    hard: [3, "My legs turned to jelly here. Don’t you dare quit before me."] },
  { from: "Riya", demo: true, outfit: "headband", t: 0, moves: [["march", 15, 11], ["sitstand", 15, 5], ["wallpush", 15, 6], ["plank", 15, 3]],
    hard: [3, "Drop now and I’m telling everyone. Breathe, you’ve got this."] },
  { from: "Riya", demo: true, outfit: "headband", t: 0, moves: [["march", 20, 13], ["wallpush", 15, 6], ["wallsit", 20, 4]],
    hard: [2, "Longer wall sit today. I stayed. So can you."] },
];

const EASY_SET = [["march", 15], ["wallpush", 15]];

function stepsFor(id, sec) {
  const tempo = MOVES[id].tempo;
  return tempo ? Math.round(sec / tempo) : Math.floor(sec / 5);
}
