import type { Avatar } from '../../shared/config'

export interface Body {
  /** Made by art3d/pack3d.mjs. */
  file: string
  kind: 'm' | 'f'
  /** What a screen reader says for the picture. */
  label: string
}

export const BODY: Record<Avatar, Body> = {
  tweed: { file: 'Male_Adult_03', kind: 'm', label: 'Man in a tweed jacket' },
  violet: { file: 'Female_Adult_03', kind: 'f', label: 'Woman in a violet dress' },
  denim: { file: 'Male_Adult_12', kind: 'm', label: 'Man in a denim jacket' },
  knit: { file: 'Female_Adult_14', kind: 'f', label: 'Woman in a knitted cardigan' },
  hoodie: { file: 'Male_Adult_17', kind: 'm', label: 'Man in a blue hoodie and cap' },
  specs: { file: 'Business_Female_02', kind: 'f', label: 'Woman with glasses and a red jacket' },
  orchid: { file: 'Business_Male_05', kind: 'm', label: 'Man in a suit and purple shirt' },
  pinstripe: { file: 'Business_Female_04', kind: 'f', label: 'Woman in a pinstripe suit' },
  greentie: { file: 'Business_Male_03', kind: 'm', label: 'Man in a suit and green tie' },
  blush: { file: 'Female_Adult_05', kind: 'f', label: 'Woman in a pink blazer' },
  smoke: { file: 'Male_Adult_07', kind: 'm', label: 'Man in a grey jacket' },
  umber: { file: 'Female_Adult_11', kind: 'f', label: 'Woman in a brown dress' },
  noir: { file: 'Business_Female_01', kind: 'f', label: 'Woman in a black suit' },
}
export const DEALER = 'Business_Male_04'
