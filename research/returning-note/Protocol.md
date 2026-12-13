# The Returning Note
## A controlled test of next-note expectation

**Vers3Dynamics · CRRU Listening Room · RN-1 · 13 December 2026**

Private protocol for review. No registration, ethics determination, enrollment or participant data. [PR #100](https://github.com/topherchris420/vanta/pull/100) and its [methods note](https://github.com/topherchris420/vanta/blob/3c4cbff7b4ce3199ef3c5f59672e543ac8eed0b6/docs/returning-note.md) define the source artwork. The research edition is a separate offline document. The original page, written score, recordings, routes and privacy terms remain intact.

**Question.** After hearing the same three notes return, does switching the intervening ending move a listener’s next-note prediction in the new direction more than simply hearing the same sequence again?

The study measures a **reported pitch expectation**. A difference might reflect immediate memory, repetition priming, a response strategy, tonal fit or perceived demand. It cannot establish altered physical hearing, unconscious processing or any change to time. The literary influence on Vanta has no role in the evidence.

### What a listener hears

1. Consent comes before playback. Use a quiet space and headphones. A user-triggered check plays three equal tones. Repeat only this check until comfortable or stop. Use the same device, volume and headphones throughout.
2. Hear a two-second opening by itself. Imagine the next note and choose Lower, Not sure or Higher relative to the **last note heard**.
3. Hear six seconds consisting of the opening, an ending and the same opening again. Make the identical judgment. Call this response R1.
4. Hear the six-second structure again. The ending either switches direction or repeats exactly. Make judgment R2. Repeat these steps for each of 12 openings, without feedback, score view, autoplay, seeking or replay.
5. At the end, read the debrief. Erase immediately or explicitly choose a local download. Downloading never transmits a file. Rehearsal files must stay private.

There are 36 responses and 168 seconds of scheduled audio, excluding calibration. Allow roughly 7–10 minutes including instructions and decisions. Duration is an estimate. Clips begin on demand. Response time is neither an endpoint nor recorded. The task is self-paced between clips. Only an ended playback unlocks choices. Page exit clears the session. Hidden or failed playback ends it without export. Each response advances immediately. A stop option remains available throughout.

### Why these controls

| Sequence | First ending | Second ending | Role | Per listener |
| --- | --- | --- | --- | ---: |
| DU | Down | Up | Switch upward | 3 |
| DD | Down | Down | Repeat after down | 3 |
| UD | Up | Down | Switch downward | 3 |
| UU | Up | Up | Repeat after up | 3 |

Every listener receives every cell once in each successive block of four phrases. Thus each ending occurs first six times and second six times. The sequence order is independently shuffled within each block. A separate uniform permutation assigns the 12 phrases without replacement. Local cryptographic draws use rejection sampling and Fisher–Yates. This balances order **within** listeners exactly. Each phrase has equal assignment probability across listeners, with possible realized imbalance. Report the allocation table. Do not rerandomize after seeing responses.

The two repeat cells estimate change from successive exposure given the same first ending. The design lets initial expectations vary by phrase. The bare response is descriptive and is never used to select listeners. Randomized phrase order and blocks distribute practice and fatigue. Response-label order stays fixed, and the reveal waits until the end. Deliberate recall, carryover between phrases, and participants guessing the aim are still possible.

### Stimuli

P01 preserves the original D4–F4–A4 opening and both original endings. The remaining 11 openings use different ordered interval pairs. The set includes rising, falling, arch and valley contours. Each phrase has three 500 ms notes followed by 500 ms of silence. Source samples use mono 24 kHz, signed 16-bit PCM, a fixed decay, envelope, harmonic recipe and gain. Each six-second buffer copies the opening samples into the first and final segments. The repeat controls have identical whole buffers. The sound check uses MIDI 64 three times. No notation or pitch cues appear in the listening task.

| ID | Opening, MIDI | D | U |
| --- | --- | --- | --- |
| P01 | 62 65 69 | 65 64 62 | 70 72 74 |
| P02 | 70 67 63 | 61 59 56 | 65 67 70 |
| P03 | 60 67 65 | 64 62 60 | 66 68 70 |
| P04 | 69 62 66 | 64 61 59 | 68 71 73 |
| P05 | 57 59 62 | 60 59 55 | 64 65 69 |
| P06 | 74 72 68 | 65 63 62 | 71 73 74 |
| P07 | 64 69 66 | 65 62 61 | 67 70 71 |
| P08 | 67 63 65 | 63 60 58 | 67 70 72 |
| P09 | 58 63 65 | 62 61 58 | 68 69 72 |
| P10 | 72 68 66 | 64 62 60 | 68 70 72 |
| P11 | 61 65 60 | 59 57 55 | 61 63 65 |
| P12 | 71 66 69 | 67 66 62 | 71 72 76 |

The original has unequal pitch distances in its two endings. The additions mirror pitch distances around the last opening note. Pitch direction, register and contour still covary. The treatment is the **whole ending**. Equal gain does not guarantee equal perceived loudness. Byte identity refers to the source, before device resampling, room acoustics or headphone response. Use the same configured equipment in any supervised study. The sound check is self-report, not an objective headphone screen or hearing test.

## Prespecified analysis proposal

**One primary outcome per independent listener.** Code Lower as 0, Not sure as 0.5 and Higher as 1. These values define a directional index. The midpoint gives uncertainty zero directional weight after centering. It does not assume uncertainty is a perceived pitch halfway between two notes. “Not sure” is a valid response. The index is not a probability of saying Higher.

For each phrase subtract R1 from R2. Let ΔDU, ΔDD, ΔUD and ΔUU be the within-listener means of these changes in their respective cells. Define

**C = [(ΔDU − ΔDD) + (ΔUU − ΔUD)] / 2.**

For example, if upward switches change the score by +0.50 and downward switches by −0.50 while both repeats change by zero, C is +0.50. If everyone moves higher by the same amount on every second pass, C is zero. Positive values favor the new direction. Negative values indicate movement in the opposite direction. The range is −2 to +2. The two switch directions carry equal weight. The bare-opening response cancels in a change between returns and stays out of the test.

Estimate the mean C among eligible consenting volunteers who provided valid complete exports, averaging over randomized assignments to **these 12 phrases**. Test zero versus nonzero once at two-sided α = .05 using a one-sample t test on independent listener contrasts, df = N − 1. Report mean, sample SD, 95% t interval, t, df, p and paired standardized effect dz = mean / SD. Treat the t approximation as an assumption for bounded scores. If N < 2 or variance is zero, withhold inferential claims. Do not substitute a trial-level test or inflate N with repeated observations.

Report descriptively the four mean changes, baseline and return category counts by cell, phrase allocations and the mean after omitting each phrase in turn. Examine P01 separately via its omission because of its asymmetry and possible familiarity. There is no additional significance testing. Generalization to new music would need a broader stimulus sample, a crossed listener and phrase model, and new power work.

### Sample size and stopping

There is no effect estimate from the artwork. For planning, use **dz = 0.30**, a judgment about a useful standardized difference, pending scientific review. With an illustrative listener SD of 0.36 this means 0.108 index units. Neither number is an observed estimate. The two-sided noncentral t calculation uses df = N − 1, noncentrality dz × √N and both tails beyond the central .975 quantile. It assumes independent normally distributed listener contrasts for exact power.

| Assumed absolute dz | Usable N for 80% | Usable N for 90% | Power at N = 119 |
| ---: | ---: | ---: | ---: |
| .15 | 351 | 469 | 36.8% |
| .20 | 199 | 265 | 58.1% |
| .25 | 128 | 171 | 77.2% |
| .30 | 90 | 119 | 90.1% |
| .35 | 67 | 88 | 96.6% |
| .40 | 52 | 68 | 99.1% |
| .50 | 34 | 44 | 100.0% rounded |

Proposed fixed stopping rule after clearance: process in receipt order, one session at a time. Stop at **119 valid, voluntarily contributed files or 159 consented starts**, whichever comes first. Count starts in aggregate separately from files. Do not inspect outcomes during accrual. At 80% independent usable-file yield, 149 starts yield 119.2 usable files in expectation. A cap of 159 gives a 95.46% chance of reaching 119. At 70% yield a cap of 185 would be needed for the same assurance. Yield includes attrition, withholding and invalid files. It is unknown. The cap concerns attainment, not a guarantee of power. If short, report the shortfall and analyze the eligible set once, identifying reduced precision. No outcome-dependent extensions. A smaller target effect requires a revised plan **before** collection.

### Eligibility, missingness and data stewardship

- Proposed population is adults aged 18 or older who can hear the calibration tones comfortably on headphones, understand the task and have not taken this study or heard the public piece. Confirm verbally before a future session without recording individual answers. Use one supervised session per person. Participation and contributing a file are separate choices. Do not request reasons for declining.
- For any future study, first secure Christopher’s explicit authorization for the relevant action, obtain a documented determination from the responsible research oversight body and any necessary approvals, and freeze the protocol, code hash, study version and analysis before enrollment. No determination of exemption is made here.
- Before field use, replace rehearsal text with reviewed consent including named study and independent rights contacts, question time, eligibility, risks, compensation, data recipients, approved transfer procedure, storage location, retention and deletion dates, withdrawal limits and future reuse terms. Resolve consent documentation with the reviewer. A checkbox alone does not settle that question. Separate any required signed records or pay administration from answers. Provide an accessible information copy and the opportunity to ask questions.
- Use an offline, unsynced device and a reviewed anonymous return procedure. A possible future procedure is a separate custodian pooling files from a local drop, removing filesystem metadata, separating administrative records, and giving the analyst only shuffled, validated records. Do not use personal email or accounts for returns. No transfer channel is implemented. Do not send participant responses to GitHub, Notion or chat. Limit access, encrypt stored files, publish aggregates only if authorized, and destroy copies on the approved schedule.
- A valid record has only version, affirmative consent, audio modality and 12 ordered rows containing phrase number, sequence and three allowed answers. No free text, birth date, microphone, stable ID, clock, IP, device fields, cookies, storage API or telemetry. Local downloads can leave metadata or backups. A rare order plus responses can link copies. No claim of absolute anonymity. A download can be deleted by its owner, and an anonymously pooled file may no longer be retractable.
- No incomplete or interrupted export. Validate mode, consent, modality, shape, phrase coverage, block balance and choices. Reject malformed records. Keep only the first exact copy of a duplicate record. The program halts on a bad batch so exclusions must be resolved explicitly and counted before analysis. No imputation, response-pattern exclusions or retries for preferred answers. Without identifiers, multiple distinct submissions by one person cannot be detected in software. Report aggregate starts, voluntary contributions, invalid records, duplicates and analyzed N. Noncontributors are unobserved. Voluntary return can bias the sample even if allocation is balanced.

## Evidence and boundaries

- [Morgan, Fogel, Nair & Patel, 2019, Cognition](https://doi.org/10.1016/j.cognition.2018.12.015) elicited sung continuations after novel openings. Both melodic structure and learned regularities predicted responses. Their method motivates varied openings and asking for a continuation. Here a coarse direction judgment avoids recording voices and cannot recover exact pitch.
- [Pearce & Wiggins, 2006, Music Perception](https://www.marcus-pearce.com/assets/papers/PearceWigginsMP06.pdf) examined context and learning in melodic expectation. Keeping the opening identical while changing the intervening pitches makes one contextual comparison possible.
- [Chander & Aslin, 2023, Cognition](https://doi.org/10.1016/j.cognition.2023.105601) studied repetition and order for harmonic cadences. The task differs from single-line melodies. It motivates controls for repetition and order and supplies no transferable effect size here.
- [Woods et al., 2017, Attention, Perception, & Psychophysics](https://doi.org/10.3758/s13414-017-1361-2) validated a remote headphone screen. The present supervised design relies on equipment setup and a comfort check. An unsupervised online version would require separate validation.
- [Westfall, Kenny & Judd, 2014, Journal of Experimental Psychology: General](https://doi.org/10.1037/xge0000014) explain why more listeners cannot compensate indefinitely for limited stimulus sampling. This is the reason for restricting the primary claim to the fixed bank.
- [HHS OHRP informed consent guidance](https://www.hhs.gov/ohrp/regulations-and-policy/guidance/faq/informed-consent/index.html) informs the proposed consent process and discussion of withdrawal. Applicable rules and any required review depend on the actual study setting.
