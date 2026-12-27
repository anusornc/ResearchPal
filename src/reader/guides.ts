import { z } from 'zod'

export const guideIds = ['screen', 'passes', 'figures', 'methods', 'review', 'lines'] as const
export type GuideId = typeof guideIds[number]
export const decisions = ['Keep', 'Revisit', 'Set aside'] as const
export const sections = {
  abstract: 'Abstract', intro: 'Introduction', methods: 'Methods', results: 'Results',
  figures: 'Figures & tables', discussion: 'Discussion', conclusion: 'Conclusion',
  limits: 'Limitations', references: 'References',
} as const
export type Section = keyof typeof sections
export interface GuideStep {
  title: string
  pace?: string
  action: string
  ask: string
  targets: Section[]
}
export interface Guide {
  title: string
  time: string
  summary: string
  steps: GuideStep[]
}

const guides: Record<GuideId, Guide> = {
  screen: {
    title: 'Quick screen', time: '5 min', summary: 'Decide whether this paper deserves a closer read.',
    steps: [
      { title: 'Find the question', pace: '1 min', targets: ['abstract', 'intro'],
        action: 'Read the title and abstract. Highlight the sentence that states the problem. Skip background details for now.',
        ask: 'What question do the authors ask, and how close is it to yours?' },
      { title: 'Check the main claim', pace: '2 min', targets: ['conclusion', 'discussion'],
        action: 'Read the closing paragraphs. Find the strongest claim and the words that limit it, such as “may” or “in this sample”.',
        ask: 'What do the authors actually claim?' },
      { title: 'Decide what to keep', pace: '2 min', targets: ['figures', 'results'],
        action: 'Check a result or figure against that claim. Bookmark the best page if you plan to return.',
        ask: 'Keep, revisit or set aside? Give one reason for your decision.' },
    ],
  },
  passes: {
    title: 'Three-pass read', time: 'At your pace', summary: 'Build an overview, trace the evidence, then reconstruct the argument.',
    steps: [
      { title: 'First pass · Map the paper', targets: ['abstract', 'intro', 'conclusion'],
        action: 'Skim the abstract, headings and closing paragraphs. Identify the type of paper and what it adds. Stop here if it does not fit your question.',
        ask: 'How would you describe the contribution in one sentence?' },
      { title: 'Second pass · Trace the evidence', targets: ['figures', 'results', 'discussion'],
        action: 'Match one major claim to a figure, table or worked argument. Mark an unfamiliar term to revisit and explain what the evidence shows.',
        ask: 'Which result most strongly supports the claim? What remains unclear?' },
      { title: 'Third pass · Rebuild the argument', targets: ['methods', 'limits'],
        action: 'Look away and reconstruct the reasoning from assumptions to conclusion. Check the paper for a missing step or an alternative explanation.',
        ask: 'Which assumption matters most, and how would the conclusion change without it?' },
    ],
  },
  figures: {
    title: 'Figures first', time: '10–15 min', summary: 'Follow a visual result back to its evidence and interpretation.',
    steps: [
      { title: 'Read the visual', targets: ['figures', 'results'],
        action: 'Pick a central figure or table. Check its caption, units, groups and scale. Describe the pattern before reading the interpretation.',
        ask: 'What was measured and how large is the difference?' },
      { title: 'Check the comparison', targets: ['methods', 'results'],
        action: 'Look up the sample, baseline and meaning of error bars or intervals. Check whether values are observed, simulated or illustrative.',
        ask: 'What uncertainty or missing comparison changes how you read the visual?' },
      { title: 'Compare with the claim', targets: ['discussion', 'conclusion'],
        action: 'Find the sentence interpreting this result. Separate what you can see in the figure from what the authors infer.',
        ask: 'What does the figure support, and what would require more evidence?' },
    ],
  },
  methods: {
    title: 'Methods audit', time: '25–40 min', summary: 'Check the study design, comparisons and limits of a claim.',
    steps: [
      { title: 'Define the claim', targets: ['abstract', 'intro'],
        action: 'Choose one claim to evaluate. Identify the population or setting and the outcome. Check whether the wording suggests causation or association.',
        ask: 'What evidence would convince you of this particular claim?' },
      { title: 'Inspect the design', targets: ['methods'],
        action: 'Trace how the sample was chosen and how outcomes were measured. Identify the baseline, comparison group or key assumption.',
        ask: 'What changed between groups, and what else could differ?' },
      { title: 'Read the result', targets: ['results', 'figures'],
        action: 'Locate the analysis for your chosen outcome. Check sample size, units, effect magnitude, uncertainty and missing data where reported.',
        ask: 'How large and how precise is the reported effect? What is missing?' },
      { title: 'Set a boundary', targets: ['limits', 'discussion', 'conclusion'],
        action: 'Compare the authors’ limitations with your concerns. Consider one alternative explanation and a setting where the result might differ.',
        ask: 'What is the strongest conclusion this design can support?' },
    ],
  },
  review: {
    title: 'Literature review', time: '15–25 min', summary: 'Capture a contribution, a citable passage and its limits for your review.',
    steps: [
      { title: 'Identify the gap', targets: ['intro', 'abstract'],
        action: 'Read the end of the introduction. Highlight the gap the authors say they address and connect it to your review question.',
        ask: 'Which theme or debate in your review does this paper address?' },
      { title: 'Record the context', targets: ['methods', 'abstract'],
        action: 'Note the study type, setting, sample and comparison. For a conceptual paper, identify the framework and assumptions instead.',
        ask: 'Which details will let you compare this paper fairly with another?' },
      { title: 'Collect evidence', targets: ['results', 'figures', 'discussion'],
        action: 'Highlight a passage you might cite. Attach it below so you can check its wording and page when you write.',
        ask: 'How would you paraphrase this finding without overstating it?' },
      { title: 'Connect the literature', targets: ['limits', 'conclusion', 'references'],
        action: 'Compare the finding with another source. Look for a boundary or disagreement, then bookmark a reference worth following.',
        ask: 'Where does this fit in your review, and which source will you read next?' },
    ],
  },
  lines: {
    title: 'Line by line', time: 'At your pace', summary: 'Move through dense text one line at a time, with a visual reading marker.',
    steps: [
      { title: 'Read at your pace', targets: [],
        action: 'Use the line arrows or J and K to move through text. Click any line to start there. Pause at the end of a sentence to restate it in your own words.',
        ask: 'What does this passage mean, and which term still needs clarification?' },
    ],
  },
}

export const guideFor = (id: GuideId) => guides[id]
export const goals = {
  overview: 'Understand the main idea', evaluate: 'Evaluate the evidence',
  review: 'Write a literature review', detail: 'Understand difficult text',
}
export type Goal = keyof typeof goals
export type TimeBudget = '5' | '15' | '30' | 'any'

export function recommend(goal: Goal, time: TimeBudget): { id: GuideId, reason: string } {
  if (goal === 'detail') return { id: 'lines', reason: 'Work through one difficult passage without losing your place.' }
  if (time === '5') return { id: 'screen', reason: 'With five minutes, decide whether a deeper read is worthwhile.' }
  if (goal === 'review') return { id: 'review', reason: 'Organize evidence and caveats for a comparison across papers.' }
  if (goal === 'evaluate') return time === '15'
    ? { id: 'figures', reason: 'Start with one visual result and check what it can support.' }
    : { id: 'methods', reason: 'Trace a claim through its design and evidence before relying on it.' }
  if (time === '15') return { id: 'screen', reason: 'Screen the paper first, then spend the remaining time on its most relevant section.' }
  return { id: 'passes', reason: 'Start with the big picture and decide how deeply to investigate.' }
}

const idSchema = z.enum(guideIds)
const stepNumber = z.number().int().nonnegative()
const progressSchema = z.object({
  id: idSchema, step: stepNumber, finished: z.boolean(),
  decision: z.enum(decisions).optional(),
  answers: z.array(z.object({
    step: stepNumber, text: z.string().max(10000), evidence: z.array(z.string().max(128)),
  })).max(10),
  line: z.object({ page: z.number().int().positive(), index: stepNumber }).optional(),
}).refine(plan => {
  const count = guideFor(plan.id).steps.length
  return plan.step < count && (plan.id === 'lines') === !!plan.line && (!plan.decision || plan.id === 'screen') &&
    new Set(plan.answers.map(a => a.step)).size === plan.answers.length &&
    plan.answers.every(answer => answer.step < count && new Set(answer.evidence).size === answer.evidence.length)
})
export const readingSchema = z.object({
  active: idSchema.nullable(), plans: z.array(progressSchema).max(guideIds.length),
}).refine(value => new Set(value.plans.map(p => p.id)).size === value.plans.length &&
  (!value.active || value.plans.some(p => p.id === value.active)))
export type Reading = z.infer<typeof readingSchema>
export type Progress = Reading['plans'][number]
export type LineCursor = NonNullable<Progress['line']>
export type StepAnswer = Progress['answers'][number]

export function answerFor(plan: Progress): StepAnswer {
  return plan.answers.find(a => a.step === plan.step) ?? { step: plan.step, text: '', evidence: [] }
}

export function editAnswer(plan: Progress, patch: Partial<Pick<StepAnswer, 'text' | 'evidence'>>) {
  const others = plan.answers.filter(a => a.step !== plan.step)
  const next = { ...answerFor(plan), ...patch }
  return { answers: next.text || next.evidence.length ? [...others, next] : others }
}

export function screeningDecision(reading?: Reading) {
  return reading?.plans.find(plan => plan.id === 'screen')?.decision
}

export function chooseGuide(reading: Reading | undefined, id: GuideId | null, page: number): Reading {
  const plans = reading?.plans ?? []
  if (!id || plans.some(plan => plan.id === id)) return { active: id, plans }
  const plan: Progress = { id, step: 0, finished: false, answers: [] }
  if (id === 'lines') plan.line = { page, index: 0 }
  return { active: id, plans: [...plans, plan] }
}

export function updateGuide(reading: Reading, patch: Partial<Omit<Progress, 'id'>>): Reading {
  return { ...reading, plans: reading.plans.map(plan => plan.id === reading.active ? { ...plan, ...patch } : plan) }
}
