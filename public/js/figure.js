// Stick figures. Each move is two poses, and the animation slides between them,
// so a beginner can copy the movement without reading anything.
// Pose order: head, shoulder, hip, knee1, foot1, knee2, foot2, elbow1, hand1, elbow2, hand2
const P = (s) => s.split(" ").map((p) => p.split(",").map(Number));
const STAND = "50,22 50,36 50,66 50,88 50,110 50,88 50,110 50,52 50,66 50,52 50,66";

const POSES = {
  march: [P("50,22 50,36 50,66 66,70 62,92 50,88 50,110 41,50 36,62 60,50 70,58"),
          P("50,22 50,36 50,66 50,88 50,110 66,70 62,92 60,50 70,58 41,50 36,62")],
  wallpush: [P("62,28 57,42 47,68 41,89 34,110 41,89 34,110 70,45 83,44 70,45 83,44"),
             P("75,34 69,47 54,71 45,91 34,110 45,91 34,110 68,62 83,47 68,62 83,47")],
  sitstand: [P("47,42 44,56 40,83 62,82 62,110 62,82 62,110 52,70 66,66 52,70 66,66"),
             P("58,22 58,36 57,66 60,88 62,110 60,88 62,110 68,48 80,46 68,48 80,46")],
  wallsit: [P("33,41 32,55 34,83 62,84 62,110 62,84 62,110 42,69 56,76 42,69 56,76"),
            P("33,43 32,57 34,85 62,85 62,110 62,85 62,110 42,71 56,77 42,71 56,77")],
  plank: [P("84,78 73,87 47,95 29,108 13,97 29,108 13,97 72,108 88,108 72,108 88,108"),
          P("84,77 73,86 47,93 29,108 13,97 29,108 13,97 72,108 88,108 72,108 88,108")],
  calf: [P(STAND),
         P("50,14 50,28 50,58 50,80 50,101 50,80 50,101 50,44 50,58 50,44 50,58")],
  bridge: [P("14,101 27,106 52,107 70,84 82,110 70,84 82,110 41,108 56,110 41,108 56,110"),
           P("14,101 27,106 52,86 72,82 82,110 72,82 82,110 41,108 56,110 41,108 56,110")],
  birddog: [P("82,66 70,76 42,77 42,108 24,108 42,108 24,108 70,92 70,108 70,92 70,108"),
            P("82,66 70,76 42,77 42,108 24,108 23,76 6,72 70,92 70,108 85,70 99,63")],
};

const SVG = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

// Looks you earn. Drawn around the head, which sits at 0,0 with a radius of 9.
const LOOKS = {
  headband: { name: "Headband", how: "50 steps", line: "M-9-3H9M-9-3l-8 3M-9-3l-6 8" },
  cap: { name: "Cap", how: "3 days showed up", fill: "M-11-3a11 11 0 0 1 22 0h8v3H-11z" },
  shades: { name: "Shades", how: "Win a challenge", line: "M-9-2H1", fill: "M0-4H11V-1a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4z" },
  cape: { name: "Cape", how: "Reach a week goal", cape: true },
  crown: { name: "Crown", how: "500 steps", fill: "M-10-7l-2-13 7 5 5-8 5 8 7-5-2 13z" },
};

// Returns an object that can redraw the figure: fig.draw(moveId, t) with t from 0 to 1.
function makeFigure(cls, look = "") {
  const g = svgEl("g", { class: `fig ${cls}` });
  const prop = svgEl("path", { class: "prop" });
  const body = svgEl("path", { class: "limbs" });
  const head = svgEl("circle", { r: 9, class: "head" });
  const wear = LOOKS[look];
  const cape = wear?.cape && svgEl("path", { class: "look solid cape" });
  const hat = wear && !wear.cape && svgEl("g");
  if (hat && wear.line) hat.append(svgEl("path", { class: "look", d: wear.line }));
  if (hat && wear.fill) hat.append(svgEl("path", { class: "look solid", d: wear.fill }));
  g.append(...[prop, cape, body, head, hat].filter(Boolean));
  const PROPS = {
    wallpush: "M86 8V112", wallsit: "M26 8V112",
    sitstand: "M24 50V110 M24 86H48 V110",
  };
  return {
    el: g,
    draw(move, t) {
      const [a, b] = POSES[move];
      const p = a.map(([x, y], i) => [x + (b[i][0] - x) * t, y + (b[i][1] - y) * t]);
      const L = (...ids) => "M" + ids.map((i) => p[i].join(" ")).join(" L");
      body.setAttribute("d", [L(1, 2), L(2, 3, 4), L(2, 5, 6), L(1, 7, 8), L(1, 9, 10)].join(" "));
      head.setAttribute("cx", p[0][0]);
      head.setAttribute("cy", p[0][1]);
      prop.setAttribute("d", PROPS[move] || "");
      const [[hx, hy], [sx, sy], [px, py]] = p;
      if (hat) hat.setAttribute("transform", `translate(${hx} ${hy}) rotate(${(Math.atan2(hx - sx, sy - hy) * 180) / Math.PI})`);
      if (cape) cape.setAttribute("d", `M${sx} ${sy - 2}L${px - 22} ${py + 6 + t * 4}L${px - 5} ${py + 10}Z`);
    },
  };
}
