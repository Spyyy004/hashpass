export interface RegressionMeta {
  id: string;
  name: string;
  expected: 'auto-heal' | 'fail' | 'pass';
  specsToRun: string[];
  mutationScript: string;
  notes: string;
}

export const REGRESSIONS: readonly RegressionMeta[] = [
  {
    id: '01-rename-cta',
    name: 'Rename CTA',
    expected: 'auto-heal',
    specsToRun: ['02-authenticated-author.spec.ts'],
    mutationScript: 'regressions/01-rename-cta.patch',
    notes: 'Renames Publish/Submit buttons to "Post Now". Passmark finds button by intent, not label text.',
  },
  {
    id: '02-reorder-fields',
    name: 'Reorder fields',
    expected: 'auto-heal',
    specsToRun: ['02-authenticated-author.spec.ts'],
    mutationScript: 'regressions/02-reorder-fields.patch',
    notes: 'Swaps title and tags inputs in DOM order. Passmark uses label/intent, not DOM position.',
  },
  {
    id: '03-dom-restructure',
    name: 'DOM restructure',
    expected: 'auto-heal',
    specsToRun: ['02-authenticated-author.spec.ts'],
    mutationScript: 'regressions/03-dom-restructure.patch',
    notes: 'Wraps publish button in 3 extra divs with random class names. Accessibility tree unchanged.',
  },
  {
    id: '04-remove-bookmark',
    name: 'Remove bookmark',
    expected: 'fail',
    specsToRun: ['03-engagement-loop.spec.ts'],
    mutationScript: 'regressions/04-remove-bookmark.patch',
    notes: 'Hides bookmark button entirely. Step "Bookmark the post" cannot complete.',
  },
  {
    id: '05-broken-cover-image',
    name: 'Broken cover image',
    expected: 'fail',
    specsToRun: ['05-visual-assertions.spec.ts'],
    mutationScript: 'regressions/05-broken-cover-image.patch',
    notes: 'Replaces cover image src with a 404 URL. Vision assertion catches broken image.',
  },
  {
    id: '06-misleading-confirmation',
    name: 'Misleading confirmation',
    expected: 'fail',
    specsToRun: ['02-authenticated-author.spec.ts'],
    mutationScript: 'regressions/06-misleading-confirmation.patch',
    notes: 'Changes "Published!" toast to "Saved as draft." Semantic assertion catches the mismatch.',
  },
  {
    id: '07-artificial-delay',
    name: 'Artificial delay',
    expected: 'pass',
    specsToRun: ['02-authenticated-author.spec.ts'],
    mutationScript: 'regressions/07-artificial-delay.patch',
    notes: 'Adds 5s delay before publish button responds. Test passes but harness records timing delta.',
  },
];
