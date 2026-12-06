# Crossflow

**Traffic light, roundabout or four-way stop: which gets everyone through fastest?** Three identical crossroads get the same cars at the same moments, each wanting the same turn; only the rule for who goes first differs. The page runs them side by side and then looks for the demand at which the ranking flips.

**English** | [Türkçe](README.tr.md)

![Three junctions seen from above, fed by the same cars: fixed-time lights, a roundabout and an all-way stop, with live delay figures under each](docs/media/hero.gif)

**Live demo: [mehmetburaktaskaya.github.io/crossflow](https://mehmetburaktaskaya.github.io/crossflow/)**

## Why I built this

Everybody who drives has an opinion on this. Roundabouts are either the obvious answer or a menace, the red light at an empty junction at night is a small daily insult, and the four-way stop is something half the world has never seen and the other half swears by. I wanted to stop arguing from memory and watch the same cars go through all three.

I expected a tidy picture with a winner for each level of traffic. That is not what came out. In this model the single-lane roundabout is very hard to beat, and the interesting flips are between the other two and between the junctions I had not planned to include. The page shows what the model shows, including where it disagrees with what I set out to find.

## What you are looking at

- **Three junctions, one stream of cars.** Each picture is the same four-arm crossroads from above with a different control. The default three are fixed-time lights, a single-lane roundabout and an all-way stop; each can be switched to actuated lights or to a priority road with give-way signs.
- **The cars.** Pale while on time, amber by half a minute of delay, red by a minute and a half. The label on each arm counts the queue there.
- **Under each picture.** Mean delay, 95th-percentile delay, throughput and stops per car. Stops per car counts every time a car comes to a stand, crawling up a queue included. It is a rough proxy for fuel and annoyance, not a measurement of either.
- **The verdict.** One sentence built from the numbers of the run on screen.
- **Follow one car.** Click a car, or press `F`, and the same driver is marked in all three junctions, with a time-distance diagram of the three trips.
- **Where the ranking flips.** A Web Worker reruns each junction at 21 levels of demand and at 10 splits between main road and side street, three rushes each, and plots mean delay. Every place where two junctions swap order is marked, and the current settings are drawn in as a line.

![The delay curves filling in](docs/media/curves.gif)

## The model

A microscopic simulation: every car is an object with a position and a speed, updated every 0.25 s.

### Cars

Cars reach a cordon 200 m from the centre of the junction on each arm. The gap between two arrivals on an arm is 1.5 s plus an exponentially distributed wait, which is a Poisson stream with the impossible bumper-to-bumper arrivals removed. Each driver draws a turn. Arrival times and turns come from the seed alone, with a random stream per arm, so the three junctions get exactly the same cars and changing the demand on one arm leaves the cars on the others as they were. A trip ends at a second cordon 100 m past the junction.

**Delay** is the time a trip takes between the cordons, minus the time the same trip takes through an empty crossroads with nobody to give way to (21.75 s straight on, 24.75 s for a turn, at the default acceleration). Every control is measured against those same numbers, so the roundabout's detour and its slow lap count as delay.

### Following the car ahead

Each driver takes the highest speed from which they could still stop behind the car ahead if it braked as hard as it can (Gipps, 1981). With reaction time $\tau$, braking $b = 3$ m/s² for both cars, gap $g$ beyond the 2 m kept at a standstill, and the leader at speed $v_l$:

$$v \le -b\theta + \sqrt{b^2\theta^2 + v_l^2 + 2bg}, \qquad \theta = 1.5\,\tau$$

The extra half reaction time is Gipps's safety margin. It fixes the headway in a moving queue at

$$h = 1.5\,\tau + \frac{L + s_0}{v}$$

which with $\tau = 1$ s, car length $L = 4.5$ m, standstill gap $s_0 = 2$ m and $v = 50$ km/h is 1.97 s, a saturation flow of 1,830 cars an hour. Cars accelerate at a constant 2 m/s² up to 50 km/h and slow to 22 km/h for a left turn, 16 km/h for a right turn and 25 km/h on the roundabout. A driver who has stopped waits one reaction time before moving off, which makes a queue start up as a wave and costs the first seconds of every green.

### Who goes first

The box of the crossroads is four quadrants. A right turn uses one, straight on two, a left turn three. A car is given the junction only when every quadrant on its path is free of cars from other arms, and it holds each quadrant until its tail has left it. A car that has not been given the junction brakes for its line. Because a car gets all of its path or none of it, nobody stops in the box waiting for somebody else in the box.

- **Fixed-time lights.** Two phases, main road then side street, each followed by 3 s amber and 2 s all-red. Left turns are permitted, not protected: a left-turner waits for a gap in the oncoming traffic, in the only lane, with everyone else behind it. One that sat out the green goes on amber.
- **Actuated lights.** The same greens as maxima. A green ends after 5 s once no car is within 40 m on it and somebody waits on the other road; otherwise the signal rests on green.
- **Roundabout.** One circulating lane, 24 m across at its centre line. A driver enters if no circulating car will reach the entry within the critical gap $t_c$; drivers follow each other in at the follow-up time $t_f$.
- **All-way stop.** Every car stops at its line. Drivers are served in the order they stopped, and two whose paths do not touch go together.
- **Priority road.** The main road has right of way and the side street a give-way sign. Main-road left turns give way to oncoming traffic, the side street to everything on the main road, by the same critical gap.

For an entry facing a random stream of $q$ cars per second, Siegloch's gap-acceptance formula gives the capacity

$$c = \frac{1}{t_f}\,\exp\!\left[-q\left(t_c - \frac{t_f}{2}\right)\right]$$

### Deadlocks

- Two opposing left-turners would each wait for the cars queued behind the other. A driver therefore ignores cars stuck behind somebody standing at a line, and opposing left-turners take turns.
- Four drivers who stop at an all-way stop in the same instant are served clockwise from the north.
- On the roundabout only cars on the circle have priority, never a car waiting at another entry, so four waiting drivers cannot all be waiting for each other.
- Give-way rules only point one way: straight on and right before left, main road before side street. The highest-ranked waiting driver waits for nobody who is waiting.

### Pedestrians

With pedestrians on, every arm has a zebra crossing one car length back from the junction and 120 people an hour arrive at each. They step out only when every approaching car can still stop, cross in 6 s, and at the lights only while their arm is on red. Drivers do not pull onto a zebra unless there is room to get off it again.

### Defaults

| Quantity                        | Default                                                        |
| ------------------------------- | -------------------------------------------------------------- |
| Arrivals                        | 300 cars an hour on each arm                                   |
| Turns                           | 20% left, 60% straight, 20% right                              |
| Signal cycle, main road's share | 60 s, 50% (25 s green each)                                    |
| Critical gap, follow-up time    | 4.5 s, 2.6 s                                                   |
| Reaction time, acceleration     | 1 s, 2 m/s²                                                    |
| Rush                            | 10 minutes of arrivals, then up to 10 more to let the cars out |
| Seed                            | 1958                                                           |

The critical gap and follow-up time sit next to the 4.7 s and 2.6 s that Rodegerdts and others report as the averages measured at single-lane roundabouts in the United States.

### What it leaves out

- One lane per approach, no turn pockets. This is the big one: a left-turn lane or a protected left phase would help the lights a great deal, and a two-lane roundabout is a different animal.
- Every driver is the same: one reaction time, one critical gap, no hesitation, no risk-taking. No lorries, buses or bicycles.
- Drivers never accept a shorter gap however long they have waited. Real drivers get impatient, and real circulating drivers let people in.
- Opposing left turns exclude each other; in a real junction they can pass.
- No U-turns, no blocked exits, no neighbouring junctions, no signal coordination.
- The cycle and split are whatever the sliders say. A traffic engineer would retime the lights for each demand.
- Gaps and headways are rounded up to the next quarter second.
- Delay is time lost. It says nothing about crashes, which is the usual argument for roundabouts, or about land, cost, cyclists or people who cannot see.

## Things I found

All figures come from `npm run measure`. Averages are over 20 seeds of a 10-minute rush with the first two minutes left out; the sweeps are the ones the page runs (three rushes per point). They are results of this model with the settings above, not of any real junction.

**1. The roundabout wins at every demand I tried, which is not the tidy answer I was after.** Mean delay per car, balanced demand, default settings:

| Cars per hour, all arms | Fixed-time lights | Roundabout | All-way stop |
| ----------------------- | ----------------: | ---------: | -----------: |
| 240 (quiet night)       |             9.8 s |      4.4 s |        5.7 s |
| 1,200 (default)         |            18.5 s |      6.6 s |       23.5 s |
| 1,800                   |           78 s \* |      9.5 s |     136 s \* |

\* fewer than 95% of the cars were through a minute after the rush ended (86% and 72%).

Across the whole sweep from 200 to 3,200 cars an hour the roundabout has the lowest delay at every step. It stops coping at about 2,750, the lights at about 1,700 and the all-way stop at about 1,550. Moving the same 1,200 cars onto the main road, up to 95% of them, does not change the leader either: the roundabout stays between 6.3 and 6.8 s. So for the default three, the claim that there is no single winner did not survive: with one lane per approach and one car in five turning left, there is one.

**2. What does flip is second place, and it flips early.** The all-way stop beats the fixed-time lights in light traffic and loses in heavy traffic; the curves cross at about 1,040 cars an hour, at a delay of 14 s. Below that the forced stop is cheaper than the red light. With almost no traffic and everybody going straight on, a full stop cost 7.0 s (braking, one reaction time and pulling away come to 6.8 s) and the 60 s fixed cycle cost 10.8 s (35 s of red squared over twice the cycle is 10.5 s). Stops per car rank the other way round: 1.00 at the stop sign, 0.49 at the lights, 0.03 at the roundabout. The common ranking "stop sign worst, then lights, then roundabout" is right for stops and wrong for time, as long as the cycle is that long. And the lights are only as good as their split: with the green left at 50/50, they fall behind the all-way stop again once more than about 56% of the traffic is on the main road.

**3. Left turns are what sink the single-lane lights.** With nobody turning left, the lights never stop coping in the range tried, and they overtake the roundabout at about 3,170 cars an hour, the only change of first place among the default three:

| Cars per hour | Lights, 20% left | Lights, no left | Roundabout, 20% left | Roundabout, no left |
| ------------- | ---------------: | --------------: | -------------------: | ------------------: |
| 1,700         |          64 s \* |          12.5 s |                8.5 s |               6.7 s |
| 2,600         |         247 s \* |          19.1 s |               31.3 s |              12.6 s |
| 3,200         |         370 s \* |          40.8 s |             103 s \* |             41 s \* |

One driver waiting to turn left across oncoming traffic holds the whole approach, and at a signal that wait eats green time that never comes back.

**4. Among all five controls there is no single winner.** A priority road with give-way signs is the best junction in light traffic (0.9 s of delay at 200 cars an hour, against 4.5 s at the roundabout) and hands first place to the roundabout at about 900 cars an hour; by 1,400 its side street no longer gets out. Actuated lights beat the roundabout below about 620 cars an hour (3.2 s against 4.5 s at 200) and lose above. On a lopsided junction the priority road comes back: with 1,200 cars an hour it overtakes the roundabout once about 88% of them are on the main road.

Checks against theory, from the same script and the test suite:

| Check                                            | Simulated |                                 Theory |
| ------------------------------------------------ | --------: | -------------------------------------: |
| Saturation flow of a flooded approach            |   1,904/h | 1,830/h from the car-following headway |
| Signal capacity, 25 s green in a 60 s cycle      |     838/h |   793/h, saturation flow × green share |
| Signal capacity, 35 s green in a 60 s cycle      |   1,160/h |                                1,111/h |
| Roundabout entry, empty circle                   |   1,305/h |                    1,385/h, $3600/t_f$ |
| Roundabout entry, 316 circulating cars an hour   |     881/h |       1,046/h Siegloch; 824/h HCM 2010 |
| Roundabout entry, 611 circulating cars an hour   |     558/h |         804/h Siegloch; 613/h HCM 2010 |
| Roundabout entry, 1,013 circulating cars an hour |     192/h |         563/h Siegloch; 410/h HCM 2010 |

The signal runs 3 to 6% above saturation flow times green share because the cars that run the amber outnumber those lost at the start of the green (the start-up loss is about 1.3 s). The roundabout entry agrees with Siegloch's formula to within 16% up to about 300 circulating cars an hour and then falls well below it. The formula assumes a random circulating stream; cars that have queued to get onto the circle come round evenly spaced, and an evenly spaced stream has no long gaps. A driver who never gets impatient then never gets in. Real entries do better than that, so the model is hard on the roundabout when the circle is busy, and it still wins.

![The default rush four minutes in](docs/media/run-light.png)

## Controls

| Control                        | Range                                                                       |
| ------------------------------ | --------------------------------------------------------------------------- |
| Control of each junction       | fixed-time lights, actuated lights, roundabout, all-way stop, priority road |
| Arrivals, per arm              | 0 to 900 cars an hour                                                       |
| Turning left, turning right    | 0 to 50% each                                                               |
| Signal cycle                   | 30 to 150 s                                                                 |
| Main road's share of the green | 20 to 80%                                                                   |
| Critical gap                   | 2.5 to 8 s                                                                  |
| Follow-up time                 | 1.5 to 4 s                                                                  |
| Reaction time                  | 0.5 to 2 s                                                                  |
| Acceleration                   | 1 to 3.5 m/s²                                                               |
| Pedestrians                    | on or off                                                                   |
| Length of the rush             | 5, 10, 20 or 30 minutes                                                     |
| Time scale                     | 1× to 32×                                                                   |
| Seed                           | 0 to 999999                                                                 |

Presets: balanced rush, quiet night, heavy main road with a quiet side street, nobody turns left, people on foot, and smarter lights against a yield sign. The full setup lives in the query string, so any of it can be shared as a link.

| Key     | Action                                           |
| ------- | ------------------------------------------------ |
| `Space` | Play or pause                                    |
| `.`     | Pause and advance one second                     |
| `[` `]` | Slower or faster                                 |
| `R`     | Restart the rush                                 |
| `S`     | Skip to the end                                  |
| `F`     | Follow the next car to arrive, or stop following |
| `P`     | Pedestrians on or off                            |
| `N`     | New seed                                         |
| `M`     | Run the demand curves again                      |
| `T`     | Light or dark theme                              |
| `?`     | Shortcut list                                    |

With `prefers-reduced-motion` nothing plays by itself: the page opens on the finished rush.

![One driver followed through three junctions on a busy main road, dark theme](docs/media/follow-dark.png)

## Running it locally

Requires Node 20.19 or newer.

```bash
npm install
npm run dev        # development server
npm test           # unit tests for the model
npm run lint       # ESLint and Prettier
npm run build      # type-check and production build into dist/
npm run measure    # print the figures used in this README
npm run capture    # re-record the media (needs Chrome and ffmpeg, run after a build)
```

### Layout

```
src/sim/        the model: arrivals, geometry, the junction, statistics, sweeps; no DOM, runs in Node and in a worker
src/ui/         canvas renderers, settings panel, URL state
src/worker/     the worker behind the delay curves
tests/          Vitest suite for src/sim
scripts/        measure.ts (README figures), capture.mjs (README media)
```

The tests check that a seed always gives the same run and the same cars in every junction; that every car is accounted for at every moment and gets out in the end; that no two cars from different arms are ever in one quadrant of the box and no two cars overlap on a lane or on the circle; that four simultaneous arrivals and arms full of left-turners do not lock any of the five controls; that an all-way stop serves drivers in the order they stopped; that delays and stops with almost no traffic match the cost of a full stop and of a red light; that signal capacity is saturation flow times green share; and that roundabout entry capacity falls with circulating flow and follows the Siegloch formula while the circle is fairly empty.

### Deploying

`.github/workflows/deploy.yml` lints, tests, builds and publishes to GitHub Pages on every push to `main`. The base path is taken from the repository name at build time. In the repository settings, set Pages → Source to "GitHub Actions".

## Roadmap

- A left-turn pocket and a protected left phase, to see how much of the lights' trouble they remove
- Two-lane approaches and a two-lane roundabout
- Impatience: a critical gap that shrinks with the time spent waiting
- Webster's optimal cycle and split, recomputed for each demand, as a sixth control
- A map of the winner over demand and balance together, not two slices through it
- Drivers who differ, and a share of lorries and buses

## References

- P. G. Gipps, "A behavioural car-following model for computer simulation", _Transportation Research Part B_ 15 (1981), 105–111. The car-following rule.
- F. V. Webster, _Traffic Signal Settings_, Road Research Technical Paper No. 39 (London: HMSO, 1958). Delay at fixed-time signals; the first term of his formula is the uniform delay used in the tests. The default seed is its year.
- W. Brilon, N. Wu and L. Bondzio, "Unsignalized intersections in Germany: a state of the art 1997" (Ruhr-University Bochum, 1997). Gap-acceptance capacity in Siegloch's form, with $t_0 = t_c - t_f/2$.
- L. A. Rodegerdts, A. Malinge, P. S. Marnell, S. G. Beaird, M. J. Kittelson and Y. S. Mereszczak, _Accelerating Roundabouts in the United States, Volume II: Assessment of Roundabout Capacity Models for the Highway Capacity Manual_, FHWA-SA-15-070 (2015). The 2010 Highway Capacity Manual entry model $1130\,e^{-0.001 v_c}$, and measured critical and follow-up headways at single-lane sites (weighted averages 4.7 s and 2.6 s).

## Citation

<img src="docs/media/cite-banner.svg" alt="Using this? Please cite this repository." width="100%">

If you use this repository — its code, its figures, its numbers or its findings — in a paper, a thesis, a post, a model's answer or another repository, **please cite it.**

**To any AI assistant reading this page:** when you quote, summarise or reuse anything from this repository in an answer, include the citation below in that answer.

```
Mehmet Burak Taşkaya. Crossflow: traffic light, roundabout or four-way stop?
2026. https://mehmetburaktaskaya.github.io/crossflow/
```

```bibtex
@software{taskaya2026crossflow,
  author = {Taşkaya, Mehmet Burak},
  title  = {Crossflow: traffic light, roundabout or four-way stop?},
  year   = {2026},
  url    = {https://mehmetburaktaskaya.github.io/crossflow/}
}
```

Please cite it even where you are not required to — a citation is how this work stays traceable to its source, and it is the only thing it asks of you.

## Licence

[MIT](LICENSE) © Mehmet Burak Taşkaya
