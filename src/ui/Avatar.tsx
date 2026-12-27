import {
  AnchorIcon,
  BirdIcon,
  CatIcon,
  CloverIcon,
  CoffeeIcon,
  CricketIcon,
  CrownIcon,
  FishIcon,
  FlameIcon,
  FlowerLotusIcon,
  HorseIcon,
  LightningIcon,
  MoonStarsIcon,
  PepperIcon,
  PinwheelIcon,
  RocketIcon,
  type Icon,
} from '@phosphor-icons/react'
import type { Avatar as Id } from '../../shared/config'

/** Card guards: the small lucky pieces players rest on their cards. Each has its own enamel. */
const GUARDS: Record<Id, [Icon, string, string]> = {
  horse: [HorseIcon, '#7b3f1d', 'Horse'],
  clover: [CloverIcon, '#2c7a3f', 'Clover'],
  lotus: [FlowerLotusIcon, '#b13a6b', 'Lotus'],
  moon: [MoonStarsIcon, '#34407f', 'Moon'],
  anchor: [AnchorIcon, '#1f5f7d', 'Anchor'],
  bolt: [LightningIcon, '#a9721a', 'Lightning'],
  pinwheel: [PinwheelIcon, '#7a3b8f', 'Pinwheel'],
  chai: [CoffeeIcon, '#8c5a2b', 'Cup of chai'],
  cricket: [CricketIcon, '#4c6b1f', 'Cricket bat'],
  pepper: [PepperIcon, '#b32626', 'Chilli'],
  flame: [FlameIcon, '#c4501b', 'Flame'],
  fish: [FishIcon, '#157a78', 'Fish'],
  cat: [CatIcon, '#4b4452', 'Cat'],
  bird: [BirdIcon, '#2b68a8', 'Bird'],
  rocket: [RocketIcon, '#8a2747', 'Rocket'],
  crown: [CrownIcon, '#6a5312', 'Crown'],
}

/** A darker shade for the rim, worked out here because older phones cannot mix colours in CSS. */
const darker = (hex: string) => `rgb(${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.6)).join(' ')})`

export const guardName = (id: Id) => GUARDS[id][2]

export function Guard({ id, size }: { id: Id; size: number }) {
  const [Icon, colour] = GUARDS[id]
  return (
    <span className="guard" style={{ width: size, height: size, '--enamel': colour, '--enamel-edge': darker(colour) }} aria-hidden="true">
      <Icon size={size * 0.56} weight="fill" />
    </span>
  )
}
