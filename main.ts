// Rubik's Cube solver for make.fun (rubiks-cube-solver-01-run-20261206).
//
// Herbert Kociemba's two-phase algorithm, implemented here from the cube
// specification in the kit (facelet order, the 18 moves, the coordinate
// definitions). The search is deterministic: it is budgeted purely by
// counted search nodes, never by the wall clock, so two executions write
// the same bytes. It solves each cube twice over (the cube and its
// inverse, whose solutions are the same length) and keeps the shorter,
// then spends the remaining node budget on the worst cubes first.
//
// Usage (as the grader runs it): node /bot/main.ts, reading /input/<id>/
// cube.txt and writing /output/<id>/solution.txt. Locally the two
// directories can be overridden with MAKEFUN_INPUT_DIR /
// MAKEFUN_OUTPUT_DIR, as the kit's starter does.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FACES = 'URFDLB';
const MOVE_SUFFIX = ['', '2', "'"];
const moveName = (m) => FACES[(m / 3) | 0] + MOVE_SUFFIX[m % 3];

// The six face turns as cubie permutations and orientation changes.
// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB (0..7); edges UR, UF,
// UL, UB, DR, DF, DL, DB, FR, FL, BL, BR (0..11). A quarter turn of a
// face as seen looking at it.
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Facelet indices (0-based, faces U, R, F, D, L, B, nine facelets each,
// row by row as the face is seen from outside) of each corner and edge.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// A cube in cubie form: cp/co (8 corners), ep/eo (12 edges).
function solvedCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

function applyFace(cube, face) {
  const b = BASIC[face];
  const ncp = new Array(8);
  const nco = new Array(8);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    ncp[to] = cube.cp[from];
    nco[to] = (cube.co[from] + b.co[to]) % 3;
  }
  const nep = new Array(12);
  const neo = new Array(12);
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    nep[to] = cube.ep[from];
    neo[to] = (cube.eo[from] + b.eo[to]) % 2;
  }
  cube.cp = ncp;
  cube.co = nco;
  cube.ep = nep;
  cube.eo = neo;
  return cube;
}

function applyMoves(cube, moves) {
  for (const m of moves) {
    const face = (m / 3) | 0;
    const times = (m % 3) + 1;
    for (let k = 0; k < times; k++) applyFace(cube, face);
  }
  return cube;
}

function isSolved(cube) {
  for (let i = 0; i < 8; i++) if (cube.cp[i] !== i || cube.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (cube.ep[i] !== i || cube.eo[i] !== 0) return false;
  return true;
}

// The cube a 54-letter facelet string names, or null when it names none.
function cubeFromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

// The inverse cube: solving it and inverting the moves solves the cube.
function inverseCube(c) {
  const ic = solvedCube();
  for (let i = 0; i < 8; i++) {
    ic.cp[c.cp[i]] = i;
    ic.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ic.ep[c.ep[i]] = i;
    ic.eo[c.ep[i]] = c.eo[i];
  }
  return ic;
}

// Invert a move list: reverse the order, invert each move (a quarter
// turn becomes its counter-quarter; a half turn stays a half turn).
function invertMoves(moves) {
  const out = new Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    const f = (m / 3) | 0;
    const p = m % 3;
    out[i] = f * 3 + (p === 1 ? 1 : 2 - p);
  }
  return out;
}

// ------------------------------------------------------------------
// Coordinates. A coordinate packs one aspect of the cube into a small
// integer: the corner twist (3^7 = 2187), the edge flip (2^11 = 2048),
// and the permutations of selected cubies (URFtoDLF, URtoDF, URtoUL,
// UBtoDF, FRtoBR). Each coordinate has a move table: the coordinate
// after each of the 18 moves.
// ------------------------------------------------------------------

// Binomial coefficients C[n][k] for n, k <= 12, and factorials.
const CNK = Array.from({ length: 13 }, (_, n) =>
  Array.from({ length: 13 }, (_, k) => {
    if (k < 0 || k > n) return 0;
    if (k === 0 || k === n) return 1;
    let r = 1;
    for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
    return r;
  }),
);
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];

function rotateLeft(a, l, r) {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
}
function rotateRight(a, l, r) {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
}

// The index of the permutation of the cubies start..end among the
// corners (corners = true) or the edges, as a pair: which positions the
// tracked cubies occupy (a combination) times the order they are in
// (a permutation). `fromEnd` counts the combination from the last
// positions instead of the first (used for FRtoBR).
function permutationIndex(corners, start, end, fromEnd) {
  const maxOur = end - start;
  const maxB = FACT[maxOur + 1];
  const maxAll = corners ? 7 : 11;
  const name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1);
  return {
    set(cube, index) {
      const arr = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      for (let i = 0; i <= maxAll; i++) arr[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = CNK[maxAll - j][x + 1];
          if (a - c >= 0) {
            arr[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = CNK[j][x + 1];
          if (a - c >= 0) {
            arr[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
    },
    get(cube) {
      const arr = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= arr[j] && arr[j] <= end) {
            a += CNK[maxAll - j][x + 1];
            our[maxOur - x] = arr[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= arr[j] && arr[j] <= end) {
            a += CNK[j][x + 1];
            our[x] = arr[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(cube, v) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = v % 3;
        v = (v / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube, v) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = v % 2;
        v = (v / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
    },
    get(cube) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

// The parity (even/odd) of the corner permutation.
function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

// All coordinates of a cube, as the search needs them.
function coordsOf(cube) {
  return {
    flip: COORD.flip.get(cube),
    twist: COORD.twist.get(cube),
    frtobr: COORD.FRtoBR.get(cube),
    urftodlf: COORD.URFtoDLF.get(cube),
    urtoul: COORD.URtoUL.get(cube),
    ubtodf: COORD.UBtoDF.get(cube),
    parity: cornerParity(cube),
  };
}

// A move table for one coordinate: table[coord * 18 + move]. The face
// turn is applied in place with two scratch buffers, so building the
// tables allocates nothing per move.
function moveTable(coord, size, corners) {
  const table = new Int32Array(size * 18);
  const cube = solvedCube();
  const n = corners ? 8 : 12;
  const tmpP = new Array(n);
  const tmpO = new Array(n);
  const apply = (f) => {
    const b = BASIC[f];
    if (corners) {
      for (let to = 0; to < 8; to++) {
        const from = b.cp[to];
        tmpP[to] = cube.cp[from];
        tmpO[to] = (cube.co[from] + b.co[to]) % 3;
      }
      for (let to = 0; to < 8; to++) {
        cube.cp[to] = tmpP[to];
        cube.co[to] = tmpO[to];
      }
    } else {
      for (let to = 0; to < 12; to++) {
        const from = b.ep[to];
        tmpP[to] = cube.ep[from];
        tmpO[to] = (cube.eo[from] + b.eo[to]) % 2;
      }
      for (let to = 0; to < 12; to++) {
        cube.ep[to] = tmpP[to];
        cube.eo[to] = tmpO[to];
      }
    }
  };
  for (let i = 0; i < size; i++) {
    coord.set(cube, i);
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 3; k++) {
        apply(f);
        table[i * 18 + f * 3 + k] = coord.get(cube);
      }
      // One more quarter turn restores the cube for the next face.
      apply(f);
    }
  }
  return table;
}

// ------------------------------------------------------------------
// Pruning tables, built once by breadth-first search from the solved
// coordinate. A table entry is a lower bound on the moves still needed
// (in the moves the table allows) to reach the solved coordinate.
// ------------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_FRtoBR = 11880;
const N_SLICE = 495; // the 4 slice edges (FR, FL, BL, BR) among 12 spots
const N_SLICE2 = 24; // their order inside the slice
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_PARITY = 2;

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// How the corner parity changes under each of the 18 moves: a quarter
// turn cycles four corners (an odd permutation), a half turn does not.
const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

// The moves allowed after a move of face `last` (6 = no previous move):
// never the same face twice running, and opposite faces only in the
// order U then D, R then L, F then B, so commuting pairs are tried once.
function nextMoves(last, moves) {
  const out = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (last === 6 || (f !== last && f !== last - 3)) out.push(m);
  }
  return out;
}
const ALL_MOVES = Array.from({ length: 18 }, (_, m) => m);
const NEXT1 = Array.from({ length: 7 }, (_, last) => nextMoves(last, ALL_MOVES));
const NEXT2 = Array.from({ length: 7 }, (_, last) => nextMoves(last, MOVES2));

function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  queue[0] = 0;
  let head = 0;
  let tail = 1;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur];
    for (const m of moves) {
      const n = next(cur, m);
      if (table[n] === 255) {
        table[n] = d + 1;
        queue[tail++] = n;
      }
    }
  }
  return table;
}

let T = null;
function initTables() {
  if (T) return T;
  const twist = moveTable(COORD.twist, N_TWIST, true);
  const flip = moveTable(COORD.flip, N_FLIP, false);
  const frtobr = moveTable(COORD.FRtoBR, N_FRtoBR, false);
  const urftodlf = moveTable(COORD.URFtoDLF, N_URFtoDLF, true);
  const urtodf = moveTable(COORD.URtoDF, N_URtoDF, false);
  const urtoul = moveTable(COORD.URtoUL, 1320, false);
  const ubtodf = moveTable(COORD.UBtoDF, 1320, false);

  // The slice (which four spots hold the slice edges) after a move
  // depends only on the slice, not on the order inside it, so the
  // representative with order 0 gives the transition.
  const sliceNext = (slice, m) => ((frtobr[slice * 24 * 18 + m] / 24) | 0);
  const sliceTwist = pruningTable(N_SLICE * N_TWIST, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE;
    const tw = (i / N_SLICE) | 0;
    return twist[tw * 18 + m] * N_SLICE + sliceNext(slice, m);
  });
  const sliceFlip = pruningTable(N_SLICE * N_FLIP, ALL_MOVES, (i, m) => {
    const slice = i % N_SLICE;
    const fl = (i / N_SLICE) | 0;
    return flip[fl * 18 + m] * N_SLICE + sliceNext(slice, m);
  });
  // The joint twist x flip distance: stronger than either alone, it is
  // what makes a depth-13 phase 1 enumerable at all.
  const dtf = pruningTable(N_TWIST * N_FLIP, ALL_MOVES, (i, m) => {
    const fl = i % N_FLIP;
    const tw = (i / N_FLIP) | 0;
    return twist[tw * 18 + m] * N_FLIP + flip[fl * 18 + m];
  });
  const sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (urftodlf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  const sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * N_PARITY, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = ((i / 2 / N_SLICE2) | 0);
    return (urtodf[c * 18 + m] * N_SLICE2 + frtobr[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });

  // merge[x][y]: the URtoDF coordinate from the URtoUL coordinate x and
  // the UBtoDF coordinate y, for the reduced coordinates (the tracked
  // edges among the eight U/D spots, so x, y < 336) that phase 2 starts
  // from. -1 when the two placements overlap.
  const merge = new Int32Array(336 * 336);
  const a = solvedCube();
  const b = solvedCube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  T = { twist, flip, frtobr, urftodlf, urtodf, urtoul, ubtodf, sliceTwist, sliceFlip, dtf, sliceURFtoDLFParity, sliceURtoDFParity, merge };
  return T;
}

// ------------------------------------------------------------------
// The search: phase 1 by iterative deepening into the subgroup
// <U, D, R2, F2, L2, B2>, then phase 2 inside the moves left.
// solveCube returns the shortest solution found within `limit` moves
// and `nodes` counted search nodes; moves is null when none was found.
// With first = true it stops at the first solution (the fallback).
// ------------------------------------------------------------------

function solveCube(coords, { limit, nodes, first }) {
  const flip0 = coords.flip;
  const twist0 = coords.twist;
  const frtobr0 = coords.frtobr;
  const slice0 = (frtobr0 / N_SLICE2) | 0;
  const parity0 = coords.parity;
  const urftodlf0 = coords.urftodlf;
  const urtoul0 = coords.urtoul;
  const ubtodf0 = coords.ubtodf;

  const path = new Int8Array(64);
  let best = null;
  let bestLen = limit + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip, twist, slice) =>
    Math.max(T.dtf[twist * N_FLIP + flip], T.sliceTwist[twist * N_SLICE + slice], T.sliceFlip[flip * N_SLICE + slice]);
  const dist2 = (urtodf, urftodlf, frtobr, parity) =>
    Math.max(
      T.sliceURtoDFParity[(urtodf * N_SLICE2 + frtobr) * 2 + parity],
      T.sliceURFtoDLFParity[(urftodlf * N_SLICE2 + frtobr) * 2 + parity],
    );

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    const d = dist2(urtodf, urftodlf, frtobr, parity);
    if (togo === 0) return d === 0;
    if (d > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (
        phase2(
          depth + 1,
          togo - 1,
          T.urtodf[urtodf * 18 + m],
          T.urftodlf[urftodlf * 18 + m],
          T.frtobr[frtobr * 18 + m],
          PARITY_MOVE[parity][m],
          (m / 3) | 0,
        )
      ) {
        return true;
      }
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1) {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.urftodlf[urftodlf * 18 + m];
      frtobr = T.frtobr[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.urtoul[urtoul * 18 + m];
      ubtodf = T.ubtodf[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    const d = dist1(flip, twist, slice);
    if (togo === 0) {
      if (d === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (d > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flip[flip * 18 + m],
        T.twist[twist * 18 + m],
        (T.frtobr[slice * 24 * 18 + m] / 24) | 0,
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}

// ------------------------------------------------------------------
// Driver. Every cube is solved from both sides (the cube and its
// inverse) and the shorter solution wins. The node budget is spent
// in passes: first a guaranteed solution for every cube (written out
// at once, so an answer always exists), then an improvement pass for
// every cube, then the remaining budget on the worst cubes first.
// All budgets are counted nodes, never wall time, so the run is
// deterministic: two executions write the same bytes.
// ------------------------------------------------------------------

// First-solution search: generous enough that the two-phase search
// always finds one (the hardest practice cube needs ~2.6M nodes).
const FIRST_NODES = 10000000;
// A rescue search for a cube whose first solution was not found inside
// FIRST_NODES (not seen in practice: the worst first solution on the
// practice set cost 2.6M nodes).
const RESCUE_NODES = 40000000;
// Improvement budget, in counted nodes, for the whole set.
const IMPROVE_NODES = 160000000;
// One improvement chunk per cube per side in the even pass.
const EVEN_CHUNK = 6000000;
// One extra chunk per worst cube in the adaptive pass.
const ADAPT_CHUNK = 8000000;
// Cubes at or under this length are left alone in the adaptive pass:
// near par, further search pays almost nothing.
const GOOD_ENOUGH = 17;

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function solveVariant(cube, limit, nodes, first) {
  return solveCube(coordsOf(cube), { limit, nodes, first });
}

function main() {
  initTables();
  const ids = readdirSync(INPUT_DIR).sort();
  const cubes = [];
  for (const id of ids) {
    const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    const cube = cubeFromFacelets(text);
    cubes.push({ id, cube, best: null, bestLen: Infinity });
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), '\n');
  }

  const writeBest = (entry) => {
    const text = entry.best ? entry.best.map(moveName).join(' ') + '\n' : '\n';
    writeFileSync(join(OUTPUT_DIR, entry.id, 'solution.txt'), text);
  };
  const consider = (entry, moves) => {
    if (moves && moves.length < entry.bestLen) {
      entry.best = moves;
      entry.bestLen = moves.length;
      writeBest(entry);
      return true;
    }
    return false;
  };

  // Pass 1: a guaranteed solution for every cube, both sides.
  for (const entry of cubes) {
    if (!entry.cube) continue;
    const r1 = solveVariant(entry.cube, 22, FIRST_NODES, true);
    consider(entry, r1.moves);
    const inv = inverseCube(entry.cube);
    const r2 = solveVariant(inv, 22, FIRST_NODES, true);
    if (r2.moves) consider(entry, invertMoves(r2.moves));
    // A fallback the two-phase search cannot miss in practice; if it
    // ever did, the empty answer keeps the instance in format.
    if (!entry.best) writeBest(entry);
  }

  // Rescue: any cube still without a solution gets one big first-solution
  // search per side before the improvement passes run.
  for (const entry of cubes) {
    if (!entry.cube || entry.best) continue;
    const r1 = solveVariant(entry.cube, 22, RESCUE_NODES, true);
    consider(entry, r1.moves);
    if (!entry.best) {
      const inv = inverseCube(entry.cube);
      const r2 = solveVariant(inv, 22, RESCUE_NODES, true);
      if (r2.moves) consider(entry, invertMoves(r2.moves));
    }
    if (!entry.best) writeBest(entry);
  }

  // Pass 2: the same improvement chunk for every cube, both sides.
  let spentImprove = 0;
  for (const entry of cubes) {
    if (!entry.cube || !entry.best) continue;
    const inv = inverseCube(entry.cube);
    for (const [c, invFlag] of [[entry.cube, false], [inv, true]]) {
      if (spentImprove >= IMPROVE_NODES) break;
      const chunk = Math.min(EVEN_CHUNK, IMPROVE_NODES - spentImprove);
      const r = solveVariant(c, entry.bestLen - 1, chunk, false);
      spentImprove += r.nodes;
      if (r.moves) consider(entry, invFlag ? invertMoves(r.moves) : r.moves);
    }
    if (spentImprove >= IMPROVE_NODES) break;
  }

  // Pass 3: the remaining budget goes to the worst cubes first, in
  // 8M-node chunks, alternating sides, until the budget is spent or
  // every cube is good enough.
  while (spentImprove < IMPROVE_NODES) {
    let worst = null;
    for (const entry of cubes) {
      if (!entry.cube || !entry.best) continue;
      if (entry.bestLen <= GOOD_ENOUGH) continue;
      if (!worst || entry.bestLen > worst.bestLen) worst = entry;
    }
    if (!worst) break;
    const inv = inverseCube(worst.cube);
    const side = worst.bestLen % 2 === 0 ? 0 : 1;
    const c = side === 0 ? worst.cube : inv;
    const chunk = Math.min(ADAPT_CHUNK, IMPROVE_NODES - spentImprove);
    const r = solveVariant(c, worst.bestLen - 1, chunk, false);
    spentImprove += r.nodes;
    if (r.moves) consider(worst, side === 0 ? r.moves : invertMoves(r.moves));
    if (r.nodes === 0) break;
  }
}

main();
