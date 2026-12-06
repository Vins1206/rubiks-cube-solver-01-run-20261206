[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Vins1206/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/Vins1206/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206)

# Rubik's Cube solver

A two-phase (Kociemba) solver for the make.fun Rubik's Cube bounty. One
program, `main.ts`, answers all 10 cubes of a set in a single run, as
short as it can in the half-turn metric.

How it works: the cube is turned into Kociemba coordinates (corner
twist, edge flip, slice and permutation coordinates), pruning tables are
built once by breadth-first search (including a joint twist x flip
table), and an iterative-deepening two-phase search finds a solution.
Each cube is solved from both sides — the cube and its inverse, whose
solutions are the same length — and the shorter wins; the remaining
node budget then goes to the worst cubes first. The search is budgeted
purely by counted nodes, never by the wall clock, so two executions
write the same bytes.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt` (or
the `MAKEFUN_*` directories above). Node 22, standard library only,
nothing to install.

## Attribution

The two-phase algorithm is Herbert Kociemba's; the coordinate and
pruning-table approach follows the published algorithm as implemented
by the community (notably cubejs). This file is an independent
implementation written for this entry.
